import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Config } from "../config.js";

export interface Storage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ body: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}

const EXT_TYPE: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".png": "image/png",
};

function assertSafeKey(key: string): void {
  if (!/^[A-Za-z0-9/_\-.]+$/.test(key) || key.includes("..") || key.startsWith("/")) {
    throw new Error("Небезопасный ключ хранилища");
  }
}

export class LocalStorage implements Storage {
  constructor(
    private dir: string,
    private baseUrl: string,
  ) {}

  private resolve(key: string): string {
    assertSafeKey(key);
    const full = path.resolve(this.dir, key);
    if (!full.startsWith(path.resolve(this.dir) + path.sep)) throw new Error("Выход за пределы каталога");
    return full;
  }
  async put(key: string, body: Buffer): Promise<void> {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, body);
  }
  async get(key: string) {
    try {
      const body = await readFile(this.resolve(key));
      return { body, contentType: EXT_TYPE[path.extname(key)] ?? "application/octet-stream" };
    } catch {
      return null;
    }
  }
  async delete(key: string): Promise<void> {
    try {
      await unlink(this.resolve(key));
    } catch {
      /* файл уже удалён */
    }
  }
  publicUrl(key: string): string {
    return `${this.baseUrl}/${key}`;
  }
}

export class S3Storage implements Storage {
  private client: S3Client;
  constructor(
    cfg: Config,
    private baseUrl: string,
  ) {
    this.client = new S3Client({
      region: cfg.S3_REGION,
      endpoint: cfg.S3_ENDPOINT || undefined,
      forcePathStyle: cfg.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: cfg.S3_ACCESS_KEY, secretAccessKey: cfg.S3_SECRET_KEY },
    });
    this.bucket = cfg.S3_BUCKET;
  }
  private bucket: string;

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  }
  async get(key: string) {
    assertSafeKey(key);
    try {
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      const bytes = await r.Body?.transformToByteArray();
      if (!bytes) return null;
      return { body: Buffer.from(bytes), contentType: r.ContentType ?? "application/octet-stream" };
    } catch {
      return null;
    }
  }
  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  publicUrl(key: string): string {
    return `${this.baseUrl}/${key}`;
  }
}

export function createStorage(cfg: Config): Storage {
  if (cfg.STORAGE_DRIVER === "s3") {
    if (!cfg.S3_BUCKET || !cfg.S3_ACCESS_KEY || !cfg.S3_SECRET_KEY) {
      throw new Error("Для STORAGE_DRIVER=s3 нужны S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY");
    }
    return new S3Storage(cfg, cfg.MEDIA_BASE_URL);
  }
  return new LocalStorage(cfg.LOCAL_STORAGE_DIR, cfg.MEDIA_BASE_URL);
}

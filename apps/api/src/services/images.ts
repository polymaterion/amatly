import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { ALLOWED_IMAGE_MIME, LIMITS } from "@amatly/shared";
import { badRequest } from "../lib/errors.js";

export interface ProcessedImage {
  key: string;
  thumbKey: string;
  full: Buffer;
  thumb: Buffer;
}

/** Проверка по «магическим байтам»: не доверяем заявленному клиентом MIME. */
export function sniffImageMime(buf: Buffer): (typeof ALLOWED_IMAGE_MIME)[number] | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP")
    return "image/webp";
  return null;
}

export async function processImage(input: Buffer): Promise<ProcessedImage> {
  if (input.length > LIMITS.MAX_IMAGE_BYTES) throw badRequest("Файл слишком большой (макс. 5 МБ)");
  if (!sniffImageMime(input)) throw badRequest("Допустимы только JPEG, PNG и WebP");

  try {
    // rotate() применяет EXIF-ориентацию; метаданные (в т.ч. GPS) не копируются в результат
    const base = sharp(input, { limitInputPixels: 40_000_000 }).rotate();
    const full = await base
      .clone()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    const thumb = await base
      .clone()
      .resize({ width: 400, height: 400, fit: "cover" })
      .webp({ quality: 70 })
      .toBuffer();

    const id = randomBytes(16).toString("hex");
    const day = new Date().toISOString().slice(0, 7);
    return { key: `listings/${day}/${id}.webp`, thumbKey: `listings/${day}/${id}_t.webp`, full, thumb };
  } catch {
    throw badRequest("Не удалось обработать изображение");
  }
}

import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(3000),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(16, "SESSION_SECRET должен быть не короче 16 символов"),
  SESSION_TTL_DAYS: z.coerce.number().int().default(30),
  TELEGRAM_BOT_TOKEN: z.string().default(""),
  TELEGRAM_BOT_USERNAME: z.string().default(""),
  ADMIN_TELEGRAM_IDS: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number)
        .filter((n) => Number.isSafeInteger(n) && n > 0),
    ),
  PUBLIC_URL: z.string().url().default("http://localhost:5173"),
  S3_ENDPOINT: z.string().default(""),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default(""),
  S3_ACCESS_KEY: z.string().default(""),
  S3_SECRET_KEY: z.string().default(""),
  S3_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  STORAGE_DRIVER: z.enum(["s3", "local"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default("./uploads"),
  MEDIA_BASE_URL: z.string().default("/media"),
  WEB_DIST_DIR: z.string().default(""),
  BOT_INTERNAL_TOKEN: z.string().default(""),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Некорректная конфигурация окружения: ${msg}`);
  }
  const cfg = parsed.data;
  if (cfg.NODE_ENV === "production") {
    if (cfg.SESSION_SECRET === "change-me" || cfg.SESSION_SECRET.length < 32) {
      throw new Error("В production SESSION_SECRET должен быть случайным и не короче 32 символов");
    }
    if (!cfg.TELEGRAM_BOT_TOKEN) throw new Error("В production обязателен TELEGRAM_BOT_TOKEN");
  }
  return cfg;
}

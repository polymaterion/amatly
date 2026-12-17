import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1, "TELEGRAM_BOT_TOKEN обязателен"),
  PUBLIC_URL: z.string().url(),
  API_INTERNAL_URL: z.string().url().default("http://localhost:3000"),
  BOT_INTERNAL_TOKEN: z.string().min(8, "BOT_INTERNAL_TOKEN обязателен"),
  NOTIFY_INTERVAL_MS: z.coerce.number().int().min(1000).default(5000),
});
export type BotConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  const r = schema.safeParse(env);
  if (!r.success) {
    throw new Error(`Конфигурация бота: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  return r.data;
}

import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { loadConfig, type Config } from "../src/config.js";
import { createDb, schema, type DbHandle } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDictionaries } from "../src/db/seed.js";
import { buildApp } from "../src/app.js";
import { LocalStorage } from "../src/services/storage.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const BOT_TOKEN = "123456:TEST-TOKEN";
export const ADMIN_TG_ID = 1001;

export function testConfig(over: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://amatly:amatly@localhost:5432/amatly_test",
    SESSION_SECRET: "test-secret-test-secret-test-secret",
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
    ADMIN_TELEGRAM_IDS: String(ADMIN_TG_ID),
    PUBLIC_URL: "http://localhost:5173",
    BOT_INTERNAL_TOKEN: "bot-secret",
    ...over,
  } as NodeJS.ProcessEnv);
}

export interface TestEnv {
  app: FastifyInstance;
  handle: DbHandle;
  config: Config;
  dir: string;
}

export async function setup(over: Record<string, string> = {}): Promise<TestEnv> {
  const config = testConfig(over);
  const handle = createDb(config.DATABASE_URL);
  await runMigrations(handle.db);
  await resetDb(handle);
  await seedDictionaries(handle.db);
  const dir = mkdtempSync(path.join(tmpdir(), "amatly-"));
  const storage = new LocalStorage(dir, "/api/v1/media");
  const app = await buildApp({ config, db: handle.db, storage, rateLimit: false });
  await app.ready();
  return { app, handle, config, dir };
}

export async function teardown(env: TestEnv) {
  await env.app.close();
  await env.handle.close();
}

export async function resetDb(h: DbHandle) {
  await h.db.execute(sql`TRUNCATE users, listings, categories, cities, sessions, notifications,
    moderation_logs, reports, favorites, listing_images RESTART IDENTITY CASCADE`);
}

/** Собирает валидную подпись initData так же, как это делает Telegram. */
export function makeInitData(
  user: { id: number; first_name?: string; username?: string },
  opts: { authDate?: number; token?: string; tamper?: boolean } = {},
): string {
  const params: Record<string, string> = {
    auth_date: String(opts.authDate ?? Math.floor(Date.now() / 1000)),
    query_id: "AAH-test",
    user: JSON.stringify({ first_name: "Test", ...user }),
  };
  const dcs = Object.entries(params)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(opts.token ?? BOT_TOKEN).digest();
  const hash = createHmac("sha256", secret).update(dcs).digest("hex");
  const p = new URLSearchParams({ ...params, hash });
  if (opts.tamper) p.set("user", JSON.stringify({ id: 999999, first_name: "Evil" }));
  return p.toString();
}

export async function login(env: TestEnv, user: { id: number; first_name?: string; username?: string }) {
  const res = await env.app.inject({
    method: "POST",
    url: "/api/v1/auth/telegram",
    payload: { initData: makeInitData(user) },
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  const cookie = res.cookies.find((c) => c.name === "amatly_sid");
  if (!cookie) throw new Error("no session cookie");
  return { cookie: `amatly_sid=${cookie.value}`, me: res.json() as { id: number; role: string } };
}

export const validListing = (over: Record<string, unknown> = {}) => ({
  title: "Сдам комнату",
  description: "Уютная комната рядом с метро, все условия",
  categoryId: 2,
  cityId: 1,
  price: 25000,
  ...over,
});

export { schema };

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { loadConfig } from "../config.js";
import { createDb, type Db } from "./client.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(here, "../../drizzle");

export async function runMigrations(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const cfg = loadConfig();
  const h = createDb(cfg.DATABASE_URL);
  runMigrations(h.db)
    .then(() => console.log("Миграции применены"))
    .catch((e) => {
      console.error("Ошибка миграции:", e);
      process.exitCode = 1;
    })
    .finally(() => h.close());
}

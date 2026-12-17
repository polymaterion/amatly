import { loadConfig } from "./config.js";
import { createDb } from "./db/client.js";
import { runMigrations } from "./db/migrate.js";
import { seedDictionaries } from "./db/seed.js";
import { buildApp } from "./app.js";
import { createStorage } from "./services/storage.js";
import { startScheduler } from "./scheduler.js";
import { registerWeb } from "./web.js";

async function main() {
  const config = loadConfig();
  const handle = createDb(config.DATABASE_URL);
  // Миграции применяются при старте: обновление без потери данных (п. 25 ТЗ)
  await runMigrations(handle.db);
  await seedDictionaries(handle.db);

  const storage = createStorage(config);
  const app = await buildApp({ config, db: handle.db, storage, logger: true });
  await registerWeb(app);
  const stopScheduler = startScheduler(handle.db, storage, app.log);

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "shutting down");
    stopScheduler();
    await app.close();
    await handle.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  await app.listen({ port: config.PORT, host: config.HOST });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

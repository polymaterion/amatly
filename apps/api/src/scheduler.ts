import cron from "node-cron";
import type { FastifyBaseLogger } from "fastify";
import type { Db } from "./db/client.js";
import type { Storage } from "./services/storage.js";
import { archiveExpired, cleanupOrphanImages } from "./services/listings.js";
import { purgeExpiredSessions } from "./services/sessions.js";

/** Фоновые задачи: архивация истёкших объявлений, чистка сессий и «осиротевших» фото. */
export function startScheduler(db: Db, storage: Storage, log: FastifyBaseLogger) {
  const safe = (name: string, fn: () => Promise<unknown>) => async () => {
    try {
      const r = await fn();
      log.info({ job: name, result: r }, "job done");
    } catch (err) {
      log.error({ job: name, err }, "job failed");
    }
  };
  const tasks = [
    cron.schedule("*/15 * * * *", safe("archiveExpired", () => archiveExpired(db))),
    cron.schedule("17 3 * * *", safe("purgeSessions", () => purgeExpiredSessions(db))),
    cron.schedule("43 3 * * *", safe("cleanupOrphanImages", () => cleanupOrphanImages(db, storage))),
  ];
  // при старте сразу подбираем то, что истекло, пока сервис был выключен
  void safe("archiveExpired", () => archiveExpired(db))();
  return () => tasks.forEach((t) => t.stop());
}

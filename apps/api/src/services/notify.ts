import { and, asc, eq, isNull, lt } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { schema } from "../db/client.js";

/** Кладёт уведомление в очередь; бот забирает её и отправляет пользователю. */
export async function enqueueNotification(
  db: Db,
  telegramId: number,
  text: string,
  listingId?: number,
): Promise<void> {
  await db.insert(schema.notifications).values({ telegramId, text, listingId: listingId ?? null });
}

export async function takePendingNotifications(db: Db, limit = 20) {
  return db
    .select()
    .from(schema.notifications)
    .where(and(isNull(schema.notifications.sentAt), lt(schema.notifications.attempts, 5)))
    .orderBy(asc(schema.notifications.createdAt))
    .limit(limit);
}

export async function markNotificationSent(db: Db, id: number): Promise<void> {
  await db.update(schema.notifications).set({ sentAt: new Date() }).where(eq(schema.notifications.id, id));
}

export async function markNotificationFailed(db: Db, id: number, attempts: number): Promise<void> {
  await db.update(schema.notifications).set({ attempts: attempts + 1 }).where(eq(schema.notifications.id, id));
}

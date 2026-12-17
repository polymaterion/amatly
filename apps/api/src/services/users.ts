import { eq, sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { schema } from "../db/client.js";
import { displayName, type TelegramUser } from "../lib/telegram.js";

/**
 * Создаёт пользователя при первом входе, обновляет имя/username при повторном.
 * Роль admin выдаётся только по серверному списку ADMIN_TELEGRAM_IDS.
 */
export async function upsertTelegramUser(db: Db, tg: TelegramUser, adminIds: number[]) {
  const isAdmin = adminIds.includes(tg.id);
  const rows = await db
    .insert(schema.users)
    .values({
      telegramId: tg.id,
      name: displayName(tg),
      username: tg.username ?? null,
      role: isAdmin ? "admin" : "user",
    })
    .onConflictDoUpdate({
      target: schema.users.telegramId,
      set: {
        name: displayName(tg),
        username: tg.username ?? null,
        // роль admin выставляется/снимается строго по конфигурации
        role: isAdmin ? "admin" : "user",
        updatedAt: sql`now()`,
      },
    })
    .returning();
  const user = rows[0];
  if (!user) throw new Error("Не удалось создать пользователя");
  return user;
}

export async function getUserById(db: Db, id: number) {
  const rows = await db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
  return rows[0] ?? null;
}

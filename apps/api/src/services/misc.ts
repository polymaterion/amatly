import { and, asc, desc, eq, sql } from "drizzle-orm";
import { slugify, type CategoryDto, type CityDto, type ReportInput } from "@amatly/shared";
import type { Db } from "../db/client.js";
import { schema } from "../db/client.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { destroyUserSessions } from "./sessions.js";
import { enqueueNotification } from "./notify.js";
import { isUniqueViolation } from "../lib/pgerror.js";

const { categories, cities, listings, reports, users } = schema;

// ---------- Справочники ----------
export async function listCategories(db: Db, includeInactive = false): Promise<CategoryDto[]> {
  const rows = await db
    .select()
    .from(categories)
    .where(includeInactive ? undefined : eq(categories.isActive, true))
    .orderBy(asc(categories.sortOrder), asc(categories.id));
  return rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, isActive: r.isActive, sortOrder: r.sortOrder }));
}

export async function listCities(db: Db, includeInactive = false): Promise<CityDto[]> {
  const rows = await db
    .select()
    .from(cities)
    .where(includeInactive ? undefined : eq(cities.isActive, true))
    .orderBy(asc(cities.sortOrder), asc(cities.id));
  return rows.map((r) => ({ id: r.id, name: r.name, region: r.region, isActive: r.isActive, sortOrder: r.sortOrder }));
}

async function nextSort(db: Db, table: typeof categories | typeof cities): Promise<number> {
  const [r] = await db.select({ m: sql<number>`coalesce(max(${table.sortOrder}),0)::int` }).from(table);
  return (r?.m ?? 0) + 10;
}

export async function createCity(db: Db, input: { name: string; region?: string; sortOrder?: number }) {
  try {
    const [c] = await db
      .insert(cities)
      .values({ name: input.name, region: input.region ?? null, sortOrder: input.sortOrder ?? (await nextSort(db, cities)) })
      .returning();
    return c!;
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Такой город уже существует");
    throw e;
  }
}

export async function patchCity(
  db: Db,
  id: number,
  patch: { name?: string; isActive?: boolean; sortOrder?: number },
) {
  const [c] = await db.update(cities).set(patch).where(eq(cities.id, id)).returning();
  if (!c) throw notFound("Город не найден");
  return c;
}

/** Нельзя удалить город, используемый в объявлениях (п. 9 ТЗ). */
export async function deleteCity(db: Db, id: number) {
  const [used] = await db.select({ n: sql<number>`count(*)::int` }).from(listings).where(eq(listings.cityId, id));
  if ((used?.n ?? 0) > 0) throw conflict("Город используется в объявлениях. Отключите его вместо удаления");
  const res = await db.delete(cities).where(eq(cities.id, id)).returning();
  if (!res[0]) throw notFound("Город не найден");
}

export async function createCategory(db: Db, input: { name: string; sortOrder?: number }) {
  try {
    const [c] = await db
      .insert(categories)
      .values({ name: input.name, slug: slugify(input.name), sortOrder: input.sortOrder ?? (await nextSort(db, categories)) })
      .returning();
    return c!;
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Такая категория уже существует");
    throw e;
  }
}

export async function patchCategory(
  db: Db,
  id: number,
  patch: { name?: string; isActive?: boolean; sortOrder?: number },
) {
  const [c] = await db.update(categories).set(patch).where(eq(categories.id, id)).returning();
  if (!c) throw notFound("Категория не найдена");
  return c;
}

export async function deleteCategory(db: Db, id: number) {
  const [used] = await db.select({ n: sql<number>`count(*)::int` }).from(listings).where(eq(listings.categoryId, id));
  if ((used?.n ?? 0) > 0) throw conflict("Категория используется в объявлениях. Отключите её вместо удаления");
  const res = await db.delete(categories).where(eq(categories.id, id)).returning();
  if (!res[0]) throw notFound("Категория не найдена");
}

// ---------- Жалобы ----------
export async function createReport(db: Db, reporterId: number, input: ReportInput) {
  const [l] = await db.select().from(listings).where(eq(listings.id, input.listingId)).limit(1);
  if (!l || l.status !== "published") throw notFound("Объявление не найдено");
  if (l.userId === reporterId) throw badRequest("Нельзя пожаловаться на своё объявление");

  const res = await db
    .insert(reports)
    .values({ listingId: input.listingId, reporterId, reason: input.reason, comment: input.comment ?? null })
    .onConflictDoNothing()
    .returning();
  if (!res[0]) throw conflict("Вы уже отправляли жалобу на это объявление");
  return res[0];
}

export async function listReports(db: Db, status?: string) {
  return db
    .select({
      id: reports.id,
      listingId: reports.listingId,
      listingTitle: listings.title,
      reporterId: reports.reporterId,
      reason: reports.reason,
      comment: reports.comment,
      status: reports.status,
      createdAt: reports.createdAt,
    })
    .from(reports)
    .innerJoin(listings, eq(listings.id, reports.listingId))
    .where(status ? eq(reports.status, status) : undefined)
    .orderBy(desc(reports.createdAt))
    .limit(200);
}

export async function setReportStatus(db: Db, id: number, status: "resolved" | "dismissed") {
  const [r] = await db.update(reports).set({ status }).where(eq(reports.id, id)).returning();
  if (!r) throw notFound("Жалоба не найдена");
  return r;
}

/** Уведомление всех администраторов о новой жалобе. */
export async function notifyAdminsAboutReport(db: Db, adminIds: number[], listingId: number, title: string) {
  for (const tg of adminIds) {
    await enqueueNotification(db, tg, `🚩 Новая жалоба на объявление #${listingId} «${title}».`, listingId);
  }
}

// ---------- Пользователи ----------
export async function setUserStatus(db: Db, adminId: number, userId: number, status: "active" | "blocked") {
  if (adminId === userId) throw badRequest("Нельзя заблокировать самого себя");
  const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!target) throw notFound("Пользователь не найден");
  if (target.role === "admin") throw badRequest("Нельзя заблокировать администратора");
  await db.update(users).set({ status, updatedAt: new Date() }).where(eq(users.id, userId));
  if (status === "blocked") {
    await destroyUserSessions(db, userId);
    // объявления заблокированного пользователя скрываются из каталога
    await db
      .update(listings)
      .set({ status: "archived", updatedAt: new Date() })
      .where(and(eq(listings.userId, userId), eq(listings.status, "published")));
  }
}

export async function listUsers(db: Db) {
  return db
    .select({
      id: users.id, telegramId: users.telegramId, name: users.name, username: users.username,
      role: users.role, status: users.status, createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt))
    .limit(200);
}

import { and, asc, desc, eq, inArray, lt, sql, type SQL } from "drizzle-orm";
import {
  LIMITS,
  listingPath,
  type ListingDto,
  type ListingInput,
  type ListingsPageDto,
  type ListingsQuery,
  type ListingUpdate,
} from "@amatly/shared";
import type { Db } from "../db/client.js";
import { schema } from "../db/client.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import type { Storage } from "./storage.js";
import { enqueueNotification } from "./notify.js";

const { listings, categories, cities, users, listingImages, favorites, moderationLogs } = schema;

type Row = {
  l: typeof listings.$inferSelect;
  categoryName: string;
  categorySlug: string;
  cityName: string;
  authorName: string;
};

async function loadImages(db: Db, ids: number[]) {
  if (ids.length === 0) return new Map<number, (typeof listingImages.$inferSelect)[]>();
  const rows = await db
    .select()
    .from(listingImages)
    .where(inArray(listingImages.listingId, ids))
    .orderBy(asc(listingImages.sortOrder), asc(listingImages.id));
  const map = new Map<number, (typeof listingImages.$inferSelect)[]>();
  for (const r of rows) {
    if (r.listingId == null) continue;
    const arr = map.get(r.listingId) ?? [];
    arr.push(r);
    map.set(r.listingId, arr);
  }
  return map;
}

function toDto(
  row: Row,
  images: (typeof listingImages.$inferSelect)[],
  storage: Storage,
  opts: { includePrivate?: boolean; favorite?: boolean } = {},
): ListingDto {
  const { l } = row;
  return {
    id: l.id,
    slug: listingPath(l.id, l.title).replace("/listing/", ""),
    title: l.title,
    description: l.description,
    price: l.price,
    currency: l.currency,
    status: l.status as ListingDto["status"],
    category: { id: l.categoryId, name: row.categoryName, slug: row.categorySlug },
    city: { id: l.cityId, name: row.cityName },
    images: images.map((i) => ({
      id: i.id,
      key: i.storageKey,
      url: storage.publicUrl(i.storageKey),
      thumbUrl: storage.publicUrl(i.thumbKey),
    })),
    author: { id: l.userId, name: row.authorName },
    contactUsername: l.contactUsername,
    contactPhone: l.contactPhone,
    publishedAt: l.publishedAt?.toISOString() ?? null,
    expiresAt: l.expiresAt?.toISOString() ?? null,
    createdAt: l.createdAt.toISOString(),
    ...(opts.includePrivate ? { rejectReason: l.rejectReason } : {}),
    ...(opts.favorite !== undefined ? { isFavorite: opts.favorite } : {}),
  };
}

const baseSelect = (db: Db) =>
  db
    .select({
      l: listings,
      categoryName: categories.name,
      categorySlug: categories.slug,
      cityName: cities.name,
      authorName: users.name,
    })
    .from(listings)
    .innerJoin(categories, eq(categories.id, listings.categoryId))
    .innerJoin(cities, eq(cities.id, listings.cityId))
    .innerJoin(users, eq(users.id, listings.userId));

async function hydrate(
  db: Db,
  storage: Storage,
  rows: Row[],
  opts: { includePrivate?: boolean; viewerId?: number | null } = {},
): Promise<ListingDto[]> {
  const ids = rows.map((r) => r.l.id);
  const imgs = await loadImages(db, ids);
  let favSet = new Set<number>();
  if (opts.viewerId && ids.length) {
    const favs = await db
      .select({ id: favorites.listingId })
      .from(favorites)
      .where(and(eq(favorites.userId, opts.viewerId), inArray(favorites.listingId, ids)));
    favSet = new Set(favs.map((f) => f.id));
  }
  return rows.map((r) =>
    toDto(r, imgs.get(r.l.id) ?? [], storage, {
      includePrivate: opts.includePrivate,
      favorite: opts.viewerId ? favSet.has(r.l.id) : undefined,
    }),
  );
}

/** Публичный каталог: только опубликованные и не истёкшие. */
export async function searchPublic(
  db: Db,
  storage: Storage,
  q: ListingsQuery,
  viewerId?: number | null,
): Promise<ListingsPageDto> {
  const conds: SQL[] = [eq(listings.status, "published"), sql`${listings.expiresAt} > now()`];
  if (q.cityId) conds.push(eq(listings.cityId, q.cityId));
  if (q.categoryId) conds.push(eq(listings.categoryId, q.categoryId));

  const term = q.q?.trim();
  let rank: SQL | undefined;
  if (term) {
    const tsq = sql`websearch_to_tsquery('russian', ${term})`;
    conds.push(sql`${listings.searchVector} @@ ${tsq}`);
    rank = sql`ts_rank(${listings.searchVector}, ${tsq})`;
  }
  const where = and(...conds);

  const totalRow = await db.select({ n: sql<number>`count(*)::int` }).from(listings).where(where);
  const total = totalRow[0]?.n ?? 0;

  const order =
    q.sort === "old"
      ? [asc(listings.publishedAt), asc(listings.id)]
      : [desc(listings.publishedAt), desc(listings.id)];

  const rows = await baseSelect(db)
    .where(where)
    .orderBy(...(rank ? [desc(rank), ...order] : order))
    .limit(LIMITS.PAGE_SIZE)
    .offset((q.page - 1) * LIMITS.PAGE_SIZE);

  return {
    items: await hydrate(db, storage, rows, { viewerId }),
    page: q.page,
    pageSize: LIMITS.PAGE_SIZE,
    total,
  };
}

/** Один вариант: владелец/админ видят объявление в любом статусе, остальные — только опубликованное. */
export async function getListing(
  db: Db,
  storage: Storage,
  id: number,
  viewer?: { id: number; role: string } | null,
): Promise<ListingDto> {
  const rows = await baseSelect(db).where(eq(listings.id, id)).limit(1);
  const row = rows[0];
  if (!row) throw notFound("Объявление не найдено");
  const isOwner = viewer?.id === row.l.userId;
  const isAdmin = viewer?.role === "admin";
  const publiclyVisible =
    row.l.status === "published" && row.l.expiresAt !== null && row.l.expiresAt > new Date();
  if (!publiclyVisible && !isOwner && !isAdmin) throw notFound("Объявление не найдено");
  const [dto] = await hydrate(db, storage, [row], {
    includePrivate: isOwner || isAdmin,
    viewerId: viewer?.id,
  });
  if (!dto) throw notFound();
  return dto;
}

async function assertDictionariesActive(db: Db, categoryId: number, cityId: number) {
  const [cat] = await db.select().from(categories).where(eq(categories.id, categoryId)).limit(1);
  if (!cat || !cat.isActive) throw badRequest("Категория недоступна");
  const [city] = await db.select().from(cities).where(eq(cities.id, cityId)).limit(1);
  if (!city || !city.isActive) throw badRequest("Город недоступен");
}

/** Привязывает загруженные файлы к объявлению. Принимаются только свои и ещё не занятые. */
async function attachImages(
  db: Db,
  listingId: number,
  userId: number,
  keys: string[],
  storage: Storage,
) {
  const current = await db.select().from(listingImages).where(eq(listingImages.listingId, listingId));
  const currentKeys = new Set(current.map((c) => c.storageKey));

  if (keys.length) {
    const found = await db.select().from(listingImages).where(inArray(listingImages.storageKey, keys));
    for (const k of keys) {
      const f = found.find((x) => x.storageKey === k);
      if (!f) throw badRequest("Фото не найдено");
      if (f.uploaderId !== userId) throw forbidden("Чужое фото");
      if (f.listingId !== null && f.listingId !== listingId) throw badRequest("Фото уже используется");
    }
  }

  for (const [i, k] of keys.entries()) {
    await db
      .update(listingImages)
      .set({ listingId, sortOrder: i })
      .where(eq(listingImages.storageKey, k));
  }
  for (const c of current) {
    if (!keys.includes(c.storageKey)) {
      await db.delete(listingImages).where(eq(listingImages.id, c.id));
      await storage.delete(c.storageKey);
      await storage.delete(c.thumbKey);
    }
  }
  void currentKeys;
}

export async function createListing(
  db: Db,
  storage: Storage,
  userId: number,
  input: ListingInput,
): Promise<ListingDto> {
  await assertDictionariesActive(db, input.categoryId, input.cityId);
  const [created] = await db
    .insert(listings)
    .values({
      userId,
      categoryId: input.categoryId,
      cityId: input.cityId,
      title: input.title,
      description: input.description,
      price: input.price ?? null,
      contactUsername: input.contactUsername ?? null,
      contactPhone: input.contactPhone ?? null,
      status: "pending",
    })
    .returning();
  if (!created) throw new Error("Не удалось создать объявление");
  await attachImages(db, created.id, userId, input.imageKeys ?? [], storage);
  return getListing(db, storage, created.id, { id: userId, role: "user" });
}

export async function updateListing(
  db: Db,
  storage: Storage,
  user: { id: number; role: string },
  id: number,
  patch: ListingUpdate,
): Promise<ListingDto> {
  const [existing] = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
  if (!existing) throw notFound("Объявление не найдено");
  if (existing.userId !== user.id) throw forbidden("Можно редактировать только свои объявления");

  const categoryId = patch.categoryId ?? existing.categoryId;
  const cityId = patch.cityId ?? existing.cityId;
  if (patch.categoryId !== undefined || patch.cityId !== undefined) {
    await assertDictionariesActive(db, categoryId, cityId);
  }

  await db
    .update(listings)
    .set({
      categoryId,
      cityId,
      title: patch.title ?? existing.title,
      description: patch.description ?? existing.description,
      price: patch.price === undefined ? existing.price : patch.price,
      contactUsername:
        patch.contactUsername === undefined ? existing.contactUsername : patch.contactUsername,
      contactPhone: patch.contactPhone === undefined ? existing.contactPhone : patch.contactPhone,
      // правка любого объявления возвращает его на модерацию (решение №9)
      status: "pending",
      rejectReason: null,
      publishedAt: null,
      expiresAt: null,
      updatedAt: new Date(),
    })
    .where(eq(listings.id, id));

  if (patch.imageKeys) await attachImages(db, id, user.id, patch.imageKeys, storage);
  return getListing(db, storage, id, user);
}

async function removeListingFiles(db: Db, storage: Storage, listingId: number) {
  const imgs = await db.select().from(listingImages).where(eq(listingImages.listingId, listingId));
  for (const i of imgs) {
    await storage.delete(i.storageKey);
    await storage.delete(i.thumbKey);
  }
}

export async function deleteListing(
  db: Db,
  storage: Storage,
  user: { id: number; role: string },
  id: number,
): Promise<void> {
  const [existing] = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
  if (!existing) throw notFound("Объявление не найдено");
  const isAdmin = user.role === "admin";
  if (existing.userId !== user.id && !isAdmin) throw forbidden("Нельзя удалить чужое объявление");
  await removeListingFiles(db, storage, id);
  await db.delete(listings).where(eq(listings.id, id));
  if (isAdmin && existing.userId !== user.id) {
    await db.insert(moderationLogs).values({ adminId: user.id, listingId: id, action: "delete" });
  }
}

export async function listMine(db: Db, storage: Storage, userId: number): Promise<ListingDto[]> {
  const rows = await baseSelect(db).where(eq(listings.userId, userId)).orderBy(desc(listings.createdAt));
  return hydrate(db, storage, rows, { includePrivate: true, viewerId: userId });
}

export async function listFavorites(db: Db, storage: Storage, userId: number): Promise<ListingDto[]> {
  const rows = await baseSelect(db)
    .innerJoin(favorites, and(eq(favorites.listingId, listings.id), eq(favorites.userId, userId)))
    .where(and(eq(listings.status, "published"), sql`${listings.expiresAt} > now()`))
    .orderBy(desc(favorites.createdAt));
  return hydrate(db, storage, rows, { viewerId: userId });
}

export async function addFavorite(db: Db, userId: number, listingId: number) {
  const [l] = await db.select().from(listings).where(eq(listings.id, listingId)).limit(1);
  if (!l || l.status !== "published") throw notFound("Объявление не найдено");
  await db.insert(favorites).values({ userId, listingId }).onConflictDoNothing();
}

export async function removeFavorite(db: Db, userId: number, listingId: number) {
  await db.delete(favorites).where(and(eq(favorites.userId, userId), eq(favorites.listingId, listingId)));
}

// ---------------- Модерация ----------------

export async function listForAdmin(
  db: Db,
  storage: Storage,
  status: string | undefined,
  page: number,
): Promise<ListingsPageDto> {
  const where = status ? eq(listings.status, status) : undefined;
  const [t] = await db.select({ n: sql<number>`count(*)::int` }).from(listings).where(where);
  const rows = await baseSelect(db)
    .where(where)
    .orderBy(desc(listings.createdAt))
    .limit(LIMITS.PAGE_SIZE)
    .offset((page - 1) * LIMITS.PAGE_SIZE);
  return {
    items: await hydrate(db, storage, rows, { includePrivate: true }),
    page,
    pageSize: LIMITS.PAGE_SIZE,
    total: t?.n ?? 0,
  };
}

export async function approveListing(db: Db, adminId: number, id: number): Promise<void> {
  const now = new Date();
  const expires = new Date(now.getTime() + LIMITS.LISTING_TTL_DAYS * 86_400_000);
  // Условный UPDATE: гонка двух модераторов не приведёт к двойной обработке
  const updated = await db
    .update(listings)
    .set({ status: "published", publishedAt: now, expiresAt: expires, rejectReason: null, updatedAt: now })
    .where(and(eq(listings.id, id), eq(listings.status, "pending")))
    .returning();
  const l = updated[0];
  if (!l) {
    const [ex] = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
    if (!ex) throw notFound("Объявление не найдено");
    throw conflict("Объявление не находится на модерации");
  }
  await db.insert(moderationLogs).values({ adminId, listingId: id, action: "approve" });
  const [author] = await db.select().from(users).where(eq(users.id, l.userId)).limit(1);
  if (author) {
    await enqueueNotification(db, author.telegramId, `✅ Ваше объявление «${l.title}» опубликовано.`, id);
  }
}

export async function rejectListing(db: Db, adminId: number, id: number, comment: string) {
  const updated = await db
    .update(listings)
    .set({ status: "rejected", rejectReason: comment, updatedAt: new Date() })
    .where(and(eq(listings.id, id), eq(listings.status, "pending")))
    .returning();
  const l = updated[0];
  if (!l) {
    const [ex] = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
    if (!ex) throw notFound("Объявление не найдено");
    throw conflict("Объявление не находится на модерации");
  }
  await db.insert(moderationLogs).values({ adminId, listingId: id, action: "reject", comment });
  const [author] = await db.select().from(users).where(eq(users.id, l.userId)).limit(1);
  if (author) {
    await enqueueNotification(
      db,
      author.telegramId,
      `❌ Объявление «${l.title}» отклонено.\nПричина: ${comment}`,
      id,
    );
  }
}

/** Повторная отправка на модерацию: для отклонённых и архивных. */
export async function resubmitListing(db: Db, userId: number, id: number): Promise<void> {
  const [ex] = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
  if (!ex) throw notFound("Объявление не найдено");
  if (ex.userId !== userId) throw forbidden("Нельзя отправить чужое объявление");
  if (ex.status !== "rejected" && ex.status !== "archived") {
    throw conflict("Отправить повторно можно только отклонённое или архивное объявление");
  }
  await db
    .update(listings)
    .set({ status: "pending", rejectReason: null, publishedAt: null, expiresAt: null, updatedAt: new Date() })
    .where(eq(listings.id, id));
}

// ---------------- Срок публикации ----------------

/** Переводит истёкшие объявления в архив. Возвращает число заархивированных. */
export async function archiveExpired(db: Db): Promise<number> {
  const rows = await db
    .update(listings)
    .set({ status: "archived", updatedAt: new Date() })
    .where(and(eq(listings.status, "published"), lt(listings.expiresAt, new Date())))
    .returning({ id: listings.id, userId: listings.userId, title: listings.title });

  for (const r of rows) {
    const [author] = await db.select().from(users).where(eq(users.id, r.userId)).limit(1);
    if (author) {
      await enqueueNotification(
        db,
        author.telegramId,
        `⌛ Срок публикации объявления «${r.title}» истёк. Его можно отправить на модерацию повторно.`,
        r.id,
      );
    }
  }
  return rows.length;
}

/** Удаляет загруженные, но так и не привязанные к объявлению фото старше суток. */
export async function cleanupOrphanImages(db: Db, storage: Storage): Promise<number> {
  const old = await db
    .select()
    .from(listingImages)
    .where(and(sql`${listingImages.listingId} is null`, sql`${listingImages.createdAt} < now() - interval '1 day'`));
  for (const i of old) {
    await storage.delete(i.storageKey);
    await storage.delete(i.thumbKey);
    await db.delete(listingImages).where(eq(listingImages.id, i.id));
  }
  return old.length;
}

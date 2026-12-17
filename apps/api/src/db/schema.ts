import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  bigint,
  varchar,
  customType,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    telegramId: bigint("telegram_id", { mode: "number" }).notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    username: varchar("username", { length: 64 }),
    phone: varchar("phone", { length: 32 }),
    role: varchar("role", { length: 16 }).notNull().default("user"),
    status: varchar("status", { length: 16 }).notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_telegram_id_uq").on(t.telegramId)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)],
);

export const categories = pgTable(
  "categories",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 80 }).notNull(),
    slug: varchar("slug", { length: 80 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    // задел под подкатегории (п. 10 ТЗ)
    parentId: integer("parent_id"),
  },
  (t) => [uniqueIndex("categories_slug_uq").on(t.slug)],
);

export const cities = pgTable(
  "cities",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 80 }).notNull(),
    region: varchar("region", { length: 80 }),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("cities_name_uq").on(t.name)],
);

export const listings = pgTable(
  "listings",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    cityId: integer("city_id")
      .notNull()
      .references(() => cities.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 100 }).notNull(),
    description: text("description").notNull(),
    price: bigint("price", { mode: "number" }),
    currency: varchar("currency", { length: 3 }).notNull().default("RUB"),
    contactUsername: varchar("contact_username", { length: 64 }),
    contactPhone: varchar("contact_phone", { length: 32 }),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    rejectReason: text("reject_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    // заполняется триггером, см. миграцию
    searchVector: tsvector("search_vector"),
  },
  (t) => [
    index("listings_status_pub_idx").on(t.status, t.publishedAt),
    index("listings_city_idx").on(t.cityId),
    index("listings_category_idx").on(t.categoryId),
    index("listings_user_idx").on(t.userId),
    index("listings_expires_idx").on(t.status, t.expiresAt),
    index("listings_search_gin").using("gin", t.searchVector),
  ],
);

export const listingImages = pgTable(
  "listing_images",
  {
    id: serial("id").primaryKey(),
    listingId: integer("listing_id").references(() => listings.id, { onDelete: "cascade" }),
    // владелец загрузки: позволяет привязать файл к объявлению и чистить «осиротевшие»
    uploaderId: integer("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    storageKey: varchar("storage_key", { length: 300 }).notNull(),
    thumbKey: varchar("thumb_key", { length: 300 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("listing_images_listing_idx").on(t.listingId),
    uniqueIndex("listing_images_key_uq").on(t.storageKey),
  ],
);

export const favorites = pgTable(
  "favorites",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    listingId: integer("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.listingId] })],
);

export const reports = pgTable(
  "reports",
  {
    id: serial("id").primaryKey(),
    listingId: integer("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    reporterId: integer("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: varchar("reason", { length: 32 }).notNull(),
    comment: text("comment"),
    status: varchar("status", { length: 16 }).notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // защита от повторного спама: одна жалоба от пользователя на объявление
    uniqueIndex("reports_reporter_listing_uq").on(t.reporterId, t.listingId),
    index("reports_status_idx").on(t.status),
  ],
);

export const moderationLogs = pgTable(
  "moderation_logs",
  {
    id: serial("id").primaryKey(),
    adminId: integer("admin_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    // без FK на listings: журнал сохраняется и после удаления объявления
    listingId: integer("listing_id").notNull(),
    action: varchar("action", { length: 16 }).notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("moderation_logs_listing_idx").on(t.listingId)],
);

// Очередь уведомлений для бота (бот забирает и отправляет)
export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    telegramId: bigint("telegram_id", { mode: "number" }).notNull(),
    text: text("text").notNull(),
    listingId: integer("listing_id"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_pending_idx").on(t.sentAt, t.createdAt)],
);

export const _sqlNow = sql`now()`;

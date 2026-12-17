import { z } from "zod";
import {
  LIMITS,
  LISTING_STATUS,
  REPORT_REASONS,
  REPORT_STATUS,
  USER_ROLE,
  USER_STATUS,
} from "./constants.js";

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

const usernameSchema = z
  .string()
  .trim()
  .regex(/^@?[A-Za-z][A-Za-z0-9_]{4,31}$/, "Некорректный Telegram username")
  .transform((v) => v.replace(/^@/, ""));

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9\s\-()]{6,18}$/, "Некорректный номер телефона");

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const listingInputSchema = z.object({
  title: trimmed(LIMITS.TITLE_MIN, LIMITS.TITLE_MAX),
  description: trimmed(LIMITS.DESCRIPTION_MIN, LIMITS.DESCRIPTION_MAX),
  categoryId: z.number().int().positive(),
  cityId: z.number().int().positive(),
  price: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  contactUsername: z.preprocess(emptyToUndefined, usernameSchema.optional()),
  contactPhone: z.preprocess(emptyToUndefined, phoneSchema.optional()),
  imageKeys: z.array(z.string().min(1).max(300)).max(LIMITS.MAX_IMAGES).default([]),
});
export type ListingInput = z.infer<typeof listingInputSchema>;

export const listingUpdateSchema = listingInputSchema.partial();
export type ListingUpdate = z.infer<typeof listingUpdateSchema>;

export const listingsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  cityId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  sort: z.enum(["new", "old"]).default("new"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type ListingsQuery = z.infer<typeof listingsQuerySchema>;

export const reportInputSchema = z.object({
  listingId: z.number().int().positive(),
  reason: z.enum(REPORT_REASONS),
  comment: z.string().trim().max(LIMITS.REPORT_COMMENT_MAX).optional(),
});
export type ReportInput = z.infer<typeof reportInputSchema>;

export const rejectInputSchema = z.object({
  comment: trimmed(3, LIMITS.REJECT_COMMENT_MAX),
});

export const dictionaryInputSchema = z.object({
  name: trimmed(2, 80),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  region: z.string().trim().max(80).optional(),
});

export const dictionaryPatchSchema = z.object({
  name: trimmed(2, 80).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const telegramLoginWidgetSchema = z.object({
  id: z.coerce.number().int().positive(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  username: z.string().optional(),
  photo_url: z.string().optional(),
  auth_date: z.coerce.number().int().positive(),
  hash: z.string().min(1),
});
export type TelegramLoginWidgetData = z.infer<typeof telegramLoginWidgetSchema>;

export const telegramInitDataSchema = z.object({
  initData: z.string().min(1).max(4096),
});

export const userStatusSchema = z.enum(USER_STATUS);
export const userRoleSchema = z.enum(USER_ROLE);
export const listingStatusSchema = z.enum(LISTING_STATUS);
export const reportStatusSchema = z.enum(REPORT_STATUS);

// ---- DTO, которые отдаёт API ----
export interface CategoryDto {
  id: number;
  name: string;
  slug: string;
  isActive: boolean;
  sortOrder: number;
}
export interface CityDto {
  id: number;
  name: string;
  region: string | null;
  isActive: boolean;
  sortOrder: number;
}
export interface ListingImageDto {
  id: number;
  key: string;
  url: string;
  thumbUrl: string;
}
export interface ListingDto {
  id: number;
  slug: string;
  title: string;
  description: string;
  price: number | null;
  currency: string;
  status: (typeof LISTING_STATUS)[number];
  category: { id: number; name: string; slug: string };
  city: { id: number; name: string };
  images: ListingImageDto[];
  author: { id: number; name: string };
  contactUsername: string | null;
  contactPhone: string | null;
  publishedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  rejectReason?: string | null;
  isFavorite?: boolean;
}
export interface ListingsPageDto {
  items: ListingDto[];
  page: number;
  pageSize: number;
  total: number;
}
export interface MeDto {
  id: number;
  name: string;
  username: string | null;
  role: (typeof USER_ROLE)[number];
}

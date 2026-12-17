export const APP_NAME = "Amatly";

export const LIMITS = {
  TITLE_MAX: 100,
  TITLE_MIN: 3,
  DESCRIPTION_MAX: 3000,
  DESCRIPTION_MIN: 10,
  MAX_IMAGES: 5,
  MAX_IMAGE_BYTES: 5 * 1024 * 1024,
  PAGE_SIZE: 20,
  LISTING_TTL_DAYS: 30,
  REPORT_COMMENT_MAX: 500,
  REJECT_COMMENT_MAX: 500,
} as const;

export const ALLOWED_IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

export const LISTING_STATUS = ["draft", "pending", "published", "rejected", "archived"] as const;
export const USER_ROLE = ["user", "admin"] as const;
export const USER_STATUS = ["active", "blocked"] as const;
export const REPORT_STATUS = ["open", "resolved", "dismissed"] as const;
export const REPORT_REASONS = ["spam", "fraud", "prohibited", "wrong_category", "other"] as const;
export const MODERATION_ACTIONS = ["approve", "reject", "delete"] as const;

export const REPORT_REASON_LABELS: Record<(typeof REPORT_REASONS)[number], string> = {
  spam: "Спам",
  fraud: "Мошенничество",
  prohibited: "Запрещённый контент",
  wrong_category: "Неверная категория",
  other: "Другое",
};

export const LISTING_STATUS_LABELS: Record<(typeof LISTING_STATUS)[number], string> = {
  draft: "Черновик",
  pending: "На модерации",
  published: "Опубликовано",
  rejected: "Отклонено",
  archived: "В архиве",
};

export const DEFAULT_CURRENCY = "RUB";

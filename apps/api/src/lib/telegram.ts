import { createHmac, createHash, timingSafeEqual } from "node:crypto";

export interface TelegramUser {
  id: number;
  firstName: string;
  lastName?: string;
  username?: string;
}

const DEFAULT_MAX_AGE_SEC = 24 * 60 * 60;

function safeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/i.test(a) || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

/**
 * Проверка Telegram Mini App initData.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyInitData(
  initData: string,
  botToken: string,
  opts: { maxAgeSec?: number; now?: number } = {},
): TelegramUser | null {
  if (!botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const calc = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  if (!safeEqualHex(calc, hash)) return null;

  const authDate = Number(params.get("auth_date"));
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const maxAge = opts.maxAgeSec ?? DEFAULT_MAX_AGE_SEC;
  if (!Number.isFinite(authDate) || authDate <= 0 || now - authDate > maxAge || authDate - now > 300) {
    return null;
  }

  const userRaw = params.get("user");
  if (!userRaw) return null;
  try {
    const u = JSON.parse(userRaw) as {
      id?: unknown;
      first_name?: unknown;
      last_name?: unknown;
      username?: unknown;
    };
    if (typeof u.id !== "number" || !Number.isSafeInteger(u.id) || u.id <= 0) return null;
    return {
      id: u.id,
      firstName: typeof u.first_name === "string" ? u.first_name : "",
      lastName: typeof u.last_name === "string" ? u.last_name : undefined,
      username: typeof u.username === "string" ? u.username : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Проверка данных Telegram Login Widget.
 * https://core.telegram.org/widgets/login#checking-authorization
 */
export function verifyLoginWidget(
  data: Record<string, string | number | undefined>,
  botToken: string,
  opts: { maxAgeSec?: number; now?: number } = {},
): TelegramUser | null {
  if (!botToken) return null;
  const { hash, ...rest } = data;
  if (typeof hash !== "string") return null;

  const dataCheckString = Object.entries(rest)
    .filter(([, v]) => v !== undefined && v !== "")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = createHash("sha256").update(botToken).digest();
  const calc = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  if (!safeEqualHex(calc, hash)) return null;

  const authDate = Number(rest.auth_date);
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const maxAge = opts.maxAgeSec ?? DEFAULT_MAX_AGE_SEC;
  if (!Number.isFinite(authDate) || authDate <= 0 || now - authDate > maxAge || authDate - now > 300) {
    return null;
  }

  const id = Number(rest.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return {
    id,
    firstName: typeof rest.first_name === "string" ? rest.first_name : "",
    lastName: typeof rest.last_name === "string" ? rest.last_name : undefined,
    username: typeof rest.username === "string" ? rest.username : undefined,
  };
}

export function displayName(u: TelegramUser): string {
  const full = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  return (full || u.username || `user${u.id}`).slice(0, 200);
}

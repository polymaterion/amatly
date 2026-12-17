// Минимальная типизированная обёртка над Telegram WebApp API.
// Скрипт telegram-web-app.js подгружается Telegram-клиентом сам внутри Mini App,
// поэтому внешний CDN не нужен и сайт в обычном браузере от него не зависит.

export interface TgWebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number } };
  colorScheme?: "light" | "dark";
  ready(): void;
  expand(): void;
  close(): void;
  openTelegramLink?(url: string): void;
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  onEvent?(name: string, cb: () => void): void;
  offEvent?(name: string, cb: () => void): void;
  themeParams?: Record<string, string>;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

export function getWebApp(): TgWebApp | null {
  const wa = typeof window !== "undefined" ? window.Telegram?.WebApp : undefined;
  // вне Telegram объект существует, но initData пустой
  return wa && wa.initData ? wa : null;
}

export function isMiniApp(): boolean {
  return getWebApp() !== null;
}

/** Ссылка на автора: username → t.me, иначе ничего. */
export function telegramLink(username: string | null): string | null {
  return username ? `https://t.me/${username}` : null;
}

export function openTelegram(url: string): void {
  const wa = getWebApp();
  if (wa?.openTelegramLink && url.startsWith("https://t.me/")) wa.openTelegramLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

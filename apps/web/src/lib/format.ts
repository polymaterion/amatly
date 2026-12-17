const rub = new Intl.NumberFormat("ru-RU");

export function formatPrice(price: number | null, currency = "RUB"): string {
  if (price === null || price === undefined) return "Цена не указана";
  if (price === 0) return "Бесплатно";
  return `${rub.format(price)} ${currency === "RUB" ? "₽" : currency}`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}

export function daysLeft(expiresAt: string | null, now = Date.now()): number | null {
  if (!expiresAt) return null;
  const d = Math.ceil((new Date(expiresAt).getTime() - now) / 86_400_000);
  return d < 0 ? 0 : d;
}

export function pluralDays(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} день`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} дня`;
  return `${n} дней`;
}

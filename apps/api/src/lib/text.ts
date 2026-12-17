export function formatPriceRu(price: number | null, currency = "RUB"): string {
  if (price === null) return "Цена не указана";
  if (price === 0) return "Бесплатно";
  return `${new Intl.NumberFormat("ru-RU").format(price)} ${currency === "RUB" ? "₽" : currency}`;
}

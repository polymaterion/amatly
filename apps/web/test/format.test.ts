import { describe, expect, it } from "vitest";
import { daysLeft, formatPrice, pluralDays } from "../src/lib/format";
import { telegramLink } from "../src/lib/telegram";

describe("formatPrice", () => {
  it("форматирует рубли с разделителями", () => {
    expect(formatPrice(25000)).toMatch(/^25\s000 ₽$/);
  });
  it("обрабатывает отсутствие цены и ноль", () => {
    expect(formatPrice(null)).toBe("Цена не указана");
    expect(formatPrice(0)).toBe("Бесплатно");
  });
});

describe("pluralDays", () => {
  it.each([[1, "1 день"], [2, "2 дня"], [5, "5 дней"], [11, "11 дней"], [21, "21 день"], [22, "22 дня"], [30, "30 дней"], [111, "111 дней"]])(
    "%i → %s",
    (n, out) => expect(pluralDays(n)).toBe(out),
  );
});

describe("daysLeft", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  it("считает оставшиеся дни", () => {
    expect(daysLeft("2026-01-31T00:00:00Z", now)).toBe(30);
    expect(daysLeft("2026-01-01T12:00:00Z", now)).toBe(1);
  });
  it("не уходит в минус", () => {
    expect(daysLeft("2025-12-01T00:00:00Z", now)).toBe(0);
    expect(daysLeft(null, now)).toBeNull();
  });
});

describe("telegramLink", () => {
  it("строит ссылку только при наличии username", () => {
    expect(telegramLink("ivan_tm")).toBe("https://t.me/ivan_tm");
    expect(telegramLink(null)).toBeNull();
  });
});

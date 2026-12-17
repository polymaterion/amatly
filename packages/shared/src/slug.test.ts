import { describe, expect, it } from "vitest";
import { listingPath, parseListingIdFromSlug, slugify } from "./slug.js";
import { listingInputSchema } from "./schemas.js";

describe("slugify", () => {
  it("транслитерирует кириллицу", () => {
    expect(slugify("Сдам комнату в Москве!")).toBe("sdam-komnatu-v-moskve");
  });
  it("возвращает fallback для пустых значений", () => {
    expect(slugify("!!!")).toBe("item");
  });
  it("ограничивает длину", () => {
    expect(slugify("a".repeat(200)).length).toBeLessThanOrEqual(60);
  });
});

describe("listing slug", () => {
  it("строит и разбирает путь", () => {
    const p = listingPath(42, "Продам велосипед");
    expect(p).toBe("/listing/42-prodam-velosiped");
    expect(parseListingIdFromSlug("42-prodam-velosiped")).toBe(42);
    expect(parseListingIdFromSlug("42")).toBe(42);
    expect(parseListingIdFromSlug("abc")).toBeNull();
    expect(parseListingIdFromSlug("0-x")).toBeNull();
  });
});

describe("listingInputSchema", () => {
  const base = { title: "Тест", description: "Описание тест", categoryId: 1, cityId: 1 };
  it("принимает минимальные данные", () => {
    expect(listingInputSchema.safeParse(base).success).toBe(true);
  });
  it("нормализует username", () => {
    const r = listingInputSchema.parse({ ...base, contactUsername: "@amatly_user" });
    expect(r.contactUsername).toBe("amatly_user");
  });
  it("пустые контакты считаются отсутствующими", () => {
    const r = listingInputSchema.parse({ ...base, contactUsername: "", contactPhone: "" });
    expect(r.contactUsername).toBeUndefined();
    expect(r.contactPhone).toBeUndefined();
  });
  it("отвергает слишком длинный заголовок и более 5 фото", () => {
    expect(listingInputSchema.safeParse({ ...base, title: "x".repeat(101) }).success).toBe(false);
    expect(
      listingInputSchema.safeParse({ ...base, imageKeys: ["1", "2", "3", "4", "5", "6"] }).success,
    ).toBe(false);
  });
  it("отвергает отрицательную цену", () => {
    expect(listingInputSchema.safeParse({ ...base, price: -1 }).success).toBe(false);
  });
});

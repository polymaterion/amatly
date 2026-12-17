import { expect, test } from "@playwright/test";

// Критические сценарии (п. 26 ТЗ). Запуск: pnpm --filter @amatly/web test:e2e
// против поднятого стека (docker compose или локальный dev-сервер + API).

test("главная открывается, доступны основные разделы", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Amatly/);
  await expect(page.getByRole("link", { name: /Amatly/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Основная навигация" })).toBeVisible();
});

test("гость может искать и открывать объявление", async ({ page }) => {
  await page.goto("/search");
  await expect(page.getByRole("search")).toBeVisible();
  const firstCard = page.getByRole("link").filter({ hasText: "₽" }).first();
  if (await firstCard.count()) {
    await firstCard.click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("гость не видит форму создания объявления без входа", async ({ page }) => {
  await page.goto("/new");
  await expect(page.getByText("Войдите через Telegram")).toBeVisible();
  await expect(page.getByLabel("Заголовок")).toHaveCount(0);
});

test("robots.txt и sitemap.xml доступны", async ({ page, request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.ok()).toBeTruthy();
  expect(await robots.text()).toContain("Disallow: /api/");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBeTruthy();
});

test("API здоров, 404 отдаёт JSON, а не HTML", async ({ request }) => {
  const health = await request.get("/api/v1/health");
  expect(health.ok()).toBeTruthy();
  const notFound = await request.get("/api/v1/no-such-route");
  expect(notFound.status()).toBe(404);
  expect(notFound.headers()["content-type"]).toContain("application/json");
});

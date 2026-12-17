import { defineConfig, devices } from "@playwright/test";

// Требует собранный фронтенд и запущенный API (см. package.json → test:e2e).
// Playwright может быть недоступен в изолированных окружениях без доступа к CDN браузеров —
// тогда используйте pnpm test (Vitest) для модульных/компонентных тестов.
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});

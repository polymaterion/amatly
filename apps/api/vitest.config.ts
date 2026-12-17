import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // тесты используют одну тестовую БД — файлы выполняются последовательно
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});

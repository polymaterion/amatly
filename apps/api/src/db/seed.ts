import { fileURLToPath } from "node:url";
import path from "node:path";
import { slugify } from "@amatly/shared";
import { loadConfig } from "../config.js";
import { createDb, schema, type Db } from "./client.js";

export const INITIAL_CITIES = [
  "Москва",
  "Санкт-Петербург",
  "Казань",
  "Краснодар",
  "Воронеж",
  "Волгоград",
  "Нижний Новгород",
  "Сочи",
];

export const INITIAL_CATEGORIES = [
  "Работа",
  "Недвижимость",
  "Услуги",
  "Транспорт и перевозки",
  "Куплю / продам",
  "Обучение",
  "Услуги красоты",
  "Другое",
];

/** Идемпотентно: повторный запуск не создаёт дубликатов и не трогает существующие записи. */
export async function seedDictionaries(db: Db): Promise<void> {
  await db
    .insert(schema.cities)
    .values(INITIAL_CITIES.map((name, i) => ({ name, sortOrder: (i + 1) * 10 })))
    .onConflictDoNothing();

  await db
    .insert(schema.categories)
    .values(
      INITIAL_CATEGORIES.map((name, i) => ({
        name,
        slug: slugify(name),
        sortOrder: (i + 1) * 10,
      })),
    )
    .onConflictDoNothing();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const cfg = loadConfig();
  const h = createDb(cfg.DATABASE_URL);
  seedDictionaries(h.db)
    .then(() => console.log("Справочники заполнены"))
    .catch((e) => {
      console.error("Ошибка seed:", e);
      process.exitCode = 1;
    })
    .finally(() => h.close());
}

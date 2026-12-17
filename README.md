# Amatly

Бесплатная доска объявлений для туркмен в России. Сайт + Telegram Mini App + Telegram-бот.

Домен: **amatly.ru**. Полное ТЗ и архитектурные решения — в `docs/`.

## Структура

```
apps/web         сайт и Mini App (React + Vite + Tailwind), SSR-метаданные и SEO
apps/api         backend (Fastify + Drizzle ORM + PostgreSQL)
apps/bot         Telegram-бот (long polling, доставка уведомлений)
packages/shared  общие Zod-схемы, типы и константы
infra/           Docker Compose, nginx, скрипты бэкапа/восстановления/сертификатов
docs/            документация, список функций, план развёртывания
```

## Технологии

TypeScript, React 19, Vite, Tailwind CSS 4, Fastify 5, Drizzle ORM, PostgreSQL 16,
Zod, Vitest, Playwright, Docker Compose, node-cron, sharp, Telegram Bot API.

## Быстрый старт (разработка)

```bash
pnpm install

# поднять Postgres и MinIO (S3) для разработки
docker compose -f infra/docker/docker-compose.dev.yml up -d

cp .env.example .env   # заполнить TELEGRAM_BOT_TOKEN, ADMIN_TELEGRAM_IDS и т.д.

pnpm --filter @amatly/api db:migrate
pnpm --filter @amatly/api db:seed

pnpm --filter @amatly/api dev     # http://localhost:3000
pnpm --filter @amatly/web dev     # http://localhost:5173 (проксирует /api на 3000)
pnpm --filter @amatly/bot dev     # long polling бота
```

## Тесты

```bash
pnpm -r typecheck
pnpm --filter @amatly/shared test
pnpm --filter @amatly/bot test
pnpm --filter @amatly/web test        # Vitest (jsdom, компонентные)
pnpm --filter @amatly/api test        # Vitest на реальной PostgreSQL (amatly_test)
pnpm --filter @amatly/web test:e2e    # Playwright, критические сценарии (п. 26 ТЗ)
```

**112 автотестов** покрывают: авторизацию Telegram (initData, Login Widget, CSRF, сессии),
жизненный цикл объявлений, модерацию, срок публикации 30 дней и архивацию, поиск (включая
устойчивость к SQL-инъекциям), фотографии (проверка содержимого файла, лимиты, права),
избранное, жалобы, справочники городов/категорий, SEO (мета-теги, sitemap, защита от XSS,
noindex для приватных страниц), внутренний API бота, ограничения целостности БД.

Playwright требует скачивания браузера Chromium; в изолированных окружениях без доступа к
CDN браузеров это может быть недоступно — тогда полагайтесь на Vitest-тесты API и компонентов,
которые не требуют браузера.

## Продакшен-развёртывание

Проект рассчитан на сервер, где уже есть общий nginx и другие проекты: своего nginx-контейнера
нет, наружу торчит только API-порт на `127.0.0.1`, существующий nginx хоста проксирует на него.

- **Пошаговая инструкция для запуска со смартфона через GitHub + Termius:**
  `docs/deployment-shared-server.md`
- Краткая версия команд и общее описание: `docs/deployment.md`

```bash
cp .env.example .env   # заполнить продакшен-значения, включая пароль БД
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d --build
```

Затем подключить `infra/nginx-host/amatly.conf` к существующему nginx хоста (см. инструкцию).

## Статус реализации (все этапы п. 27 ТЗ)

| # | Этап | Статус |
|---|---|---|
| 1 | Структура монорепозитория | ✅ |
| 2 | TypeScript, React, Vite, Fastify | ✅ |
| 3 | PostgreSQL + Drizzle ORM | ✅ |
| 4 | Схема БД и миграции | ✅ |
| 5 | Telegram-авторизация (initData + Login Widget) | ✅ |
| 6 | API объявлений | ✅ |
| 7 | Каталог и карточка объявления | ✅ |
| 8 | Создание и редактирование объявлений | ✅ |
| 9 | Загрузка фотографий | ✅ |
| 10 | Модерация | ✅ |
| 11 | Избранное и жалобы | ✅ |
| 12 | Telegram-бот | ✅ |
| 13 | Админ-панель | ✅ |
| 14 | Срок публикации 30 дней | ✅ |
| 15 | SEO | ✅ |
| 16 | Docker-развёртывание | ✅ |
| 17 | Тестирование | ✅ (112 тестов) |
| 18 | Проверка доступности из России | ⚠️ см. `docs/russia-access-checklist.md` |

Архитектурные решения: `docs/decisions.md`. Список функций: `docs/features.md`.

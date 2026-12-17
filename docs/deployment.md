# Развёртывание в production (общий сервер с другими проектами)

Этот проект рассчитан на сервер, где уже работает общий nginx и другие проекты.
Amatly не устанавливает свой nginx и не занимает порты 80/443 — Docker-сервисы работают
в изолированной сети, наружу торчит только один порт API на `127.0.0.1`, а существующий
nginx хоста проксирует на него запросы.

Подробная пошаговая инструкция для запуска через Termius — в
`docs/deployment-shared-server.md`. Здесь — краткая версия команд.

## 1. Код на сервере

```bash
mkdir -p /opt/amatly && cd /opt/amatly
git clone <URL вашего GitHub-репозитория> .
```

## 2. Переменные окружения

```bash
cp .env.example .env
nano .env   # или vi .env
```

Обязательно заполнить:
- `POSTGRES_PASSWORD` — `openssl rand -hex 20`
- `SESSION_SECRET` — `openssl rand -hex 32`
- `BOT_INTERNAL_TOKEN` — `openssl rand -hex 32`
- `TELEGRAM_BOT_TOKEN` — токен от @BotFather
- `TELEGRAM_BOT_USERNAME` — username бота без `@`
- `ADMIN_TELEGRAM_IDS` — ваш Telegram ID
- `PUBLIC_URL` — пока `http://<IP-сервера>`, позже `https://amatly.ru`
- `API_HOST_PORT` — порт на хосте для API, по умолчанию `3000`; смените, если занят другим проектом

## 3. Запуск контейнеров

```bash
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d --build
```

Миграции и заполнение справочников (города/категории) выполняются автоматически при старте.

## 4. Проверка изнутри сервера

```bash
curl http://127.0.0.1:${API_HOST_PORT:-3000}/api/v1/health
# ожидается: {"status":"ok"}
```

## 5. Подключение к общему nginx хоста

См. `infra/nginx-host/amatly.conf` — фрагмент конфигурации, который нужно добавить
в существующий nginx хоста (не в контейнер). После этого сайт станет доступен снаружи
по IP сервера, а позже — по домену `amatly.ru`, как только настроите DNS и HTTPS
(`certbot --nginx -d amatly.ru -d www.amatly.ru`).

## 6. Бэкапы

Выполняются автоматически ежедневно в 03:30 внутри контейнера `backup`, хранятся 14 дней
в Docker volume `backups`. Ручной запуск:

```bash
docker compose -f infra/docker/docker-compose.yml exec backup /usr/local/bin/backup.sh
```

Восстановление:

```bash
docker compose -f infra/docker/docker-compose.yml exec backup ls /backups
infra/scripts/restore.sh /путь/к/дампу.sql.gz
```

## 7. Обновление без потери данных

```bash
cd /opt/amatly
git pull
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d --build
```

Миграции применяются автоматически при старте API; данные в volume `pgdata` сохраняются.

## 8. Проверка доступности из России

См. `docs/russia-access-checklist.md`.

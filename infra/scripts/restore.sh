#!/bin/sh
# Восстановление БД из дампа.
# Использование: infra/scripts/restore.sh /путь/к/amatly-YYYYMMDD-HHMMSS.sql.gz
# ВНИМАНИЕ: текущие данные в базе будут заменены.
set -eu
FILE="${1:?Укажите файл дампа}"
[ -f "$FILE" ] || { echo "Файл не найден: $FILE" >&2; exit 1; }
gzip -t "$FILE" || { echo "Архив повреждён" >&2; exit 1; }

COMPOSE="docker compose -f infra/docker/docker-compose.yml --env-file .env"
printf "Заменить данные БД содержимым %s? Введите yes: " "$FILE"
read -r ans
[ "$ans" = "yes" ] || { echo "Отменено"; exit 1; }

$COMPOSE stop api bot
$COMPOSE exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$POSTGRES_DB\" WITH (FORCE)" -c "CREATE DATABASE \"$POSTGRES_DB\" OWNER \"$POSTGRES_USER\""'
gunzip -c "$FILE" | $COMPOSE exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q'
$COMPOSE start api bot
echo "Восстановление завершено"

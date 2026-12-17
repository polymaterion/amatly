#!/bin/sh
# Ежедневный дамп PostgreSQL. Переменные PG* берутся из окружения контейнера.
set -eu
DIR=/backups
KEEP="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$DIR/amatly-$STAMP.sql.gz"
TMP="$OUT.partial"

mkdir -p "$DIR"
# пишем во временный файл: оборванный дамп не должен выглядеть как готовая копия
if pg_dump --no-owner --no-privileges | gzip -9 > "$TMP"; then
  # проверяем, что архив читается и не пустой
  if gzip -t "$TMP" && [ "$(wc -c < "$TMP")" -gt 200 ]; then
    mv "$TMP" "$OUT"
    echo "[backup] OK $OUT ($(wc -c < "$OUT") bytes)"
  else
    rm -f "$TMP"; echo "[backup] ОШИБКА: дамп повреждён" >&2; exit 1
  fi
else
  rm -f "$TMP"; echo "[backup] ОШИБКА: pg_dump завершился с ошибкой" >&2; exit 1
fi

# ротация
find "$DIR" -name 'amatly-*.sql.gz' -mtime +"$KEEP" -print -delete

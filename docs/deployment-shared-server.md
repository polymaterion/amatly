# Пошаговый запуск через GitHub + Termius (со смартфона)

Эта инструкция рассчитана на ваш случай: нет компьютера, есть мобильный браузер (GitHub)
и Termius (SSH-доступ к серверу). На сервере уже есть другие проекты и общий nginx.

Всё, что помечено 📱 — делается в браузере на телефоне.
Всё, что помечено 💻 — делается в Termius (командная строка сервера).

---

## Часть A. Загрузка кода на GitHub 📱

1. Откройте github.com в мобильном браузере, войдите в аккаунт.
2. Нажмите **+** → **New repository**.
   - Имя: например `amatly`.
   - Видимость: **Private** (в коде есть структура вашего проекта — лучше не публиковать).
   - Не добавляйте README/gitignore при создании — репозиторий должен быть пустым.
   - **Create repository**.
3. На странице пустого репозитория нажмите **uploading an existing file**
   (или **Add file → Upload files**).
4. Нажмите **choose your files**, выберите скачанный `amatly.zip`.
   - GitHub сам распакует ZIP при загрузке через веб-интерфейс и правильно разложит все
     папки и файлы — отдельно распаковывать ничего не нужно.
   - Если браузер предложит загрузить именно содержимое ZIP, а не сам архив — соглашайтесь,
     это то же самое, что и стандартная загрузка.
5. Внизу страницы введите комментарий к коммиту (например `initial import`) и нажмите
   **Commit changes**.
6. Дождитесь завершения загрузки (может занять пару минут — файлов много). Обновите страницу
   репозитория и убедитесь, что видны папки `apps`, `packages`, `infra`, `docs`.

**Важно:** файл `.env` в архиве отсутствует (это сделано намеренно — там секреты). Вы создадите
его прямо на сервере в части B.

### Если что-то не поместилось за одну загрузку

GitHub через веб-интерфейс иногда режет очень большие пачки файлов. Если после коммита часть
папок пустая — повторите шаг 3–5 ещё раз, выбрав тот же ZIP: GitHub домержит недостающие файлы
поверх уже загруженных (конфликтов не будет, structure идентична).

---

## Часть B. Настройка на сервере через Termius 💻

### B.1. Подключение и проверка окружения

Откройте Termius, подключитесь к серверу как обычно. Проверьте, что установлены нужные
инструменты:

```bash
docker --version
docker compose version
git --version
```

Если `docker compose version` выдаёт ошибку — установлен старый Docker без плагина Compose,
используйте `docker-compose` (через дефис) везде далее вместо `docker compose`.

### B.2. Клонирование репозитория

```bash
mkdir -p /opt/amatly
cd /opt/amatly
git clone https://github.com/ВАШ_ЛОГИН/amatly.git .
```

Если репозиторий приватный, Git спросит логин/пароль — используйте **Personal Access Token**
вместо пароля (GitHub требует токен, не обычный пароль, для HTTPS-клонирования):

📱 Сгенерировать токен: GitHub → фото профиля → **Settings** → в самом низу слева
**Developer settings** → **Personal access tokens** → **Tokens (classic)** →
**Generate new token (classic)** → отметить галочку **repo** → **Generate token** →
скопировать токен (он показывается один раз).

При запросе логина в Termius: имя пользователя — ваш GitHub-логин, пароль — вставьте токен.

Проверьте, что файлы на месте:

```bash
ls
# ожидается: apps  docs  infra  packages  README.md  package.json  pnpm-workspace.yaml  ...
```

### B.3. Проверка занятых портов (важно на сервере с другими проектами)

```bash
sudo ss -tlnp | grep -E ':80 |:443 |:3000 |:5432 '
```

- Порты **80** и **443** должны быть заняты вашим существующим nginx — это нормально,
  Amatly их не трогает.
- Порт **3000** — если свободен, ничего менять не нужно. Если занят другим проектом,
  запомните это и на шаге B.5 укажите другой `API_HOST_PORT` (например `3001`).
- Порт **5432** (PostgreSQL) не будет опубликован наружу вовсе — Amatly использует свой
  контейнер БД в изолированной сети, конфликтов с чужим Postgres не будет.

### B.4. Токен Telegram-бота

📱 В Telegram найдите **@BotFather** → `/newbot` → следуйте инструкциям (придумайте имя и
username, например `amatly_bot`). BotFather выдаст токен вида `123456789:AAExxxxxxxxxxx` —
скопируйте его.

Узнайте свой Telegram ID (нужен для прав администратора):
📱 Найдите в Telegram бота **@userinfobot**, напишите ему `/start` — он покажет ваш ID
(число вида `123456789`).

### B.5. Файл переменных окружения

```bash
cd /opt/amatly
cp .env.example .env
nano .env
```

В редакторе `nano` (навигация стрелками, сохранить — `Ctrl+O`, `Enter`, выйти — `Ctrl+X`)
заполните строки:

```
POSTGRES_PASSWORD=<вставьте случайную строку, см. ниже>
SESSION_SECRET=<вставьте случайную строку, см. ниже>
BOT_INTERNAL_TOKEN=<вставьте случайную строку, см. ниже>
TELEGRAM_BOT_TOKEN=<токен от BotFather>
TELEGRAM_BOT_USERNAME=<username бота без @>
ADMIN_TELEGRAM_IDS=<ваш Telegram ID>
PUBLIC_URL=http://<IP-адрес вашего сервера>
API_HOST_PORT=3000
```

Случайные строки для паролей и секретов сгенерируйте прямо в Termius **до** открытия nano
(выполните эти три команды, скопируйте результат каждой в соответствующую строку):

```bash
openssl rand -hex 20   # → вставить в POSTGRES_PASSWORD
openssl rand -hex 32   # → вставить в SESSION_SECRET
openssl rand -hex 32   # → вставить в BOT_INTERNAL_TOKEN
```

Узнать IP сервера, если не знаете точно:

```bash
curl -s ifconfig.me
```

Сохраните файл (`Ctrl+O`, `Enter`, `Ctrl+X`).

### B.6. Сборка и запуск контейнеров

```bash
cd /opt/amatly
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d --build
```

Первая сборка займёт несколько минут (скачивание образов, установка зависимостей, сборка
фронтенда). Следите за выводом — в конце должно быть похоже на:

```
✔ Container amatly-postgres-1  Started
✔ Container amatly-api-1       Started
✔ Container amatly-bot-1       Started
✔ Container amatly-backup-1    Started
```

Проверьте статус контейнеров:

```bash
docker compose -f infra/docker/docker-compose.yml ps
```

Все должны быть в состоянии `running` (или `healthy` для postgres/api).

### B.7. Проверка, что API отвечает

```bash
curl http://127.0.0.1:3000/api/v1/health
```

Ожидается: `{"status":"ok"}`. Если порт меняли в `.env` — подставьте свой.

Если ошибка — посмотрите логи:

```bash
docker compose -f infra/docker/docker-compose.yml logs api --tail=50
```

### B.8. Подключение к существующему nginx хоста

Посмотрите, где у вас лежат конфиги других проектов:

```bash
ls /etc/nginx/sites-available/ 2>/dev/null
ls /etc/nginx/conf.d/ 2>/dev/null
```

Скопируйте готовый фрагмент конфигурации Amatly в тот же каталог, где лежат конфиги
остальных ваших проектов (пример для `conf.d`, поправьте путь под свой сервер):

```bash
sudo cp /opt/amatly/infra/nginx-host/amatly.conf /etc/nginx/conf.d/amatly.conf
```

Если используете `sites-available` + `sites-enabled`:

```bash
sudo cp /opt/amatly/infra/nginx-host/amatly.conf /etc/nginx/sites-available/amatly.conf
sudo ln -s /etc/nginx/sites-available/amatly.conf /etc/nginx/sites-enabled/amatly.conf
```

Откройте скопированный файл и при необходимости поправьте порт `127.0.0.1:3000` на тот,
что указали в `API_HOST_PORT`:

```bash
sudo nano /etc/nginx/conf.d/amatly.conf
```

Поскольку DNS для `amatly.ru` ещё не настроен, замените строку
`server_name amatly.ru www.amatly.ru;` на `server_name _;` (это сделает блок дефолтным —
сайт откроется просто по IP сервера). Когда DNS будет готов, верните домен обратно и
настройте HTTPS (см. B.10).

Проверьте конфигурацию и перезагрузите nginx:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Если `nginx -t` жалуется на конфликт `server_name _;` с другим проектом, который уже
использует дефолтный блок — не меняйте `server_name`, а вместо этого откройте сайт по
адресу `http://<IP-сервера>:3000/` напрямую, временно опубликовав порт наружу:

```bash
# только для временной проверки, не для постоянной работы:
sudo sed -i 's/127.0.0.1:${API_HOST_PORT:-3000}/0.0.0.0:${API_HOST_PORT:-3000}/' infra/docker/docker-compose.yml
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d
```

и откройте `http://<IP-сервера>:3000/`. После того как разберётесь с nginx, верните
`127.0.0.1` обратно.

### B.9. Проверка в браузере

📱 Откройте `http://<IP-сервера>/` (или `http://<IP-сервера>:3000/` при временном варианте) —
должна открыться главная страница Amatly.

Проверьте бота: 📱 найдите вашего бота в Telegram по username, нажмите **Start** —
должно появиться приветствие с кнопками.

### B.10. Домен и HTTPS (когда DNS будет готов)

Когда пропишете DNS-записи `amatly.ru` → IP сервера:

```bash
sudo nano /etc/nginx/conf.d/amatly.conf
# вернуть: server_name amatly.ru www.amatly.ru;
sudo nginx -t && sudo systemctl reload nginx
```

Затем получить сертификат (если certbot уже используется на сервере для других доменов):

```bash
sudo certbot --nginx -d amatly.ru -d www.amatly.ru
```

После этого обновите `.env`:

```
PUBLIC_URL=https://amatly.ru
```

и перезапустите API, чтобы подхватить новое значение:

```bash
cd /opt/amatly
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d
```

---

## Часть C. Полезные команды на будущее 💻

Посмотреть логи:

```bash
docker compose -f infra/docker/docker-compose.yml logs -f api
docker compose -f infra/docker/docker-compose.yml logs -f bot
```

Перезапустить всё:

```bash
docker compose -f infra/docker/docker-compose.yml --env-file .env restart
```

Остановить:

```bash
docker compose -f infra/docker/docker-compose.yml down
```

(данные в volumes `pgdata`, `uploads`, `backups` при этом сохраняются)

Обновить код после новых изменений в GitHub:

```bash
cd /opt/amatly
git pull
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d --build
```

---

## Возможные проблемы

**`git clone` просит пароль и не принимает обычный пароль GitHub** — используйте Personal
Access Token, см. шаг B.2.

**Порт 3000 уже занят другим проектом** — измените `API_HOST_PORT` в `.env` на свободный
(например `3001`), пересоздайте контейнеры (`up -d --build`) и укажите тот же порт в
`infra/nginx-host/amatly.conf`.

**`docker compose` не найден** — на старых серверах команда называется `docker-compose`
(через дефис). Замените во всех командах этой инструкции.

**Сборка падает из-за нехватки памяти** — сборка фронтенда и TypeScript требует ~1–2 ГБ RAM;
на слабом VPS временно добавьте swap:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
```

**Nginx хоста ругается на конфликт `server_name`** — см. решение в шаге B.8 (временный
доступ по порту напрямую).

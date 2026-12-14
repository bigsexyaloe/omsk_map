# Омск в годы Великой Отечественной войны — Интерактивная карта

Интерактивная карта заводов Омска, эвакуированных в 1941–1945 гг.

> Общий контекст проекта (сервер, репозитории, безопасность, план):
> https://github.com/bigsexyaloe/infra/blob/main/docs/PROJECT_CONTEXT.md

## Стек

| Компонент | Технология |
|-----------|-----------|
| Фронтенд | HTML + JS (Leaflet), статический |
| Бэкенд | FastAPI (Python 3.11, Alpine), Docker |
| База данных | PostgreSQL 17 (точки, добавленные через `/add`) |
| Старые точки | `backend/data/places.json` (7 заводов, hardcoded) |

## Структура

```
omsk_map/
├── backend/
│   ├── main.py              # FastAPI: приложение, CORS, роуты
│   ├── config.py            # env: PG_*, ADD_PASSWORD, UPLOAD_DIR, MAX_UPLOAD_MB, CORS_ORIGINS
│   ├── auth.py              # HTTP Basic Auth (только пароль)
│   ├── db.py                # PostgreSQL: places_new
│   ├── places.py            # legacy places.json
│   ├── uploads.py           # валидация/сохранение/удаление фото
│   ├── schema.sql           # схема places_new + ID с 1000
│   ├── requirements.txt / requirements-dev.txt / .env.example
│   └── data/
│       ├── places.json      # Старые 7 точек (исходные данные)
│       └── uploads/         # Загруженные фото (volume mount)
├── frontend/
│   ├── index.html / add.html / delete.html
│   ├── js/app.js            # карта, галерея
│   ├── js/add.js            # форма добавления
│   ├── js/delete.js         # удаление точек
│   ├── css/style.css
│   └── assets/images/       # Фото старых 7 заводов
├── tests/                   # pytest (API с моками)
├── scripts/deploy-omsk.sh   # деплой на сервере
├── .github/workflows/       # CI + deploy
├── Dockerfile.backend
└── docs/                    # актуальная архитектура
```

## API

### GET /api/places
Возвращает все точки: 7 старых (из JSON) + новые (из БД).

```json
[
  {"id": 1, "title": "Завод № 173", "coordinates": [54.93, 73.28], "images": [{"src": "21.jpg", "description": ""}]},
  {"id": 1000, "title": "Новый завод", "coordinates": [54.99, 73.40], "images": [{"src": "/uploads/abc.jpg"}], "source": "new"}
]
```

### POST /api/places
Добавляет новую точку. Требует HTTP Basic Auth (пароль — `ADD_PASSWORD`).  
Поля формы: `title`, `description`, `latitude`, `longitude`, `files` (multipart).
Фото: `jpg/jpeg/png/webp/gif`, до `MAX_UPLOAD_MB` (по умолчанию 16 MB).
Новые точки получают ID начиная с **1000** (старые — 1..7).

### GET /api/places/new
Список новых точек из БД. Требует авторизацию.

### DELETE /api/places/{id}
Удаляет точку и файлы фото. Требует авторизацию.

## Аутентификация

HTTP Basic Auth: логин не проверяется, пароль — `ADD_PASSWORD`.
`/add` и `/delete` дополнительно защищены nginx Basic Auth (`.htpasswd`, bcrypt).
Перебор ограничен rate limit в nginx (`/api/` — 5 r/s, `/add`/`/delete` —
30 r/m) и fail2ban (`nginx-api-auth` по 401 на `/api/*`).
`CORS_ORIGINS` (по умолчанию `*`); `MAX_UPLOAD_MB=16`; `UPLOAD_DIR` — каталог фото.
Документация FastAPI (`/docs`, `/redoc`, `/openapi.json`) в целях безопасности
отключена; backend слушает только `127.0.0.1:8000`.

## Тесты и линтер

```bash
pip install -r backend/requirements-dev.txt
ruff check backend tests
pytest -q
node --check frontend/js/app.js
node --check frontend/js/add.js
node --check frontend/js/delete.js
```

CI: `.github/workflows/ci.yml`. Тесты — unit/API с моками БД/загрузок.

## Деплой

Frontend → статические файлы в `/var/www/doblestnaroda.ru/` (Nginx на хосте).  
Backend → Docker-контейнер `omsk-backend`, `--network host`, `PG_HOST=127.0.0.1`.  
Photos → хостовый volume `/opt/doblestnaroda/backend/data/` → `/app/data/`.

Деплой:
- скрипт `scripts/deploy-omsk.sh` (запускается на сервере: клонирует репозиторий,
  обновляет frontend/backend, пересоздаёт контейнер);
- workflow `.github/workflows/deploy-doblestnaroda.yml` (push в `master` или
  ручной запуск). GitHub secrets: `SSH_KEY`, `SERVER_IP`, `SERVER_USER`.
  SSH-порт сервера — `48222` (нестандартный).

```bash
# Клонировать
git clone https://github.com/bigsexyaloe/omsk_map.git

# Backend (сборка из корня репозитория: Dockerfile копирует backend/)
docker build -t omsk-backend -f Dockerfile.backend .
# На сервере переменные backend хранятся в /opt/doblestnaroda/backend/.env (chmod 600);
# деплой-скрипт передаёт их через --env-file. Локально — свой env-файл.
docker run -d --name omsk-backend --restart unless-stopped --network host \
  -v /opt/doblestnaroda/backend/data:/app/data \
  --env-file /opt/doblestnaroda/backend/.env \
  omsk-backend

# Frontend (требуется infra-репозиторий для Nginx конфига)
scp -P 48222 -r frontend/* root@89.108.76.149:/var/www/doblestnaroda.ru/

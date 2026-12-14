# Архитектура `omsk_map`

Актуально на 2026-12-14. Общий контекст проекта (сервер, инфраструктура,
безопасность) — `infra/docs/PROJECT_CONTEXT.md`.

## Обзор

Интерактивная карта заводов Омска, эвакуированных в 1941–1945 гг.

- **Frontend:** статические HTML/CSS/JS, Leaflet 1.9.4 (CDN), без сборщика.
- **Backend:** FastAPI (Python 3.11, Docker), psycopg2.
- **БД:** PostgreSQL 17, таблица `places_new`.
- **Старые точки:** 7 заводов из `backend/data/places.json` (read-only).
- **Веб-сервер:** nginx на хосте (описан в `infra`), проксирует `/api/` и
  `/uploads/` на `127.0.0.1:8000`.
- **Безопасность:** uvicorn слушает только loopback (`127.0.0.1:8000`);
  `/docs`, `/redoc`, `/openapi.json` отключены; nginx ограничивает частоту
  запросов (`limit_req`: `/api/` — 5 r/s, `/add`/`/delete` — 30 r/m) и закрывает
  `/add`/`/delete` Basic Auth (bcrypt `.htpasswd`); fail2ban (`nginx-api-auth`)
  банит IP за 401 на `/api/*`.

## Структура

```
omsk_map/
├── backend/
│   ├── main.py          # FastAPI: приложение, CORS, роуты
│   ├── config.py        # env: PG_*, ADD_PASSWORD, UPLOAD_DIR, MAX_UPLOAD_MB, CORS_ORIGINS
│   ├── auth.py          # HTTP Basic Auth (проверяется только пароль)
│   ├── db.py            # PostgreSQL: выборка/вставка/удаление places_new
│   ├── places.py        # чтение legacy places.json
│   ├── uploads.py       # валидация и сохранение фото, удаление файлов
│   ├── schema.sql       # схема places_new + setval(id с 1000)
│   ├── requirements.txt / requirements-dev.txt
│   ├── .env.example
│   └── data/
│       ├── places.json  # 7 старых точек
│       └── uploads/     # загруженные фото (volume на сервере)
├── frontend/
│   ├── index.html       # карта + сайдбар + галерея
│   ├── add.html         # форма добавления точки
│   ├── delete.html      # список/удаление новых точек
│   ├── js/app.js        # карта, галерея, fallback
│   ├── js/add.js        # логика /add
│   ├── js/delete.js     # логика /delete
│   ├── css/style.css
│   └── assets/images/   # фото 7 старых заводов
├── tests/               # pytest (API с моками)
├── scripts/deploy-omsk.sh
├── .github/workflows/   # ci.yml, deploy-doblestnaroda.yml
├── Dockerfile.backend
└── docs/
```

## API

| Метод | Путь | Auth | Описание |
|---|---|---|---|
| GET | `/health` | нет | `{"status": "ok"}` |
| GET | `/api/places` | нет | legacy (7) + новые из БД |
| GET | `/api/places/new` | Basic | только новые из БД |
| GET | `/api/places/{id}` | нет | поиск: сначала БД, затем legacy |
| POST | `/api/places` | Basic | добавить точку + фото |
| DELETE | `/api/places/{id}` | Basic | удалить точку из БД + файлы фото |

- Auth: HTTP Basic; **проверяется только пароль** (`ADD_PASSWORD`), логин
  игнорируется (совместимость с `/add` и `/delete`).
- `POST /api/places`: поля `title`, `description`, `latitude`, `longitude`,
  `files` (multipart, несколько файлов).
- Загрузки: только расширения `jpg/jpeg/png/webp/gif`, проверяется
  `Content-Type` (если передан), лимит `MAX_UPLOAD_MB` (по умолчанию 16 MB,
  совпадает с `client_max_body_size 16m` в nginx). Имя файла генерируется
  случайно (`token_hex(8) + расширение`), исходное имя не используется.
- Ошибки: `400` — неверный тип/расширение, `413` — превышен размер,
  `401` — неверный пароль, `404` — точка не найдена.

## Данные

- `places_new`: `id SERIAL PK`, `title`, `description`, `latitude`,
  `longitude`, `images JSONB`, `created_at`.
- **ID:** legacy-точки занимают `1..7`; новые точки начинаются с **1000**
  (`setval` в `schema.sql`), чтобы не было коллизий.
- Legacy-точки читаются из `backend/data/places.json` (путь относительно
  `backend/`, не зависит от cwd).
- При удалении новой точки удаляются её файлы из `UPLOAD_DIR` (только
  безопасные имена внутри каталога).

## Frontend

- Дизайн главной: сплит **58/42** на десктопе; на мобильном — карта на весь
  экран + **bottom sheet** с ручкой. Шрифты Google Fonts: `Playfair Display`
  (заголовки) + `Inter` (интерфейс), палитра бордо/бумага/графит.
- `js/app.js`: загрузка `/api/places`, fallback, карта Leaflet с приглушёнными
  тайлами OSM (плавающий контрол атрибуции отключён, подпись OSM/Leaflet — в подвале),
  нумерованные маркеры с активным состоянием,
  список предприятий в панели, галерея, лайтбокс (клавиатура/свайпы).
- `js/add.js`: мини-карта, выбор координат, отправка multipart с Basic Auth.
- `js/delete.js`: список новых точек, удаление.
- Все API-запросы относительные (`/api/...`), поэтому фронтенд и backend
  должны быть на одном origin (nginx на сервере).

## Конфигурация

Переменные окружения backend (см. `backend/.env.example`):

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `PG_HOST` / `PG_PORT` | `127.0.0.1` / `5432` | PostgreSQL |
| `PG_USER` / `PG_DB` | `app_user` / `omsk_map` | роль и БД |
| `PG_PASSWORD` | — (обязательна) | пароль PG |
| `ADD_PASSWORD` | — (обязательна) | пароль админки `/add`, `/delete` |
| `UPLOAD_DIR` | `/app/data/uploads` | каталог фото |
| `MAX_UPLOAD_MB` | `16` | лимит размера файла |
| `CORS_ORIGINS` | `*` | список origin через запятую или `*` |

## Деплой

- Backend: `Dockerfile.backend` (контекст — корень репозитория), контейнер
  `omsk-backend`, `--network host`, `--env-file /opt/doblestnaroda/backend/.env`;
  uvicorn слушает `127.0.0.1:8000` (доступен только nginx на хосте).
- Frontend: статика в `/var/www/doblestnaroda.ru/` (nginx в `infra`).
- Фото: volume `/opt/doblestnaroda/backend/data/` → `/app/data/`.
- Скрипт: `scripts/deploy-omsk.sh` (на сервере).
- CI/CD: `.github/workflows/deploy-doblestnaroda.yml` — push в `master`
  (изменения `frontend/**`, `backend/**`, `Dockerfile.backend`) или
  `workflow_dispatch`; тесты перед деплоем; SSH-ключ (`SSH_KEY`),
  `SERVER_IP`, `SERVER_USER`; SSH-порт `48222`.

## Тесты и CI

```bash
pip install -r backend/requirements-dev.txt
ruff check backend tests
pytest -q
node --check frontend/js/app.js
node --check frontend/js/add.js
node --check frontend/js/delete.js
```

`.github/workflows/ci.yml` запускает это на push/PR.

## Известные ограничения

- HTTP Basic с одним общим паролем (пользователи не разделяются); попытки
  ограничены nginx `limit_req` и fail2ban `nginx-api-auth`.
- CORS по умолчанию `*` (сужается через `CORS_ORIGINS`).
- Нет интеграционных тестов с реальной БД и браузерных тестов.
- Нет пагинации `/api/places` (объём данных небольшой).

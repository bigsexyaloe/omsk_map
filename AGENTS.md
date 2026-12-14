# AGENTS.md — контракт для AI-агентов (репозиторий `omsk_map`)

## Что это
Сайт «Доблесть народа» / «Заводы Омска»: интерактивная карта на Leaflet
(vanilla HTML/CSS/JS) + FastAPI + PostgreSQL. Админка `/add` и `/delete`
(HTTP Basic Auth, пароль `ADD_PASSWORD`).

Общий контекст проекта:
https://github.com/bigsexyaloe/infra/blob/main/docs/PROJECT_CONTEXT.md

## Перед началом работы
1. Прочитай `README.md`, `docs/architecture.md`, `infra/docs/PROJECT_CONTEXT.md`.
2. Найди активную спецификацию в `infra/docs/specs/`.
3. Проверь `git status`; работай в отдельной ветке/worktree.
4. Секреты — только из KeePass и серверного env-файла; не печатай и не коммить.

## Карта репозитория
- `backend/main.py` — FastAPI-приложение, CORS, роуты.
- `backend/config.py` — env (`PG_*`, `ADD_PASSWORD`, `UPLOAD_DIR`, `MAX_UPLOAD_MB`, `CORS_ORIGINS`).
- `backend/auth.py` — HTTP Basic Auth (проверяется только пароль).
- `backend/db.py` — PostgreSQL (`places_new`).
- `backend/places.py` — legacy `data/places.json`.
- `backend/uploads.py` — валидация и сохранение/удаление фото.
- `backend/schema.sql` — таблица `places_new` + `setval` (ID с 1000).
- `backend/data/places.json` — 7 старых точек (merged с БД).
- `backend/.env.example`, `backend/requirements-dev.txt`, `backend/requirements.txt`.
- `frontend/index.html` — карта; `add.html`, `delete.html` — админка;
  `js/app.js`, `js/add.js`, `js/delete.js`, `css/style.css`, `assets/images/`.
- `Dockerfile.backend` — контекст сборки: **корень репозитория** (`COPY backend/...`).
- `tests/` — pytest; `docs/architecture.md` — актуальная архитектура.

## Команды
```bash
# Backend локально (из backend/)
pip install -r requirements.txt
export PG_HOST=127.0.0.1 PG_PORT=5432 PG_USER=app_user PG_DB=omsk_map \
       PG_PASSWORD=... ADD_PASSWORD=... UPLOAD_DIR=./data/uploads
uvicorn main:app --reload

# Сборка/запуск backend (из корня репозитория)
docker build -t omsk-backend -f Dockerfile.backend .
docker run -d --name omsk-backend --restart unless-stopped --network host \
  -v /opt/doblestnaroda/backend/data:/app/data \
  --env-file /opt/doblestnaroda/backend/.env omsk-backend

# Проверки
curl -s localhost:8000/health
curl -s -o /dev/null -w '%{http_code}\n' localhost:8000/api/places
curl -s -o /dev/null -w '%{http_code}\n' localhost:8000/api/places/new   # 401
curl -s -o /dev/null -w '%{http_code}\n' -u admin:... localhost:8000/api/places/new

# Тесты и линтер
pip install -r backend/requirements-dev.txt
ruff check backend tests
pytest -q
node --check frontend/js/app.js
node --check frontend/js/add.js
node --check frontend/js/delete.js
```
`PG_PASSWORD` и `ADD_PASSWORD` обязательны (без дефолтов). Фронтенд использует
относительные `/api/*` — для локальной проверки UI нужен same-origin прокси
(nginx); на сервере это nginx. Тесты — unit/API с моками БД/загрузок;
CI — `.github/workflows/ci.yml`.

## Границы
- ❌ Не коммитить `backend/.env`, `uploads/`, ключи, пароли; не писать пароли
  в README/код/доки (только `CHANGE_ME` в `.env.example`).
- ❌ Не хардкодить дефолтные пароли: `PG_PASSWORD`/`ADD_PASSWORD` только из env.
- ❌ Не менять схему БД без миграции/спеки; перед изменениями БД — бэкап
  (`systemctl start pg-backup.service` на сервере) и проверка восстановления.
- ❌ Не деплоить backend вручную с `-e PG_PASSWORD=...`: использовать
  `/opt/doblestnaroda/backend/.env` (`--env-file`, chmod 600) и `--network host`.
- ❌ Не удалять/не коммитить файлы в `/opt/doblestnaroda/backend/data/` (фото).
- ⚠️ Деплой: `scripts/deploy-omsk.sh` (на сервере) или workflow
  `.github/workflows/deploy-doblestnaroda.yml` (push в `master` / manual; secrets
  `SSH_KEY`, `SERVER_IP`, `SERVER_USER`; SSH-порт `48222`). Backend — `--env-file
  /opt/doblestnaroda/backend/.env`, `--network host`; frontend — в `/var/www/doblestnaroda.ru`.
- ⚠️ Загрузки: только `jpg/jpeg/png/webp/gif`, лимит `MAX_UPLOAD_MB` (16),
  имя файла генерируется случайно; не ослаблять проверки в `uploads.py`.
- ⚠️ ID: legacy-точки `1..7`, новые из БД — с **1000** (`setval` в `schema.sql`);
  не сбрасывать последовательность ниже 1000.
- ⚠️ CORS задаётся `CORS_ORIGINS` (по умолчанию `*`) — не хардкодить список заново.
- ⚠️ Auth: HTTP Basic, проверяется только пароль `ADD_PASSWORD` (логин игнорируется).
  Защита от перебора — в `infra`: nginx `limit_req` (`/api/`, `/add`, `/delete`),
  Basic Auth на `/add`/`/delete`, fail2ban jail `nginx-api-auth` (401 `/api/*`).
- ⚠️ Backend слушает только `127.0.0.1:8000`; `/docs`, `/redoc`, `/openapi.json`
  отключены — не включать и не менять на `0.0.0.0`.
- ⚠️ SSH-порт сервера — `48222` (deploy-workflow/docs/infra); не возвращать `22`.
- ⚠️ Нет интеграционных/браузерных тестов — известный долг.

## Секреты
- PG `app_user` — KeePass `infra/pg/app_user`.
- Пароль админки `/add`/`/delete` — KeePass `infra/omsk/admin`.
- На сервере — `/opt/doblestnaroda/backend/.env` (chmod 600), gitignored.
- Локально — свой `.env`/переменные (см. `.env.example`), не коммитить.

## SDD / контекст
- Спецификации: `infra/docs/specs/NNNN-slug/` (spec → plan → tasks → verify).
- Архитектурные решения — `infra/docs/adr/` (локального `docs/adr` пока нет).
- После значимого изменения обнови `infra/docs/PROJECT_CONTEXT.md` (перезаписать),
  допиши `infra/docs/CHANGELOG.md`, отметь `infra/docs/ROADMAP.md`.

## Definition of Done
1. `/health` — ok; `/api/places` — 200 и валидный JSON.
2. `/api/places/new`: без/со старым паролем — 401; с текущим — 200.
3. `ruff check backend tests`, `pytest -q`, `node --check` для `app.js`/`add.js`/`delete.js` проходят.
4. UI-проверка карты/`/add`/`/delete` (browse или ручная), если затронут фронт.
5. Секреты не в коде/доках/диффе; затронутые docs обновлены.
6. Коммит: `тип: что сделано` (на русском).

## Известные грабли
- Тесты — unit/API с моками, без реальной БД и браузерных тестов.
- CORS по умолчанию `*`; один общий пароль Basic Auth; rate limit — на стороне
  nginx/fail2ban (infra), локально его нет.
- Нет пагинации `/api/places` (объём данных небольшой).

## Ссылки
- `README.md`, `docs/architecture.md`, `docs/README.md`
- `infra/docs/PROJECT_CONTEXT.md` — общий контекст
- `infra/docs/specs/` — спецификации
- `scripts/deploy-omsk.sh` — деплой на сервере
- `.github/workflows/deploy-doblestnaroda.yml` — CI/CD деплой

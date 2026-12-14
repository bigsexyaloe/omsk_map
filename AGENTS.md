# AGENTS.md — контракт для AI-агентов (репозиторий `omsk_map`)

## Что это
Сайт «Доблесть народа» / «Заводы Омска»: интерактивная карта на Leaflet
(vanilla HTML/CSS/JS) + FastAPI + PostgreSQL. Админка `/add` и `/delete`
(HTTP Basic Auth, пароль `ADD_PASSWORD`).

Общий контекст проекта:
https://github.com/bigsexyaloe/infra/blob/main/docs/PROJECT_CONTEXT.md

## Перед началом работы
1. Прочитай `README.md`, `infra/docs/PROJECT_CONTEXT.md`; при необходимости
   `docs/architecture.md` / `docs/tech-spec.md` (частично устарели — код важнее).
2. Найди активную спецификацию в `infra/docs/specs/`.
3. Проверь `git status`; работай в отдельной ветке/worktree.
4. Секреты — только из KeePass и серверного env-файла; не печатай и не коммить.

## Карта репозитория
- `backend/main.py` — API, Basic Auth, загрузка файлов.
- `backend/schema.sql` — таблица `places_new`.
- `backend/data/places.json` — 7 старых точек (merged с БД).
- `backend/requirements.txt`, `backend/.env.example`.
- `frontend/index.html` — карта; `add.html`, `delete.html` — админка;
  `js/app.js`, `css/style.css`, `assets/images/`.
- `Dockerfile.backend` — контекст сборки: **корень репозитория** (`COPY backend/...`).
- `docs/` — описание/спецификация (проверять на актуальность).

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
  `SSH_KEY`, `SERVER_IP`, `SERVER_USER`). Backend — `--env-file
  /opt/doblestnaroda/backend/.env`, `--network host`; frontend — в `/var/www/doblestnaroda.ru`.
- ⚠️ `GET /api/places` объединяет старые точки 1–7 из `places.json` и новые из
  `places_new`; новые ID начинаются с 1 → возможны коллизии, учитывай.
- ⚠️ Auth: HTTP Basic, проверяется только пароль `ADD_PASSWORD` (логин игнорируется).
- ⚠️ CORS `*` и отсутствие валидации типа/размера загрузок — известные долги;
  менять только отдельной задачей/спекой.
- ⚠️ `docs/architecture.md` и `docs/tech-spec.md` местами устарели: код — истина,
  документацию обновляй в том же изменении.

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
3. `ruff check backend tests`, `pytest -q`, `node --check frontend/js/app.js` проходят.
4. UI-проверка карты/`/add`/`/delete` (browse или ручная), если затронут фронт.
5. Секреты не в коде/доках/диффе; затронутые docs обновлены.
6. Коммит: `тип: что сделано` (на русском).

## Известные грабли
- Тесты — unit/API с моками, без реальной БД и браузерных тестов.
- Устаревшие docs и дублирование `docs/img/` ↔ `frontend/assets/images/`.
- `factory_img.yaml` (в `docs/` и `frontend/assets/`) — некорректный/не используется.
- Нет валидации загрузок и CORS `*`.
- Коллизии ID legacy/DB (см. выше).

## Ссылки
- `README.md`, `docs/`
- `infra/docs/PROJECT_CONTEXT.md` — общий контекст
- `infra/docs/specs/` — спецификации
- `scripts/deploy-omsk.sh` — деплой на сервере
- `.github/workflows/deploy-doblestnaroda.yml` — CI/CD деплой

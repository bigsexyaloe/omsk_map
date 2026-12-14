#!/bin/bash
# =============================================================================
# deploy-omsk.sh — Деплой сайта doblestnaroda.ru из репозитория omsk_map
# Запуск: bash scripts/deploy-omsk.sh
#   ИЛИ из CI/CD: bash scripts/deploy-omsk.sh <commit_sha>
# =============================================================================

set -euo pipefail

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
info()  { echo -e "${GREEN}[INFO]${NC}  $1"; }
warn()  { echo -e "${YELLOW}[WARN]${NC}  $1"; }
err()   { echo -e "${RED}[ERROR]${NC} $1"; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="${SCRIPT_DIR}/.."
OMS_REPO="https://github.com/bigsexyaloe/omsk_map.git"
OMS_CLONE="/tmp/omsk_map_deploy"
SERVER_WEBROOT="/var/www/doblestnaroda.ru"
SERVER_BACKEND="/opt/doblestnaroda"
COMMIT="${1:-latest}"

# ============================================================
# 1. Клонировать свежую версию репозитория
# ============================================================
info "Клонирование omsk_map (${COMMIT})..."
rm -rf "$OMS_CLONE"
git clone --quiet "$OMS_REPO" "$OMS_CLONE"
cd "$OMS_CLONE"

if [ "$COMMIT" != "latest" ]; then
    git checkout "$COMMIT" 2>/dev/null || warn "Не удалось переключиться на ${COMMIT}, используется HEAD"
fi

COMMIT_SHA=$(git rev-parse --short HEAD)
COMMIT_MSG=$(git log -1 --format=%s)
info "Деплой коммита: ${COMMIT_SHA} — ${COMMIT_MSG}"

# ============================================================
# 2. Деплой фронтенда (статический)
# ============================================================
if [ -d "${OMS_CLONE}/frontend" ]; then
    info "Деплой фронтенда → ${SERVER_WEBROOT} ..."
    tar czf /tmp/frontend-deploy.tar.gz -C "${OMS_CLONE}/frontend" .
    cp /tmp/frontend-deploy.tar.gz "${SERVER_WEBROOT}/../frontend-backup-${COMMIT_SHA}.tar.gz" 2>/dev/null || true
    cd "$SERVER_WEBROOT" && tar xzf /tmp/frontend-deploy.tar.gz
    chown -R www-data:www-data "$SERVER_WEBROOT"
    info "Фронтенд обновлён."
else
    warn "Каталог frontend/ не найден — пропускаю."
fi

# ============================================================
# 3. Деплой бэкенда (Docker)
# ============================================================
if [ -f "${OMS_CLONE}/Dockerfile.backend" ] || [ -f "${OMS_CLONE}/backend/main.py" ]; then
    info "Деплой бэкенда → ${SERVER_BACKEND}/ ..."
    mkdir -p "${SERVER_BACKEND}/backend/data"

    cp "${OMS_CLONE}/Dockerfile.backend" "${SERVER_BACKEND}/Dockerfile" 2>/dev/null || true
    cp "${OMS_CLONE}/backend/main.py" "${SERVER_BACKEND}/backend/" 2>/dev/null || true
    cp "${OMS_CLONE}/backend/requirements.txt" "${SERVER_BACKEND}/backend/" 2>/dev/null || true
    cp "${OMS_CLONE}/backend/data/places.json" "${SERVER_BACKEND}/backend/data/" 2>/dev/null || true

    cd "$SERVER_BACKEND"
    info "Сборка Docker-образа..."
    docker build --no-cache -t omsk-backend . 2>&1 | tail -3

    info "Перезапуск контейнера..."
    ENV_FILE="${SERVER_BACKEND}/backend/.env"
    if [ ! -f "$ENV_FILE" ]; then
        err "Нет ${ENV_FILE}: создайте его из backend/.env.example и заполните PG_PASSWORD/ADD_PASSWORD"
        exit 1
    fi
    docker stop omsk-backend 2>/dev/null || true
    docker rm omsk-backend 2>/dev/null || true
    # --network host: backend ходит в PostgreSQL на 127.0.0.1:5432.
    docker run -d \
        --name omsk-backend \
        --restart unless-stopped \
        --network host \
        -v "${SERVER_BACKEND}/backend/data:/app/data" \
        --env-file "$ENV_FILE" \
        omsk-backend

    info "Бэкенд обновлён."
else
    warn "Бэкенд-файлы не найдены — пропускаю."
fi

# ============================================================
# 4. Health check
# ============================================================
info "Health check..."
sleep 2
if curl -s http://127.0.0.1:8000/health | grep -q "ok"; then
    info "API OK"
else
    warn "API не отвечает — проверьте контейнер: docker logs omsk-backend"
fi

if curl -s -o /dev/null -w "%{http_code}" -H "Host: doblestnaroda.ru" http://127.0.0.1/ | grep -q "200"; then
    info "Сайт OK (HTTP 200)"
else
    warn "Сайт не отвечает — проверьте Nginx: nginx -t"
fi

echo ""
info "=== Деплой завершён: ${COMMIT_SHA} ==="
echo "  https://doblestnaroda.ru (после настройки DNS)"
echo "  http://89.108.76.149 (по IP)"
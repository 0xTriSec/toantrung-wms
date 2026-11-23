#!/usr/bin/env bash
# Rollback ve image on dinh truoc do khi ban moi loi - khong xoa volume/db.
# 02-deploy.sh da tu dong tag prev-stable truoc khi build, nen mac dinh rollback ve do.
# Dung: ./03-rollback.sh [backend-image] [frontend-image]
set -euo pipefail
APP_DIR="/opt/wms"
cd "$APP_DIR"
BACKEND_PREV="${1:-toantrung-wms-backend:prev-stable}"
FRONTEND_PREV="${2:-toantrung-wms-frontend:prev-stable}"
echo "Rollback backend -> $BACKEND_PREV, frontend -> $FRONTEND_PREV (giu nguyen DB/volume)..."
docker tag "$BACKEND_PREV" toantrung-wms-backend:latest || { echo "Khong tim thay image $BACKEND_PREV"; docker images | grep -Ei "wms|backend|frontend" || true; exit 1; }
if docker image inspect "$FRONTEND_PREV" >/dev/null 2>&1; then
  docker tag "$FRONTEND_PREV" toantrung-wms-frontend:latest
else
  echo "WARN: khong thay $FRONTEND_PREV - giu frontend hien tai."
fi
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d backend frontend
sleep 10
echo "Kiem tra schema sau rollback (khong migrate, khong seed):"
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend npx prisma migrate status || true
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml ps
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml logs backend --tail 30

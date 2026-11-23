#!/usr/bin/env bash
# Deploy WMS tren VPS - chay bang user wmsdeploy tai /opt/wms, KHONG xoa volume/db.
# Cam: docker compose down -v / xoa volume / cai lai OS. Thieu .env la dung, khong dung secret mac dinh.
set -euo pipefail

APP_DIR="/opt/wms"
cd "$APP_DIR"

if [ ! -f ".env" ]; then
  echo "THIEU .env (copy tu deploy/.env.prod.example, quyen 600). Dung lai." >&2
  exit 1
fi
chmod 600 .env || true

echo "[1/5] Kiem tra secret production..."
for key in POSTGRES_PASSWORD JWT_SECRET SEED_ADMIN_PASSWORD; do
  val="$(grep -E "^${key}=" .env | cut -d= -f2- || true)"
  if [ -z "$val" ] || echo "$val" | grep -qiE "replace-with|THAY-BANG|changeme|password123|^password$"; then
    echo "BLOCKED: $key con gia tri mau/yeu. Dung trien khai." >&2
    exit 1
  fi
done
if grep -q "^SEED_DEV_ACCOUNTS=true" .env; then echo "BLOCKED: SEED_DEV_ACCOUNTS phai=false o production." >&2; exit 1; fi
if grep -q "^COOKIE_SECURE=false" .env; then echo "BLOCKED: COOKIE_SECURE phai=true o production." >&2; exit 1; fi
if grep -q "^NODE_ENV=production" .env; then echo "NODE_ENV=production OK"; else echo "BLOCKED: NODE_ENV phai=production." >&2; exit 1; fi

echo "[2/5] Giu image on dinh hien tai de rollback (khong xoa volume)..."
docker tag toantrung-wms-backend:latest toantrung-wms-backend:prev-stable 2>/dev/null || echo "(chua co image backend cu - bo qua tag prev-stable)"
docker tag toantrung-wms-frontend:latest toantrung-wms-frontend:prev-stable 2>/dev/null || echo "(chua co image frontend cu - bo qua tag prev-stable)"

echo "[2b/5] Build + up (khong xoa volume)..."
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml build
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d

echo "[3/5] Cho DB + chay migration an toan (migrate deploy)..."
sleep 8
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend npx prisma migrate status || true
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend npx prisma migrate deploy

echo "[4/5] Seed roles/quyen + admin dau tien (idempotent, khong tao acc thu)..."
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend npm run prisma:seed || {
  echo "Seed loi - kiem tra SEED_ADMIN_* trong .env roi chay lai, khong xoa DB." >&2
  exit 1
}

echo "[5/5] Kiem tra containers + endpoint..."
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:8080/ -o /dev/null && echo "Frontend OK (8080 loopback)."
echo "Kiem tra login API theo bao cao (backend chua co /auth/health):"
echo "curl -X POST http://127.0.0.1:8080/api/v1/auth/login -H 'Content-Type: application/json' -d '{\"username\":\"...\",\"password\":\"...\"}'"
free -h; df -h / | tail -1

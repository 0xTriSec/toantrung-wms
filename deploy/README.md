# Triển khai WMS lên VPS Ubuntu 22.04 (103.252.136.163)

Gói này KHÔNG thay đổi nghiệp vụ/API/source. Chỉ thêm file triển khai trong `deploy/`.

## 1. Chuẩn bị trên VPS (root, 1 lần)
```bash
scp deploy/scripts/01-server-prep.sh root@103.252.136.163:/root/
ssh root@103.252.136.163
bash /root/01-server-prep.sh
# Thêm SSH key cho wmsdeploy, tắt login root bằng mật khẩu sau khi key OK
```
Script làm: update + unattended-upgrades, Docker + compose plugin, nginx host,
timezone Asia/Ho_Chi_Minh, swap 2G (RAM 2GB), user `wmsdeploy` (sudo+docker),
UFW chỉ mở 22/80/443.

## 2. Đưa code lên VPS (user wmsdeploy)
```bash
# Trên VPS
sudo mkdir -p /opt/wms && sudo chown wmsdeploy:wmsdeploy /opt/wms
# Từ máy local (có repo):
scp -r docker-compose.yml backend frontend ai deploy wmsdeploy@103.252.136.163:/opt/wms/
# Ghi chú: không có nginx.conf ở gốc repo; nginx của frontend nằm ở frontend/nginx.conf
# (đã gói trong image), nginx host dùng deploy/nginx-wms.conf.
# Hoặc git clone đúng nhánh đã duyệt rồi copy deploy/ vào.
cp /opt/wms/deploy/.env.prod.example /opt/wms/.env
chmod 600 /opt/wms/.env
nano /opt/wms/.env   # điền POSTGRES_PASSWORD / JWT_SECRET / SEED_ADMIN_PASSWORD thật
```

Bắt buộc trước khi up:
- `NODE_ENV=production`, `SEED_DEV_ACCOUNTS=false`, `COOKIE_SECURE=true`
- `FRONTEND_URL` = origin public thật (tạm: `http://103.252.136.163`, có domain: `https://wms.<domain>`)
- `TRUST_PROXY_HOPS=2` (host nginx -> frontend nginx)
- Secret không dùng giá trị mẫu, `POSTGRES_PASSWORD >= 16 ký tự`, `JWT_SECRET >= 32 byte`

## 3. Cài host nginx reverse proxy
```bash
sudo cp /opt/wms/deploy/nginx-wms.conf /etc/nginx/sites-available/wms
sudo ln -s /etc/nginx/sites-available/wms /etc/nginx/sites-enabled/wms
sudo nginx -t && sudo systemctl reload nginx
```

## 4. Deploy / update
```bash
cd /opt/wms
bash deploy/scripts/02-deploy.sh
```
Script: chặn secret mẫu → build → up (giữ volume) → `prisma migrate deploy` →
`prisma seed` (roles/quyền + admin đầu tiên, không tạo acc thử) → kiểm tra ps + loopback.

> **Lưu ý `COOKIE_SECURE`**: script CHẶN `COOKIE_SECURE=false` vì production
> cần HTTPS. VPS hiện chạy `http://103.252.136.163` (chưa có domain/TLS) nên
> đã chốt giữ `false` — session refresh có thể mất trên HTTP. Khi đã cấu hình
> HTTPS + domain, bật `COOKIE_SECURE=true` và `FRONTEND_URL=https://wms.<domain>`.

> **Lưu ý seed**: `npm run prisma:seed` chạy `ts-node prisma/seed.ts`, nên image
> runtime BẮT BUỘC phải có `tsconfig.json` (đã thêm `COPY` trong
> `backend/Dockerfile`). Thiếu nó → `Unknown file extension ".ts"` và deploy
> dừng ở bước seed.

Rollback (không xóa DB):
```bash
bash deploy/scripts/03-rollback.sh            # xem image cũ
bash deploy/scripts/03-rollback.sh <img:tag>  # quay về bản ổn định
```

## 5. Backup / restore
```bash
# Cron hằng ngày 2h sáng
0 2 * * * /opt/wms/deploy/scripts/backup.sh >>/var/log/wms_backup.log 2>&1
# Restore chỉ lên staging/DB khác, không đè production:
gunzip -c /var/backups/wms/wms_<stamp>.sql.gz | psql "<DATABASE_URL staging>"
```

## 6. Kiểm tra sau deploy (xem báo cáo triển khai)
- `docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml ps`
- `curl http://127.0.0.1:8080/` (frontend qua loopback)
- Login API + RBAC 5 vai, FE→BE→DB, UFW, RAM/disk, restart không mất dữ liệu.
- Chưa có domain/HTTPS: ghi rõ giới hạn Secure cookie (đăng nhập qua http://IP có thể mất phiên refresh).

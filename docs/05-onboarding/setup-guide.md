# Hướng dẫn chạy dự án (Docker và dev)

Ngày: 2026-11-07 (đã merge `origin/develop` PR #38 `ceaf548` vào `feature/auth-integration`). Chưa push.

## 1. Yêu cầu

- Docker Desktop đang chạy (`docker compose ps` không báo lỗi pipe).
- Node 20, npm 10 (dùng cho chạy dev local ngoài Docker).
- File `.env` ở thư mục gốc (đã gitignore, không commit). Mẫu xem `.env.example`.
- Chạy web dev (`npm run dev`) trong khi container `frontend` còn chiếm cổng 5173:
  Vite tự nhảy sang `http://localhost:5174`. Lúc này `FRONTEND_URL` trong `.env`
  phải chứa cả hai origin, nếu không `POST /api/v1/auth/refresh` bị 403
  `FORBIDDEN` (do `assertCsrfOrigin`) và F5 sẽ văng về `/login` vì thiếu
  cookie `ttwms_refresh`.
  ```env
  FRONTEND_URL=http://localhost:5173,http://localhost:5174
  ```
  Sửa xong phải `docker compose up -d backend` để backend nạp lại env.

## 2. Đường chạy Docker (khuyến nghị để kiểm chứng)

```powershell
docker compose up --build -d
docker compose ps
docker compose logs backend --tail 60
docker compose exec -T backend npx prisma migrate deploy
# Seed trong Docker: image production đã prune devDeps nên không có ts-node.
# Seed từ máy host (xem mục 3), hoặc seed trực tiếp bằng biến môi trường đúng.
```

Kiểm tra thành công:

- `docker compose ps`: cả 3 service `db`, `backend`, `frontend` đều `Up`.
- `docker compose logs backend`: có `Nest application successfully started`, không có `P1000/P1001`,
  không có `Cannot find module '/app/dist/main'`, không có `Invalid environment configuration`.
- `npx prisma migrate status` trong container báo `Database schema is up to date!`.

## 3. Nơi lấy mật khẩu dev

- `.env` cục bộ (không commit): `POSTGRES_PASSWORD`, `DATABASE_URL`, `DATABASE_URL_DOCKER`,
  `JWT_SECRET`, `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD`.
- Tài khoản dev do `backend/prisma/seed.ts` tạo (mật khẩu dev `Password123`, chỉ dev/test):
  `ketoankho01`, `ketoantonghop01`, `giamdoc01`, `kinhdoanh01`, `ncc-abc01`, `ncc-xyz01`.
- Tài khoản admin seed mới: username từ `SEED_ADMIN_USERNAME`, mật khẩu từ
  `SEED_ADMIN_PASSWORD` trong `.env`, có `mustChangePassword = true`.
- Quy tắc: không in mật khẩu ra terminal, không commit `.env`. Khi chạy script kiểm chứng,
  truyền mật khẩu qua biến môi trường tạm:

```powershell
$env:BASE_URL="http://localhost:3000/api/v1"
$env:TT_WH_USER="ketoankho01"; $env:TT_WH_PASS="..."
$env:TT_SALES_USER="kinhdoanh01"; $env:TT_SALES_PASS="..."
$env:TT_ADMIN_USER="ketoantonghop_admin"; $env:TT_ADMIN_PASS="..."
node qa/api-tests/auth-integration.mjs
```

- Seed DB dev (chạy từ máy host, vì container backend thiếu `ts-node`):

```powershell
cd backend
$env:DATABASE_URL='postgresql://user:<mat-khau>localhost:5432/toantrung_wms'
$env:SEED_DEV_ACCOUNTS='true'; $env:NODE_ENV='development'
$env:SEED_ADMIN_USERNAME='ketoantonghop_admin'; $env:SEED_ADMIN_PASSWORD='...'
npx prisma db seed
```

Lưu ý: `backend/.env` cũ có thể đè `DATABASE_URL` bằng mật khẩu sai (`password`).
Nếu seed báo `Authentication failed`, ưu tiên đặt `$env:DATABASE_URL` như trên.

## 4. Đường chạy dev (không Docker)

```powershell
# Terminal 1: DB (vẫn cần Docker cho Postgres)
docker compose up -d db

# Terminal 2: backend
cd backend
npx prisma generate
npx prisma migrate dev
npm run prisma:seed
npm run start:dev   # http://localhost:3000/api/v1

# Terminal 3: frontend
cd frontend
npm install
npm run dev         # http://localhost:5173 (nếu 5173 bị container frontend chiếm, Vite tự nhảy sang http://localhost:5174 — xem mục 1, phải thêm origin vào FRONTEND_URL rồi restart backend)
```

## 4b. Bật Trợ lý AI khi chạy dev (nhánh `feature/ai-assistant`)

Mặc định AI **tắt** (`AI_ENABLED=false`, `AI_PROVIDER=mock`, `ai_settings.enabled=false`). Muốn thử chat/báo cáo AI:

```env
AI_ENABLED=true
AI_PROVIDER=mock        # thử logic không tốn tiền; đổi sang gemini khi có khóa thật
GEMINI_API_KEY=replace-with-your-gemini-api-key
GEMINI_MODEL=gemini-3.6-flash
```

1. Backend đọc tri thức từ `ai/knowledge` cạnh repo (không cần mount như Docker). Docker thì `docker-compose.yml` đã mount `./ai:/app/ai:ro`.
2. Migration AI chỉ thêm 3 bảng (`ai_settings`, `ai_usage_logs`, `ai_setting_audits`), chạy cùng `prisma migrate deploy`/`dev`.
3. Đăng nhập bằng tài khoản có `ai:use` (ví dụ `ketoankho01`, `ketoantonghop01` từ seed). Giám đốc (`giamdoc01`) chưa có `ai:use` nên không mở được AI.
4. Vào Thiết lập → Trợ lý AI (`/ai-settings`, cần `user:manage`, ví dụ `ketoantonghop01`), gạt công tắc sang Bật, bấm “Nạp lại tri thức” sau khi sửa file trong `ai/knowledge`.
5. Kiểm tra khóa thật (không chạy trong CI): `$env:GEMINI_API_KEY="khoa-that"; node qa/ai/gemini-smoke.mjs`.

## 5. Lỗi thường gặp

| Hiện tượng | Nguyên nhân đúng | Cách sửa |
|---|---|---|
| `P1000: Authentication failed for user "user"` | Volume `pgdata` cũ lưu mật khẩu DB khác với `.env` hiện tại | `docker compose down -v` rồi `up -d` lại (mất dữ liệu dev, seed lại) |
| `P1001: Can't reach database server at db:5432` | Backend khởi động trước khi Postgres sẵn sàng | Chờ DB `ready to accept connections` rồi `docker compose up -d backend` lại |
| `Cannot find module '/app/dist/main'` | `backend/tsconfig.build.tsbuildinfo` lọt vào Docker build context, `nest build` incremental bỏ emit `.js` | Đã sửa: thêm `*.tsbuildinfo` vào `backend/.dockerignore`; build lại image |
| `Invalid environment configuration: SEED_DEV_ACCOUNTS must be false...` | Image backend chạy `NODE_ENV=production` nhưng `.env` để `SEED_DEV_ACCOUNTS=true`, `COOKIE_SECURE=false` | Thêm `NODE_ENV=development` vào `.env` cục bộ (chỉ dev, không áp dụng production) |
| Seed báo `Authentication failed at localhost` | `prisma db seed` đọc `backend/.env` cũ (mật khẩu `password`) thay vì `.env` gốc | Đặt `$env:DATABASE_URL` đúng trước khi seed (xem mục 3) |
| Seed trong container báo `spawn ts-node ENOENT` | Image runtime đã `npm prune --omit=dev`, mất `ts-node` | Seed từ máy host, không seed trong container |
| `POST /api/v1/inbound-vouchers` trả 404 | `InboundVoucherModule` chưa đăng ký trong `AppModule` (module TV3 độc lập) | Đúng thực tế hiện tại; script qa ghi nhận 404, không giả lập 2xx/403. Khi đấu nối adapter thật thì chạy lại script |
| `MustChangePassword` gọi nghiệp vụ 403 | Đúng guard: tài khoản seed mới phải đổi mật khẩu trước | Gọi `POST /api/v1/auth/change-password` rồi đăng nhập lại |
| Đăng nhập thành công nhưng F5 văng về `/login`, Console báo `POST /api/v1/auth/refresh 403` | Chạy web dev ở `http://localhost:5174` (do container `frontend` chiếm 5173) nhưng `FRONTEND_URL` chỉ có `http://localhost:5173` nên `assertCsrfOrigin` chặn; cookie `ttwms_refresh` (Path `/api/v1/auth`) không được chấp nhận | Thêm `,http://localhost:5174` vào `FRONTEND_URL` trong `.env` rồi `docker compose up -d backend`; đăng nhập lại 1 lần để set lại cookie, kiểm tra DevTools > Application > Cookies có `ttwms_refresh`, F5 thấy `refresh` trả 200 |
| `npm run test:e2e -- auth.e2e-spec` FAIL 11/11 `Authentication failed against database server at localhost` | Chạy e2e từ thư mục `backend` nên Nest đọc `backend/.env` cũ (`DATABASE_URL=...:password@...`) thay vì `.env` gốc | Chạy với env đè đúng mật khẩu: `$env:DATABASE_URL='postgresql://user:<mat-khau-that>@localhost:5432/toantrung_wms'` rồi `npm run test:e2e -- auth.e2e-spec` (đã kiểm 2026-11-07: 11/11 PASS) |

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
- **Chỉ chạy được một đường tại một thời điểm** (2026-11-28): container `backend`
  chiếm `0.0.0.0:3000`, container `frontend` chiếm `0.0.0.0:5173`. Muốn chạy
  dev từ source thì phải `docker compose stop backend frontend` trước, nếu không
  Nest báo `EADDRINUSE :::3000`. Xem mục 4.
- **DB dev chuẩn là `toantrung_wms_qa_test`**, không phải `toantrung_wms`
  (chỉ có danh mục, 0 phiếu) và không phải `toantrung_wms_e2e_test`
  (có `opening_stock` gây 503 Nhật ký). Xem mục 4.1.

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

> **Lưu ý quan trọng (2026-11-28):** chỉ chạy được **một** đường tại một thời điểm.
> Container `backend` chiếm `0.0.0.0:3000` và container `frontend` chiếm
> `0.0.0.0:5173`. Nếu container đang `Up`, `npm run start:dev` / `npm run dev`
> sẽ báo `EADDRINUSE` hoặc Vite nhảy sang cổng khác. Muốn chạy dev từ source
> thì **phải dừng container trước**:
>
> ```powershell
> docker compose stop backend frontend   # giữ nguyên db
> ```
>
> Ngược lại, muốn dùng bản build trong container thì dừng tiến trình dev local.

### 4.1 Chọn DB dev đúng (bẻ cái bẫy hay gặp nhất)

Máy dev có nhiều database trong cùng một Postgres container. **Mỗi DB có
một vai trò riêng** — dùng nhầm sẽ làm màn hình trống, hoặc lỗi 503 toàn hệ thống:

| Database | Dữ liệu | Dùng cho dev? |
|---|---|---|
| `toantrung_wms` | Chỉ danh mục + 7 tài khoản, **0 phiếu** | ❌ Trang nghiệp vụ rỗng |
| `toantrung_wms_e2e_test` | DB mà **backend Docker** dùng (`DATABASE_URL_DOCKER`). Có dữ liệu thật của KCTY (228 bút toán, 32 phiếu xuất `PX...`, 55 phiếu nhập) | ⚠️ **Có dữ liệu thật** — dùng cho Docker; KHÔNG dùng làm DB test |
| `toantrung_wms_qa_test` | 751 phiếu xuất, 522 phiếu nhập, 946 bút toán, `opening_stock = 0` | ✅ **DB dev chuẩn** (khi chạy Nest từ source) |
| `toantrung_wms_test` | DB **riêng cho test E2E** — CI và test tích hợp dùng | ✅ Dùng cho `*_TEST_DATABASE_URL` |

**Vì sao `toantrung_wms_e2e_test` từng hỏng (2026-11-29)?** Test E2E
(`stocktake.e2e-spec.ts`, `outbound-voucher.e2e-spec.ts`) tạo dữ liệu ảo
(kho `"Fictional ..."`, vật tư `"Fictional ..."`, `opening_stock = 10.100`) mà
**không dọn lại**, và guard cũ chỉ kiểm tra tên DB kết thúc bằng `_test` —
`toantrung_wms_e2e_test` cũng kết thúc bằng `_test` nên lọt qua.

`inventories.opening_stock` không có ngày hiệu lực trong contract DB, nên adapter
sổ cái **cố ý** trả 503 thay vì bịa ngày hoặc đếm hai lần (xem
`docs/02-design/backend/inventory-core-design.md`). Frontend rơi về dữ liệu mẫu →
người dùng tưởng hệ thống mất dữ liệu.

Đã xử lý xong: dọn sạch rác, thêm guard chặn test ghi vào DB vận hành, thêm
`afterAll` dọn dữ liệu. Chi tiết ở mục **4.7**.

`backend/.env` (file local, gitignore) phải trỏ đúng:

```env
DATABASE_URL=postgresql://user:<mat-khau-that>@localhost:5432/toantrung_wms_qa_test
```

### 4.2 `backend/.env` phải có đủ biến sau

`ConfigModule.forRoot` đọc `.env` trong **cwd** (tức `backend/`), nên
`backend/.env` **đè** các biến lấy từ `.env` ở thư mục gốc. Nếu thiếu
`INVENTORY_QUERY_POLICY`, API Nhật ký trả 503 `INVENTORY_SOURCE_UNAVAILABLE`.
Tối thiểu cần: `DATABASE_URL`, `FRONTEND_URL`, `JWT_SECRET`, `JWT_ISSUER`,
`JWT_AUDIENCE`, `ACCESS_TOKEN_TTL_SECONDS`, `SESSION_TTL_HOURS`,
`PASSWORD_MIN_LENGTH`, `LOGIN_MAX_ATTEMPTS`, `LOGIN_WINDOW_MINUTES`,
`LOGIN_USER_WINDOW_MINUTES`, `FORGOT_PASSWORD_MAX_PER_HOUR`,
`STEP_UP_MAX_ATTEMPTS`, `COOKIE_SECURE`, `TRUST_PROXY_HOPS`, `NODE_ENV`,
`INVENTORY_QUERY_POLICY`.

### 4.3 Lệnh chạy

```powershell
# Terminal 1: DB (vẫn cần Docker cho Postgres)
docker compose up -d db

# Terminal 2: backend
cd backend
npx prisma generate
npx prisma migrate deploy        # áp các migration còn thiếu cho DB dev
npm run start:dev               # http://localhost:3000/api/v1

# Terminal 3: frontend
cd frontend
npm install
npm run dev                     # http://localhost:5173
```

### 4.4 Lỗi `Cannot find module 'backend/dist/main'`

`nest start --watch` chạy với `deleteOutDir: true` (mặc định của Nest) nên
**xoá `dist`** rồi `tsc` incremental cho rằng không cần emit lại → `dist/main`
biến mất. Đã sửa bằng cách đặt `deleteOutDir: false` trong `backend/nest-cli.json`.

Nếu vẫn lỗi (do `*.tsbuildinfo` cũ lọt vào build context), dọn rồi build lại:

```powershell
cd backend
Remove-Item tsconfig.build.tsbuildinfo, tsconfig.tsbuildinfo, tsconfig.typecheck.tsbuildinfo -Force
Remove-Item dist -Recurse -Force
npx nest build
npm run start:dev
```

### 4.5 Quyền của Giám đốc trong DB dev

`prisma seed` **reset toàn bộ ma trận quyền** (xoá rồi tạo lại
`role_permissions`), nên chạy seed trên DB dev là an toàn. Nếu không chạy
được seed (ví dụ `ts-node` ESM lỗi trên VPS), dùng SQL idempotent:

```sql
INSERT INTO "permissions" ("id","code","resource","action","description") VALUES
  ('perm_outbound_reject','outbound:reject','outbound','reject','Tu choi phieu xuat kem ly do (Giam doc)'),
  ('perm_outbound_confirm','outbound:confirm','outbound','confirm','Xac nhan xuat kho theo phieu da duyet (KTT, KHO, Giam doc)')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("roleId","permissionId")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE r."code"='DIRECTOR' AND p."code" IN ('outbound:reject','outbound:confirm')
  AND NOT EXISTS (SELECT 1 FROM "role_permissions" rp
                  WHERE rp."roleId"=r."id" AND rp."permissionId"=p."id");
```

Sau khi cấp quyền, tài khoản dev phải **đăng nhập lại** để token mới chứa
đủ quyền (token cũ vẫn mang permission cũ).

### 4.5b Cấp 3 quyền chỉ-đọc cho KINH DOANH (BA 2026-11-30)

`prisma migrate deploy` đã có migration idempotent
`backend/prisma/migrations/20261130010000_sales_read_permissions/migration.sql`
và `prisma/seed.ts` (`MATRIX['SALES']`) đã cập nhật. Nếu DB dev không chạy
được migration/seed, dùng SQL idempotent sau (chỉ INSERT vào `role_permissions`,
không đụng role/quyền khác, không đổi schema):

```sql
INSERT INTO "role_permissions" ("roleId","permissionId")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE r."code"='SALES'
  AND p."code" IN ('catalog:view','journal:view','stock:view')
  AND NOT EXISTS (SELECT 1 FROM "role_permissions" rp
                  WHERE rp."roleId"=r."id" AND rp."permissionId"=p."id");
```

Kết quả sau khi apply: SALES có `outbound:view` + 3 quyền mới = **4 quyền chỉ đọc**.
Không cấp `catalog:manage`, `inbound:manage`, `journal:update`, `journal:cancel`,
`history:view`, `stocktake:*`, `recovery:manage`, `costing:adjust`, `report:export`,
`user:manage`, `ai:use`. Đăng nhập lại bằng `kinhdoanh01` để token mới có quyền.

### 4.6 Đặt lại mật khẩu tài khoản dev

`prisma seed` tạo lại tài khoản dev với mật khẩu mặc định (xem
`backend/prisma/seed.ts` — **không ghi mật khẩu trong tài liệu**). Nếu đã
đổi mật khẩu trong lúc thử và cần đưa về mặc định, chạy lại seed:

```powershell
cd backend
npm run prisma:seed
```

Seed **idempotent** theo mã, nên chạy lại không tạo trùng danh mục và không
xoá dữ liệu nghiệp vụ đã có. Token đang hiệu lực phải **đăng nhập lại** để
nhận quyền mới.

### 4.7 Dọn dữ liệu test ảo trong DB (sự cố 2026-11-29)

**Triệu chứng:** mọi người dùng thấy ở `/inventory/journal`:

> Nguồn sổ cái chưa sẵn sàng (INVENTORY_OPENING_UNDATED). Đang hiển thị dữ liệu mẫu.

**Chẩn đoán (chạy trong container Postgres):**

```powershell
docker exec toantrung-wms-db-1 psql -U user -d toantrung_wms_e2e_test -c "
SELECT count(*) AS opening_undated FROM inventories WHERE COALESCE(opening_stock,0) <> 0;
SELECT count(*) AS fictional_warehouses FROM warehouses WHERE warehouse_name ILIKE '%fictional%';"
```

Nếu `opening_undated > 0` → DB đang bị nhiễm dữ liệu test ảo.

**Nguyên nhân gốc:** `backend/test/stocktake.e2e-spec.ts` và
`backend/test/outbound-voucher.e2e-spec.ts` tạo kho/vật tư `"Fictional ..."` với
`opening_stock = 10.100` mà **không dọn lại**. Guard cũ chỉ kiểm tra tên DB kết
thúc bằng `_test` — `toantrung_wms_e2e_test` cũng kết thúc bằng `_test` nên lọt.

**Cách dọn (an toàn, có backup + dry-run):**

```powershell
# 1. Backup trước
docker exec toantrung-wms-db-1 pg_dump -U user -d toantrung_wms_e2e_test `
  -Fc -f /tmp/toantrung_wms_e2e_test-before-cleanup.dump
docker cp toantrung-wms-db-1:/tmp/toantrung_wms_e2e_test-before-cleanup.dump $env:TEMP\

# 2. Dry-run (mặc định ROLLBACK, không thay đổi gì)
docker cp qa/maintenance/cleanup-tv4s-test-data.sql toantrung-wms-db-1:/tmp/cleanup.sql
docker exec toantrung-wms-db-1 psql -U user -d toantrung_wms_e2e_test -f /tmp/cleanup.sql

# 3. Thực thi thật (-v apply_cleanup=true để COMMIT)
docker exec toantrung-wms-db-1 psql -U user -d toantrung_wms_e2e_test `
  -v apply_cleanup=true -f /tmp/cleanup.sql
```

Script tự kiểm tra an toàn trước khi xoá: các kho thật (`KCTY`, `KHAC`, `KHOBH`,
`KHOTP`, `THUHOI`) và bút toán thật (`INBOUND_VOUCHER`, `OUTBOUND_VOUCHER`) phải
**không đổi**; nếu lệch thì tự `ROLLBACK`.

> **Không bao giờ** "chữa" lỗi này bằng cách tạo bút toán `OPENING` giả — sổ
> cái là bất biến, bút toán giả sẽ nằm vĩnh viễn trong báo cáo tồn, Dashboard
> và câu trả lời của Trợ lý AI.

**Đã chống tái diễn (2026-11-29):**

- `backend/src/common/test-database-guard.ts` — `assertSafeTestDatabaseUrl()` chặn
  test chạy trên DB vận hành (`toantrung_wms`, `toantrung_wms_qa_test`,
  `toantrung_wms_e2e_test`) dù tên có kết thúc `_test` hay không;
  `cleanupTestFixtures()` dọn dữ liệu test theo đúng thứ tự khóa ngoại.
- `backend/src/common/test-database-guard.spec.ts` — 9 test đơn vị bảo vệ guard.
- `stocktake.e2e-spec.ts` / `outbound-voucher.e2e-spec.ts` — dùng guard + `afterAll` dọn.
- DB riêng cho test: `toantrung_wms_test` — trỏ `*_TEST_DATABASE_URL` vào đó.

Đề xuất cải thiện thông điệp lỗi (chờ chủ module duyệt):
[`docs/02-design/backend/inventory-journal-opening-guard-proposal.md`](../02-design/backend/inventory-journal-opening-guard-proposal.md)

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
| `EADDRINUSE :::3000` khi `npm run start:dev` | Container `backend` vẫn đang `Up` và đã chiếm `0.0.0.0:3000` | `docker compose stop backend frontend` rồi chạy lại dev local (xem mục 4) |
| `Cannot find module 'backend/dist/main'` khi `npm run start:dev` | `deleteOutDir: true` của Nest xoá `dist`, còn `tsc` incremental không emit lại | Đã sửa: `deleteOutDir: false` trong `backend/nest-cli.json`; nếu còn lỗi thì xoá `*.tsbuildinfo` + `dist` rồi `npx nest build` (xem mục 4.4) |
| `/outbound`, `/inventory`, `/inventory/journal` hiện **0 dòng** | `DATABASE_URL` trỏ vào `toantrung_wms` — DB này chỉ có danh mục, không có phiếu | Trỏ `backend/.env` sang `toantrung_wms_qa_test` (xem mục 4.1) |
| API Nhật ký trả **503 `INVENTORY_OPENING_UNDATED`** | DB có `inventories.opening_stock <> 0` — tức có tồn đầu chưa chuyển thành bút toán có ngày. Adapter cố ý **không** bịa ngày cho số dư khỏi tạo | Kiểm tra `SELECT count(*) FROM inventories WHERE COALESCE(opening_stock,0) <> 0;`. Nếu > 0 → xem mục **4.7** (dọn dữ liệu test ảo). Hoặc dùng DB sạch (`toantrung_wms_qa_test`) — mục 4.1 |
| API Nhật ký trả **503 `INVENTORY_SOURCE_UNAVAILABLE`** | Thiếu biến `INVENTORY_QUERY_POLICY` trong `backend/.env` | Copy biến này từ `.env` gốc sang `backend/.env` (xem mục 4.2) rồi restart backend |
| Đăng nhập được nhưng Giám đốc **không thấy** nút Duyệt/Từ chối/Xác nhận | DB dev thiếu quyền `outbound:reject` / `outbound:confirm` cho role `DIRECTOR` (đặc biệt sau khi `prisma seed` bị bỏ qua) | Chạy SQL idempotent ở mục 4.5, rồi **đăng nhập lại** để token mới có quyền |
| `401 INVALID_CREDENTIALS` với tài khoản dev đúng mật khẩu | Mật khẩu đã bị đổi trong lúc thử, hoặc `must_change_password=true` | Reset bằng script ở mục 4.6 |

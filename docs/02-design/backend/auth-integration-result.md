# Kết quả tích hợp Auth — Bước 3 (nhánh feature/auth-integration)

Ngày: 2026-11-07. Chưa push. `.env` không commit (đã gitignore).

## 1. Nguồn chuẩn đã đối chiếu
- `docs/02-design/authorization-matrix.md` và `MATRIX` trong `backend/prisma/seed.ts` KHỚP nhau 21 quyền / 5 vai trò.
- Xác nhận seed: `SALES: ['outbound:view']` — KHÔNG có `catalog:view`, đủ điều kiện kiểm chứng mục d.

## 2. Quyết định lệch (đã duyệt)
- Bản giao diện cũ cho `GENERAL_ACCOUNTANT` thiếu 4 cờ tạo phiếu (`canCreate/canImport/canSaveDraft/canConfirm=false`).
- Bảng chuẩn + seed cho `GENERAL_ACCOUNTANT` có `inbound:manage` → toàn quyền phiếu nhập.
- Đã sửa theo bảng chuẩn: 7 cờ `general_accountant` đều `true`; mapping mới:
  `canView/canCreate/canImport/canSaveDraft/canConfirm = inbound:manage`,
  `canEdit = journal:update`, `canCancel = journal:cancel`.
- Dòng test đổi duy nhất: `inboundRegression.test.tsx` dòng expectation GA
  từ `{canCreate:false,canConfirm:false,...}` thành `{canCreate:true,canConfirm:true,...}`;
  test GA mở `/3/edit` chuyển từ luồng sửa (`Lưu thay đổi`) sang luồng tiếp nhận
  (`Lưu nháp`/`Xác nhận nhập kho`) cho đúng quyền mới. Không sửa expectation nào khác.

## 3. Tài khoản dev (mục e)
- `.env` cục bộ: `SEED_DEV_ACCOUNTS=true`, `COOKIE_SECURE=false`, `FRONTEND_URL=http://localhost:5173`.
- JWT/DB/admin password đều sinh ngẫu nhiên, không còn giá trị mẫu `replace-with*`.
- Tên tài khoản dev (lấy từ `backend/prisma/seed.ts`, mật khẩu KHÔNG in ở đây):
  `ketoankho01`, `ketoantonghop01`, `giamdoc01`, `kinhdoanh01`, `ncc-abc01`, `ncc-xyz01`,
  cộng `SEED_ADMIN_USERNAME` trong `.env`.
- Nơi lấy mật khẩu: mở `.env` cục bộ (bị gitignore) xem `SEED_ADMIN_PASSWORD`;
  tài khoản dev seed dùng mật khẩu seed trong `seed.ts` (chỉ dev/test).
  Không để mật khẩu trong lệnh PowerShell — khi chạy script qa đặt qua `$env:TT_*_PASS`.

## 4. Kịch bản kiểm chứng qa/
- Script: `qa/api-tests/auth-integration.mjs` (Node fetch, không cần cài thêm).
- Cách chạy: đặt `$env:BASE_URL`, `$env:TT_WH_USER/PASS`, `$env:TT_SALES_USER/PASS`,
  `$env:TT_ADMIN_USER/PASS` rồi `node qa/api-tests/auth-integration.mjs`.
- 7 kịch bản: sai pass→401 INVALID_CREDENTIALS; đúng→accessToken+cookie;
  me không Bearer→401; SALES GET /materials→403 FORBIDDEN;
  token sai→TOKEN_INVALID; logout rồi refresh→REFRESH_TOKEN_INVALID;
  mustChange→403 PASSWORD_CHANGE_REQUIRED.
- Chưa chạy thật: Docker daemon chưa chạy (`docker ps` lỗi pipe),
  backend `localhost:3000` không phản hồi, không có DB dev để seed/login.
  Cần chạy lại sau khi `docker compose up -d db`, `prisma migrate + seed`, `npm run start:dev`.

## 5. Kết quả lint/typecheck/test/build
- Frontend: `tsc --noEmit` PASS (sau `npm install` bổ sung 43 gói thiếu
  `recharts/read-excel-file` — lỗi có sẵn, không do diff Bước 3);
  `vitest run` 14 file / 83 test PASS; `vite build` PASS (cảnh báo chunk >500kB có sẵn).
  Không có script lint cho frontend.
- Backend: `lint:check` PASS; `jest` 15 suite / 113 test PASS; `nest build` PASS
  (lần đầu lỗi 3 lỗi Prisma client cũ, chạy `npx prisma generate` xong hết —
  backend không sửa trong Bước 3).
- E2E backend chưa chạy (cần DB `toantrung_wms_test` riêng + seed test).

## 6. Chưa làm
- Chạy thật script qa/ + toàn bộ e2e backend trên DB test (chờ Docker/DB).
- Push nhánh (theo yêu cầu chưa push).

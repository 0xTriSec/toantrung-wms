# GĐ5 — Nghiệm thu S1–S7 cổng NCC (thao tác thật, 20/11)

Môi trường: backend docker mới build (có SupplierPortal), DB theo container, FE dev 5174 proxy 3000.
Tài khoản: `ncc-abc01/KH0012`, `ncc-xyz01/KH0034`, `ketoantonghop01`, `ketoankho01` (mật khẩu seed `Password123`, không in token).

## S1 Đăng nhập NCC A
- Login `ncc-abc01` → `/supplier-orders` (resolveHomeRoute + LoginPage nhánh NCC). Sidebar chỉ rail `Đơn của NCC` + menu `Đơn hàng của tôi`; không `.warehouse-card` KCTY, không `.header-search`, không chuông.
- Ảnh: `page-2026-11-19T18-46-33-693Z.png`, `page-2026-11-19T18-46-49-104Z.png` (tab Tổng quan/Danh sách + modal chi tiết PNK233542435).
- Modal chi tiết: số CT, ngày dd/MM/yyyy, NCC RBAC Test KH0012 (KH0012), trạng thái Đã hủy, dòng A200 × 100.000, định dạng vi-VN. `localStorage` rỗng, `hasKCTY=false`.

## S2 Dữ liệu cô lập
- `GET /supplier-portal/summary` (A): `total=7, confirmed=2, cancelled=5`, recent 5 đơn KH0012.
- `GET /supplier-portal/orders?page=1&pageSize=5` (A): items KH0012; (B): items KH0034 — không lẫn.
- Quy tắc: scope từ `@CurrentUser().partnerId`, không nhận supplierId từ client; `note`/kho nội bộ/giá vốn không trả ở portal mới.

## S3 Tuyến nội bộ
- API: NCC `GET /inbound-vouchers`, `/inventory-journals`, `/stock-reports` → 403.
- KTT/KTK `GET /supplier-portal/orders(+/summary)` → 403 (list/summary kiểm tra role trước).
- Giao diện: NCC vào `/dashboard` → `/403` (RequireAnyPermissions). Không gọi API nội bộ ở cổng (test assert URL chỉ `/supplier-portal/*`).

## S4 IDOR
- A đọc đơn của B (`B_ID=ab8ef037-...` của KH0034) → 404 rỗng, không lộ tồn tại.
- Truyền `partnerId` của B trong query/body không tác dụng (service bỏ qua, chỉ dùng `partnerScope(user)`).

## S5 Phiên
- Không token `GET /supplier-portal/summary` → 401; sai mật khẩu login → 401.
- 401 ở FE hiển thị “Phiên đăng nhập đã hết hạn” + link về `/login`; 403 “Bạn chưa có quyền xem mục này (403)”; 404 “Không tìm thấy đơn hàng (404)”.
- mustChangePassword/khóa tài khoản: giữ nguyên guard `RequireAuth` + `MustChangePasswordGuard` toàn cục, không đổi.

## S6 Phá hoại
- `pageSize=1000` → 400 (DTO `@Max(50)`; service còn cap 50 cho defense-in-depth).
- `q=' OR 1=1--` → 200 `items:[]` an toàn (tham số hóa Prisma, không 500).
- `from=khong-phai-ngay`, `from>to`, `q` dài 200 (>50) → 400, không lộ stack.
- `status=DRAFT` → 400 (`@IsIn CONFIRMED/CANCELLED`): cổng mới không bao giờ hiện nháp.

## S7 Hồi quy vai trò khác
- API: KTT `GET /inbound-vouchers`, `/inventory-journals` → 200; KTK `/inventory-journals` → 200.
- FE: vitest `SupplierPortal(7) + SupplierLeak(7) + DashboardForbidden(4)` = 18/18 pass; hồi quy liên quan 4 file/27 pass; `tsc --noEmit` sạch; backend `lint:check` + `nest build` sạch, jest portal 5/5.

## So sánh bề mặt API
- Trước: `supplier-orders: GET /, GET /:id` (trả cả DRAFT + warehouse/note).
- Sau: GIỮ NGUYÊN 2 route cũ + THÊM 3 route `/supplier-portal/orders`, `/summary`, `/orders/:id` (log RouterExplorer đã xác minh). Không đổi path/DTO/mã lỗi/quyền endpoint hiện có.

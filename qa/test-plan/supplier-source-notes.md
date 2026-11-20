# GĐ0 — Nguồn sự thật phạm vi Nhà cung cấp (đã kiểm chứng bằng đọc mã)

Ngày: 2026-11-20. Nhánh: `feature/data-import-wave2-apply-verify` (không đổi nhánh, không commit/push).
Checkpoint: `%TEMP%\wms-supplier\checkpoint-20261120-0024` (git status/diff/untracked rỗng — working tree sạch lúc bắt đầu GĐ0).

## 1. Phạm vi BA ĐÃ CHỐT (có căn cứ)

| Nội dung | Căn cứ |
|---|---|
| Mỗi NCC một tài khoản, gắn đúng một `partnerId` (Mã KH); vai trò khác không có `partnerId` | `open-questions.md` Q17/Q22 → `confirmed-business-rules.md` §6; `authorization-matrix.md` §4; `auth-api.md` §3 (409 `PARTNER_ALREADY_HAS_ACCOUNT`, `ROLE_CHANGE_NOT_ALLOWED`); `schema.prisma` unique `partner_id` + trigger migration `init_auth` |
| Quyền duy nhất của NCC: `supplier-order:view-own` (UC11) | `authorization-matrix.md` §3 + `seed.ts` `SUPPLIER: ['supplier-order:view-own']` |
| Luồng đơn nhập: Vừa tạo đơn → Đang giao → Hoàn thành; hàng không đạt chất lượng không vào tồn | `confirmed-business-rules.md` §2 (Q5/Q33 cần làm rõ ai chuyển trạng thái; Q7 đã chốt) |
| Đối tượng nhập = tên/mã NCC (Mã KH) | `confirmed-business-rules.md` §1 (Q16) |
| Backend NCC đã triển khai (DESIGN DECISION 2026-11-18, không phải business rule): `GET /supplier-orders` + `GET /supplier-orders/:id`, `@RequirePermissions('supplier-order:view-own')`, lọc bắt buộc `supplier.code = user.partnerId`, bỏ ID client gửi (chống IDOR); response KHÔNG giá vốn/tồn nội bộ; đơn NCC khác trả 404 | `authorization-matrix.md` §4; `confirmed-business-rules.md` §8 phụ lục; kiểm chứng mã: `supplier-order.controller.ts` + `supplier-order.service.ts` (`partnerScope`, `resolveSupplierId`, `where: { id, supplierId }`, throw 404) |
| Auth contract: mỗi route đúng một trong `@Public/@AuthenticatedOnly/@RequirePermissions`; danh tính chỉ từ `@CurrentUser()`; `partnerId` lấy từ JWT+DB, không từ body/query | `auth-integration-contract.md`; `jwt.strategy.ts` (đọc quyền trực tiếp từ DB mỗi request); `current-user.decorator.ts` |
| Seed tài khoản: `ncc-abc01` → `KH0012`, `ncc-xyz01` → `KH0034` | `backend/prisma/seed.ts:106-107` |
| Seed danh mục NCC: `KH0012` (mẫu ABC), `KH0034` (mẫu XYZ) | `backend/prisma/master-data.seed.ts:17-24` → **KHỚP với seed tài khoản** (báo cáo cũ nói không tồn tại là SAI nếu master-data đã được seed; cần kiểm chứng trên DB QA ở GĐ1/S2 bằng SELECT) |
| NCC không dùng AI, không lọc thêm, không xuất Excel | `authorization-matrix.md` §4 cuối |

## 2. Phạm vi CHƯA CHỐT (không được tự bịa)

- Q5/Q33: ai chuyển trạng thái Vừa tạo → Đang giao → Hoàn thành; có thêm Hủy/Giao thiếu không.
- Q3/Q31/Q4/Q32: hậu tố mã khi đổi giá; SPCT lấy từ hợp đồng nào; mã lô (Kế toán kho tự nhập — đã rõ một phần).
- Q14/Q29: giá nhập/xuất lấy từ Fast hay tự tính; cổng NCC có được thấy đơn giá/thành tiền không — **nhánh mẫu `fe-supplier-dashboard` HIỂN THỊ ĐƠN GIÁ + THÀNH TIỀN là lệch hợp đồng hiện nay, KHÔNG dùng lại**.
- Q18/Q27: Kinh doanh xem đơn xuất phạm vi nào (đã có DESIGN DECISION tạm `APPROVED/CONFIRMED`, chờ chốt scope hợp đồng).
- Chức năng Supplier chưa làm (DEFERRED, không rule): xác nhận giao hàng, báo giá, khiếu nại, tải chứng từ, sửa/hủy đơn — **không làm ở đợt này**.
- `/supplier-orders` hiện tại trả cả `DRAFT` (service không lọc status) + trả `warehouseCode/warehouseName/note`: có lệch nguyên tắc "chỉ phiếu đã xác nhận, không kho nội bộ/ghi chú nội bộ" trong lệnh GĐ3 hay không — đưa vào CÂU HỎI CHO BA (mục 7), mặc định GĐ3 ẩn field chưa chắc.

## 3. Trạng thái chuẩn phiếu nhập (BE hiện tại)

`DRAFT → CONFIRMED`, `CANCELLED` cho cả DRAFT và CONFIRMED (KTT đảo tồn bằng `REVERSE_IN`).
`inbound-voucher.controller.ts`: `GET /` + `GET /:id` yêu cầu `journal:view`; `POST/PUT/confirm/cancel` yêu cầu `inbound:manage` (cancel mở endpoint, kiểm sở hữu/quyền trong service). NCC không có 2 quyền này nên mọi endpoint nhập hiện có đều 403 với NCC — đúng.

## 4. NCC được / không được thấy (theo ma trận + GĐ3 lệnh)

- Được (hiện tại BE trả): số CT (`receiptNumber`), ngày nhập, kho nhận (code+name), NCC (code+name của chính mình), trạng thái, ghi chú (`note`), dòng vật tư (mã/tên/đơn vị/lô/số lượng Decimal-string).
- Không được: giá vốn, tồn nội bộ, người lập nội bộ, NCC khác, tồn kho, công trình, nhật ký/thẻ kho/báo cáo nội bộ. Các field `warehouseName/note` đang trả cần BA xác nhận có phải "kho/ghi chú nội bộ" không.

## 5. Nhánh `origin/feature/fe-supplier-dashboard` (chỉ đọc, KHÔNG merge, KHÔNG sao chép khối)

- `git show` cho thấy nhánh cũ, diverge rất xa develop (diff hàng trăm file).
- Ý tưởng dùng được: menu riêng NCC, ẩn `warehouse-card` với NCC, `SupplierDashboard` kiểm tra `role === 'SUPPLIER'` + quyền.
- Lệch hợp đồng hiện nay, KHÔNG dùng lại: gọi `GET /dashboard` (endpoint nội bộ, NCC 403) rồi lọc ở FE; hiển thị `ĐƠN GIÁ/THÀNH TIỀN`; route `inboundReceiving/QualityInspection/SupplierReturns/DeliveryRequests` không tồn tại ở `paths.ts` hiện tại; `Sidebar` tự suy diễn `isBusiness` bằng heuristic quyền (rủi ro sai vai trò).
- Kết luận: chỉ tham khảo ý tưởng menu/header theo quyền; mọi dữ liệu NCC phải đi qua `GET /supplier-orders*` hiện có.

## 6. Khảo sát mã hiện tại (vết rò rỉ đã xác minh bằng đọc mã — chờ thao tác thật ở GĐ1)

1. `AppRoutes.tsx:135` — `path={ROUTES.dashboard}` render `<DashboardPage/>` TRẦN, không `RequirePermission` → NCC vào `/dashboard` thấy khung trang (lỗi gốc).
2. `resolveHomeRoute` (AppRoutes.tsx:74-88) — không có nhánh `supplier-order:view-own` → NCC rơi về `/dashboard` (sai đích, phải về `/supplier-orders`).
3. `Sidebar.tsx:14-28` — rail `Tổng quan` không có `permission` → mọi user đã đăng nhập đều thấy; `warehouse-card` (dòng 184-191) render với MỌI vai trò, lộ KCTY.
4. `Header.tsx:71-78` — ô tìm kiếm toàn cục luôn render; `NotificationBell` luôn render (nội bộ chỉ hiện text rỗng với NCC nhưng vẫn là mục thừa + poll không cần thiết khi `canManageUser=false` thì `useResetNotifications` đã early-return — cần GĐ1 xác minh network).
5. `dashboardservice.ts:203-211,341-345` — khi TẤT CẢ nguồn lỗi (gồm 403) thì `structuredClone(dashboardMockData)` + `isMock:true`; banner `Dashboard.tsx:568-570` ghi "401/403/503 hoặc mất mạng" → **đúng quy tắc SAI cần sửa**: 403 phải hiện "Bạn chưa có quyền", KHÔNG mock. Mock chỉ khi 503/mất mạng + cờ cấu hình (hiện chưa có cờ `VITE_*`, `.env.example` chỉ có `VITE_API_BASE_URL`).
6. `Dashboard.tsx:493-530` — badge "Số liệu trực tiếp từ Backend" + chọn kho KCTY/KHOTP/THUHOI + biểu đồ + "Đối chiếu Asia" luôn render trước khi kiểm tra quyền → lộ thông tin nội bộ ngay cả khi số là mock.
7. Backend cổng NCC (`supplier-order/*`) — đúng phạm vi `partnerScope`, 404 khi khác NCC, DTO không giá/tồn; nhưng còn 2 điểm hỏi BA: trả cả `DRAFT` và trả `warehouse/note`.
8. FE cổng NCC hiện tại (`supplier-portal/`) — chỉ có trang list + `supplierOrderApi.ts`; thiếu trang tổng quan/chi tiết/hồ sơ theo lệnh GĐ4; `fetchSupplierOrders` chưa truyền `status/from/to/q` dù DTO backend mới chỉ hỗ trợ `page/pageSize` (bộ lọc ngày/trạng thái/số phiếu là việc GĐ3+GĐ4).

## 7. CÂU HỎI CHO BA (chưa chốt — GĐ3/GĐ4 mặc định theo hướng an toàn nhất)

1. NCC có được thấy phiếu `DRAFT` của chính mình không, hay chỉ `CONFIRMED` (+`CANCELLED` có thấy không)? Mặc định an toàn: chỉ `CONFIRMED/CANCELLED`.
2. `warehouseCode/warehouseName` và `note` trong response `/supplier-orders` có phải thông tin nội bộ phải ẩn không?
3. NCC có được thấy đơn giá/thành tiền dòng vật tư không? (Nhánh mẫu có, BE hiện tại không trả.)
4. Trạng thái "Đang giao" ánh xạ vào `DRAFT/CONFIRMED/CANCELLED` thế nào; ai chuyển trạng thái?
5. Có cần trang Tổng quan/Chỉ tiết/Hồ sơ cổng NCC ở đợt này không, hay chỉ danh sách + chi tiết?
6. `KH0012/KH0034` trên DB QA/prod đã khớp danh mục NCC chưa; nếu chưa, ai tạo bằng API trên DB QA (không đổi schema/seed)?
7. Cờ `VITE_*` bật dữ liệu mẫu khi 503/mất mạng đặt tên gì, default TẮT production có được IT/BA đồng ý không?

## 8. Bề mặt API trước sửa (BẤT BIẾN — so sánh lại sau mỗi gói)

Tiền tố `/api/v1`. Chỉ liệt kê controller+method (chi tiết DTO giữ nguyên):

- `auth`: `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`, `POST /change-password`, `POST /forgot-password`
- `warehouses` (`@AuthenticatedOnly`): `GET /`, `GET /all`
- `project-sites` (`catalog:view` + `catalog:manage` cho ghi): `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`
- `suppliers` (`catalog:view`/`catalog:manage`): `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`
- `ai` (`ai:use`/`ai-config`): `GET /status`, `POST /chat`, `POST /reports`, `POST /reports/low-stock`, `POST /reports/reusable`, `POST /audit/search`, `GET /settings`, `PATCH /settings`, `POST /knowledge/reindex`, `GET /usage`
- `supplier-orders` (`supplier-order:view-own`): `GET /`, `GET /:id`
- `inbound-vouchers` (`journal:view` đọc, `inbound:manage` ghi): `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `POST /:id/confirm`, `POST /:id/cancel`
- `inventory-journals` (`journal:view`): `GET /`
- `users` (`user:manage`): `GET /`, `POST /`, `GET /password-reset-requests`, `POST /password-reset-requests/:id/approve|reject`, `GET /:id`, `PATCH /:id`, `POST /:id/lock|unlock|disable|enable`, `GET /roles`, `GET /permissions`
- `materials` (`catalog:view`/`catalog:manage`): `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`
- `outbound-vouchers`: `POST /` (`outbound:create`), `GET /` (`outbound:view`), `POST /recipients` (`catalog:manage`), `GET /recipients` (`catalog:view`), `POST /:id/approve` (`outbound:approve`), `GET /:id` (`outbound:view`), `PUT /:id` (`outbound:create`), `POST /:id/cancel` (`outbound:create`), `POST /:id/confirm` (`outbound:confirm`)
- `audit-logs` (`history:view`): `GET /`
- `stocktakes` (`stocktake:manage`, approve `stocktake:approve`): `POST /`, `GET /`, `GET /:id`, `PATCH /:id/counts`, `POST /:id/submit`, `POST /:id/approve`
- `stock-cards` (`stock:view`): `GET /:materialCode`
- `stock-reports` (`stock:view`): `GET /`

Nguyên tắc hồi quy: sau mỗi gói chỉ được THÊM route mới dưới `/supplier-portal` (nếu GĐ3 quyết định tách khỏi `/supplier-orders`); không đổi path/DTO/mã lỗi/quyền endpoint hiện có.

## 9. Điều kiện vào GĐ1

- Có công cụ trình duyệt (`cursor-ide-browser`) → đủ điều kiện thao tác thật, không DỪNG.
- Môi trường GĐ1: DB `toantrung_wms_qa_test`, backend QA `qa/start-backend-qa.ps1` (AI_PROVIDER=mock), frontend dev proxy về backend QA, dữ liệu `QA-UAT-*`, mật khẩu từ biến môi trường.

# Hướng dẫn test UC07 / UC10 / UC11 / UC14 (+ ghi chú UC15)

Ngày: 2026-11-22. Phạm vi: API đã triển khai, chỉ-đọc, không sửa API cũ.

## UC07 — Vật tư thu hồi (`recovery:manage`, Kế toán kho + Kế toán tổng hợp)

- `GET /api/v1/recovery/returns?page=1&pageSize=20` — danh sách phiếu thu hồi (số phiếu, ngày, kho, công trình, dòng vật tư + `materialCondition`).
- `GET /api/v1/recovery/returns/summary` — tổng + theo trạng thái + 5 phiếu mới.
- `GET /api/v1/recovery/returns/:id` — chi tiết 1 phiếu; id lạ → 404 `NOT_FOUND`.
- Không quyền → 403 `FORBIDDEN`. Tham số lọc: `status`, `warehouseCode` (vd `THUHOI`), `q` (số phiếu).
- Gợi ý tái sử dụng: `GET /api/v1/ai-report/reuse-suggestions` (quyền `stock:view`), badge Chưa QC/Đã đạt QC.
- Giới hạn cố ý: CHƯA có API tạo/sửa/duyệt phiếu thu hồi mới — test case chiều ghi để `[BLOCKED-BA]`.

## UC10 — Điều chỉnh giá (`costing:adjust`, Kế toán tổng hợp)

- `GET /api/v1/costing/overview` — tồn sổ + đơn giá gần nhất + giá trị tồn ước tính (chỉ đọc).
- `GET /api/v1/costing/preview?materialCode=N_A35&newUnitPrice=120` — chênh lệch đơn vị + tổng ảnh hưởng, luôn `applied: false`, KHÔNG ghi sổ.
- `newUnitPrice` sai định dạng → 400 `INVALID_INPUT`. Vai trò khác → 403.
- Giới hạn cố ý: KHÔNG có API ghi bút toán giá — điều chỉnh thật làm ngoài Fast, chờ BA chốt Q14/Q29.

## UC11 — Cổng NCC (`supplier-order:view-own`, vai trò SUPPLIER)

- `GET /api/v1/supplier-orders` + `GET /api/v1/supplier-orders/:id` (đơn của chính mình theo `partnerId`, đơn NCC khác → 404).
- `GET /api/v1/supplier-portal/orders`, `/summary`, `/orders/:id` — bản read-only, chỉ `CONFIRMED`/`CANCELLED`, không giá vốn/tồn nội bộ.
- Test: NCC A không thấy đơn NCC B; vai trò nội bộ gọi cổng NCC → 403 (list) / 404 (chi tiết).

## UC14 — AI Mela (`ai:use`, Kế toán kho + Kế toán tổng hợp + Giám đốc)

- `GET /api/v1/ai-report/inventory-summary`, `/restock-suggestions`, `/reuse-suggestions`, `/activity-log`, `/threshold-config`; `PUT /api/v1/ai-report/threshold-config` (quyền `catalog:manage`).
- Test: tắt AI → 403 `AI_DISABLED`; câu ngoài kho bị từ chối; số liệu khớp tồn sổ.
- Chi tiết: `recovery.service.spec.ts` 3/3 PASS, `costing.service.spec.ts` 3/3 PASS, `npm run build` PASS, regression supplier-portal + ai-report 13/13 PASS.

## UC15 — không tồn tại

Danh mục UC kết thúc ở UC14. UC15 không có trong BRD/SRS, ma trận quyền và seed — xóa khỏi outline test, không viết test case cho UC15.

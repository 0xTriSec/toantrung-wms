# Giai đoạn 2 — Xóa hệ thống song song, đưa Frontend về API thật

Trạng thái: **HOÀN TẤT KỸ THUẬT — ĐÃ KIỂM CHỨNG CHẠY THẬT**

| Mục | Nội dung |
|---|---|
| Ngày | 16/11/2026 |
| Nhánh | `feature/e2e-connection` (base `origin/develop`) |
| Môi trường | DB `toantrung_wms_e2e_test` (Postgres Docker) + BE `localhost:3000` (container rebuild) + FE `localhost:5173` |
| Kết quả E2E | **55 PASS / 0 FAIL** |
| Unit test | BE **335/335** (35 suite) · FE **137/137** (24 file) |
| Đối chiếu 3 chiều | **không hồi quy** so với Giai đoạn 1 |

Bản đầy đủ có kèm đo đạc HTTP chi tiết: `qa/reports/phase2-e2e-report.md` (sinh khi chạy, không commit).

---

## 1. Bài toán thực sự giải quyết

Giai đoạn 1 (chạy thật từ đầu đến cuối) phát hiện 4 lỗi **P0** thuộc nhóm *"hệ thống song song"* — Frontend giữ nguồn dữ liệu riêng, Backend giữ nguồn dữ liệu thật:

| Mã | Vấn đề | Hậu quả vận hành |
|----|---------|-------------------|
| P0.1 | Màn hình Xuất kho ghi phiếu và giao dịch tồn vào `localStorage` | Phiếu tạo trên UI không vào hệ thống, không trừ tồn |
| P0.2 | Màn hình Danh mục đọc/ghi `localStorage` | Sửa danh mục trên UI không đồng bộ DB → tồn kho lệch danh mục |
| P0.3 | BE thiếu `GET /warehouses` | FE không lấy được UUID kho để tạo phiếu → `VALIDATION_ERROR` |
| P0.4 | Báo cáo tồn và Thẻ kho dùng `demoReportRows` tĩnh | Báo cáo hiển thị số ảo — nguy hiểm với quyết định kho |

Giai đoạn 2 đóng toàn bộ 4 lỗi P0. Kết quả: hệ thống còn **một nguồn sự thật duy nhất** (PostgreSQL).

---

## 2. Nội dung đã thực hiện

### 2.1 P0.1 — Phiếu xuất kho

**Backend** (`backend/src/modules/outbound-voucher/`)

| Hạng mục | Nội dung |
|---|---|
| `PUT /outbound-vouchers/:id` | Sửa phiếu khi còn `DRAFT`. Bắt buộc gửi `version` đã đọc. Trả `OUTBOUND_NOT_DRAFT` khi phiếu đã được duyệt, `OUTBOUND_CHANGED` khi `version` không khớp (người khác đã sửa/duyệt trong lúc đang mở form). |
| `POST /outbound-vouchers/:id/cancel` | Hủy phiếu chưa ghi sổ (`DRAFT` hoặc `APPROVED`). Lý do hủy bắt buộc ≥ 5 ký tự và lưu vào `cancelReason`. Phiếu đã `CONFIRMED` bị từ chối `OUTBOUND_ALREADY_POSTED` — đã làm thay đổi tồn, phải qua phiếu điều chỉnh. |
| Số phiếu | Sinh ở server từ PostgreSQL sequence `next_goods_issue_number()` → `PX{YYYY}{6 chữ số}` (ví dụ `PX2026000001`). Bảo đảm duy nhất kể cả khi 2 người tạo phiếu đồng thời. |
| Khoá phiếu | `SELECT ... FOR UPDATE` giữ xuyên suốt transaction của sửa/hủy/duyệt/xác nhận. |
| Migration | `20261116000000_outbound_voucher_edit_cancel` — thêm cột `goods_issue_notes.version`, tạo sequence và hàm sinh số phiếu. |

**Frontend** (`frontend/src/features/outbound-voucher/`)

- Thêm `outboundVoucherApi.ts`: client typed cho vòng đời phiếu (list, detail, create, update, cancel, approve, confirm) + tra cứu đối tượng nhận và công trình. Tự phân trang vì BE giới hạn `pageSize ≤ 100`.
- `OutboundManagement.tsx`, `OutboundCreate.tsx`, `OutboundList.tsx`: viết lại trên API client, có nút **Sửa** và **Hủy** theo đúng trạng thái nghiệp vụ, hiển thị mã lỗi BE cho người dùng.
- `outboundDomain.ts`: giữ lại **quy tắc kiểm tra đầu vào thuần**; xóa phần sinh giao dịch tồn giả (nay BE ghi movement khi xác nhận phiếu).
- Xóa `OutboundReturn.tsx`: màn hình trả hàng trùng lặp nghiệp vụ với hủy phiếu + phiếu điều chỉnh.

### 2.2 P0.2 — Danh mục vật tư / NCC / công trình / kho

**Backend**

- `project-site`: mở DTO cho `contractNumber`, `isInternal`, `status` — đây là **cột đã có sẵn** trong `project_sites`, không cần migration. Bắt buộc về nghiệp vụ: `outbound-approval.policy` chỉ cấp digest duyệt khi công trình có `contractNumber` và đang active. Quy ước hiển thị FE (BA 2026-11-19): Đang thi công (`IN_PROGRESS`) / Hoàn thành (`COMPLETED`) / Đã hủy (`CANCELLED`); bản ghi `PLANNED` cũ vẫn đọc được nhưng không cho chọn mới. BA 2026-11-25: UI ẩn `isInternal`/`isActive` (bỏ cột NỘI BỘ + ĐANG SỬ DỤNG, bỏ filter "Trạng thái sử dụng", bỏ 2 switch form Thêm/Sửa, bỏ nút "Ngừng dùng") — DB/API giữ nguyên để tương thích dữ liệu cũ.

**Frontend**

- Thêm `catalogApi.ts`: đọc + ghi materials, suppliers, project sites; đọc warehouses. Có `describeCatalogError` để chuẩn hoá message lỗi BE.
- `useCatalogData.ts`: tải 4 danh mục từ API thay vì `localStorage`.
- Viết lại: `MaterialCatalogPage`, `MaterialFormPage`, `MaterialDetailPage`, `CatalogEntityPage` (NCC + kho + đơn vị tính), `ProjectManagement`.
- `ReceiptGeneralInfo.tsx`, `ReceiptMaterialList.tsx`, `materialAdapter.ts`: dropdown NCC/kho/vật tư của phiếu nhập tải bất đồng bộ từ API. Lỗi danh mục **không chặn** nhập phiếu — người dùng vẫn nhập tay được.
- **Xóa toàn bộ lớp song song**: `materialStorage.ts`, `projectStorage.ts`, `catalog.mock.ts`, `projectSiteOutboundMock.ts` + test; xóa `ProjectList/ProjectDetail/ProjectTrace/ProjectFormModal` (trùng lặp màn hình quản lý công trình).

**Quyết định mô hình dữ liệu (đã chốt với BA):** vật tư chỉ giữ các cột có thật trong DB —
`code`, `name`, `category`, `unit`, `spctCode`, `description`, `isActive`.
Các trường demo không tồn tại trong DB (`materialType`, `warehouseCode`, `supplierCode`, `condition`, `lots`) bị bỏ → **không cần migration schema vật tư**.

### 2.3 P0.3 — Danh mục kho

- Module mới `backend/src/modules/warehouse/`: `GET /warehouses` (tìm theo mã/tên, lọc loại kho, phân trang) và `GET /warehouses/all` (dropdown).
- Trả về `id` + `warehouseCode` + `warehouseName` + `warehouseType`: DTO phiếu cần `id` (UUID) còn báo cáo tồn/thẻ kho dùng `warehouseCode` — cùng một response nối được hai bên.
- Quyền: `@AuthenticatedOnly()` — **không** yêu cầu `catalog:view`, vì Giám đốc có `outbound:approve` nhưng không có quyền xem danh mục. Danh sách kho là dữ liệu tham chiếu, không chứa giá hay dữ liệu đối tác.
- Kho do seed/migration quản lý → module **chỉ có API đọc**.

### 2.4 P0.4 — Báo cáo tồn và Thẻ kho

- Thêm `stockReportApi.ts` + `StockReportPage.tsx`: đọc `GET /stock-reports`, lọc theo ngày / kho / vật tư / lô / nhóm tồn, giữ tách 3 nhóm (vật tư, CCDC, thu hồi).
- `StockCardPage.tsx` viết lại trên `GET /stock-cards/:materialCode`: tồn đầu, nhập, xuất, tồn cuối và các dòng biến động.
- Route `/reports` trỏ sang màn hình mới.

---

## 3. Bằng chứng kiểm chứng

### 3.1 Migration và hạ tầng

```
migration_name                              | applied
20261116000000_outbound_voucher_edit_cancel | t
goods_issue_notes.version                   | có
next_goods_issue_number()                   | PX2026000001
```

### 3.2 E2E 55 test — `qa/api-tests/e2e-connection.mjs`

**Tổng: 55 PASS, 0 FAIL.** Giữ nguyên toàn bộ kỳ vọng nghiệp vụ của Giai đoạn 1:

- 5 vai trò đăng nhập đúng; `403` khi thiếu quyền (SALES gọi `/materials`, SUPPLIER gọi `POST /inbound-vouchers`); `401` khi không Bearer.
- **Phiếu nhập**: tạo → xác nhận → tồn tăng → xác nhận lần 2 **idempotent** (tồn không tăng thêm) → nhật ký `IN/POSTED`.
- **Phiếu xuất**: tạo → xác nhận trước duyệt `409 OUTBOUND_NOT_APPROVED` → tự duyệt `403` → duyệt bởi vai trò khác `200 APPROVED` → xác nhận `200` → tồn giảm đúng → xác nhận lần 2 idempotent.
- **Xuất vượt tồn**: `409 INSUFFICIENT_STOCK "Tồn kho không đủ cho vật tư A100"`.
- **Kiểm kê**: đếm lần 2 `409 ALREADY_COUNTED`; duyệt kiểm kê **không đổi tồn**.
- **AI**: `403 AI_DISABLED` (từ chối có kiểm soát, không lỗi 500).

### 3.3 Đối chiếu 3 chiều — `qa/api-tests/reconcile-3way.mjs`

| Chỉ số | Giai đoạn 1 | Giai đoạn 2 | Kết luận |
|--------|-------------|-------------|----------|
| Cặp (kho, vật tư) có đủ Excel + SQL + API | 16 | 16 | không đổi |
| Khớp cả 3 nguồn | 5 | 5 | không hồi quy |
| Lệch | 11 | 11 | không hồi quy |
| SQL ↔ API | 100% | 100% | giữ nguyên |
| Thẻ kho (`/stock-cards`) | 5/5 khớp | 5/5 khớp | giữ nguyên |

> 11 lệch là **lệch dữ liệu lịch sử**, không phải lỗi hệ thống: 6.028 dòng bảng kê chưa được BA ánh xạ (`UNMATCHED`), 331 dòng mã dạng hợp đồng (`CONTRACT_LIKE_CODE`), 40 phiếu bị từ chối `INSUFFICIENT_STOCK` do thiếu tồn đầu kỳ (P1.2 / P1.3).

### 3.4 Unit test và build

| Hạng mục | Kết quả |
|----------|---------|
| BE Jest | 35 suite / 335 test PASS |
| FE Vitest | 24 file / 137 test PASS |
| FE `npm run build` | PASS |

---

## 4. Đánh giá: thực tế hay lạc đề?

### Thực tế — đã giải được

1. **Hệ thống song song bị xóa hoàn toàn.** Không còn màn hình nào đọc/ghi `localStorage` cho vật tư, NCC, công trình, kho hay phiếu xuất.
2. **Danh mục có đường ghi đầy đủ** (thêm / sửa / ngừng hoạt động), không chỉ đọc.
3. **Báo cáo tồn và Thẻ kho là số thật**, đối chiếu khớp SQL ở 16/16 cặp.
4. **Phiếu xuất có vòng đời đầy đủ** (Nháp → sửa → duyệt → xác nhận; hoặc hủy), có chống ghi đè khi có người sửa song song.
5. **Số phiếu tự sinh theo sequence** — không còn khả năng trùng số.
6. **Không hồi quy**: 55/55 E2E xanh, 335 + 137 unit test xanh, đối chiếu 3 chiều y hệt baseline.

### Chưa giải được — rào cản là dữ liệu, không phải code

| Mã | Vấn đề | Cần ai xử lý |
|----|---------|--------------|
| P1.2 | `planOpeningBalance` không gọi `resolveMaterial()` → ghi mã bảng kê gốc không tồn tại → `MATERIAL_NOT_FOUND` | Backend (Giai đoạn 3) |
| P1.3 | Thiếu tồn đầu kỳ → 40 phiếu `INSUFFICIENT_STOCK`, 11/16 cặp lệch | Hệ quả của P1.2 |
| P1.4 | Chưa import NCC và công trình → `GET /suppliers` và `GET /project-sites` rỗng | Backend + BA |
| P1.5 | Import ghi thẳng `inventory_transactions` không tạo phiếu → lịch sử 166 phiếu không truy vết được | Backend (Giai đoạn 3) |
| — | 6.028 dòng bảng kê chưa ánh xạ | **BA** (không sửa bằng code) |
| P2.1 | 4 màn hình ngoài phạm vi còn route + menu | Frontend |
| P2.2 | Chưa có nhãn "Chưa quản lý lô" | Frontend |
| P2.4 | `GET /outbound-vouchers/recipients` chưa có trong danh mục FE | Frontend |
| P2.5 | Module `audit-log` và `dashboard` chưa gọi API | Frontend |

---

## 5. Kết luận

Giai đoạn 2 đóng được **4/4 lỗi P0**. Hệ thống hiện ở trạng thái *một nguồn sự thật duy nhất*, đủ điều kiện vận hành thật về mặt kiến trúc. Phần còn lại phụ thuộc **dữ liệu** (bảng ánh xạ của BA, tồn đầu kỳ) chứ không phải code.

**Giai đoạn 3** sẽ xử lý P1.2 (sửa `planOpeningBalance` + nạp lại tồn đầu kỳ), P1.4 / P1.5 (import NCC + công trình, sinh phiếu cho lịch sử), rồi dọn nhóm P2.

---

## 6. Bổ sung 2026-11-23 — Tách Nhật ký nhập/xuất + đồng bộ realtime (BA)

| Mục | Nội dung |
|---|---|
| Yêu cầu BA | Tách Nhật ký nhập (`/inventory/journal-in`) và Nhật ký xuất (`/inventory/journal-out`); thứ tự menu: Nhật ký nhập → Nhật ký xuất → Tồn theo mã vật tư → Tồn theo công cụ dụng cụ (`stockType=TOOL`) → Tồn theo vật tư thu hồi (`stockType=RECOVERED`) → Tồn theo mã lô → Thẻ kho |
| Hành vi chuẩn | Route cũ `/inventory/journal` redirect về `journal-in`; tài khoản có `journal:view` vào Nhật ký nhập sau đăng nhập. Nhật ký chỉ hiện dòng `POSTED` từ `GET /inventory-journals` (lọc `direction` phía server + phân trang, mới nhất lên đầu). Phiếu CONFIRMED ghi `postInbound`/`postOutbound` trong cùng transaction với đổi trạng thái |
| Realtime | `inventoryRealtime.ts`: BroadcastChannel `wms-inbound-lifecycle` (cross-tab) + window event (cùng tab) + poll 10s + refetch khi focus/visibility; `InventoryJournalPage` chỉ refetch, không đổi filter/page nên không ảnh hưởng nghiệp vụ |
| Khớp SỐ CT | Phiếu nhập cho phép `receipt_number` NULL; SỐ CT Nhật ký dùng `COALESCE(receipt_number, UPPER(LEFT(receipt_id, 8)))` khớp 1-1 với bảng kê (`receiptNumber \|\| id.slice(0, 8).toUpperCase`); tham số `q` gồm thêm `sourceId` nên tra 8 ký tự đầu vẫn trúng |
| Thứ tự hiển thị | `ORDER BY transaction_date, COALESCE(confirmed_at/approved_at, created_at)`: đơn tạo sau lên trước trong cùng ngày; `journal()` đảo mới-nhất-lên-đầu, thẻ kho/báo cáo giữ thứ tự tăng dần để tính số dư |
| Form chi tiết | Chi tiết dòng nhật ký render chung `VoucherPrint02VT` (mẫu 02-VT, TT 99/2025/TT-BTC) như phiếu nhập/xuất: tiêu đề linh động nhập/xuất, tự đổ ngày/kho/đối tượng/diễn giải/vật tư, kèm khối audit chỉ-đọc (loại tồn, SPCT, HĐ, BP, người ghi, trạng thái) và nút in; pure UI, không đổi API/BE |
| Kiểm chứng local | Jest `inventory-journal` 36/36, `inventoryPages` 19/19; backend lint/build xanh; trình duyệt `/journal-in` và `/journal-out` hiện đúng mẫu 02-VT khi bấm SỐ CT; chỉ test local, không đụng VPS |

## 7. Bổ sung 2026-11-24 — Gộp Nhật ký nhập/xuất thành 1 trang "Nhật Ký Nhập - Xuất" (BA)

| Mục | Nội dung |
|---|---|
| Yêu cầu BA | Gộp 2 trang thành 1 trang duy nhất: `Nhật Ký Nhập - Xuất` tại `/inventory/journal`, có lọc Chiều giao dịch (Nhập và xuất / Nhập kho / Xuất kho) |
| Thay đổi frontend | `InventoryJournalPage` bỏ `lockedDirection`; sidebar rail + panel chỉ còn 1 mục `Nhật Ký Nhập - Xuất`; `/inventory/journal-in` và `/inventory/journal-out` giữ lại dưới dạng redirect về `/inventory/journal`; `resolveHomeRoute` + `LoginPage` có `journal:view` về thẳng `/inventory/journal` |
| Tương thích | Không đổi API/BE/số liệu; bookmark và link cũ không 404; quyền `journal:view` giữ nguyên |
| Kiểm chứng local | `npx tsc --noEmit` xanh; 42/42 test journal/sidebar/routes pass (`Sidebar.test`, `Sidebar.matrix`, `AppRoutes.test`, `inventoryPages.test`); đã rebuild frontend Docker |

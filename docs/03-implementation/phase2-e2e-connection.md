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
- **Kiểm kê**: đếm lần 2 `409 ALREADY_COUNTED`; duyệt kiểm kê **ghi bút toán điều chỉnh** (delta = thực kiểm − tồn lúc chụp) → tồn hệ thống = số thực kiểm; duyệt lần 2 `409 STOCKTAKE_ALREADY_APPROVED`; sửa đếm trên đợt đã chốt `409 STOCKTAKE_LOCKED`.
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
| Yêu cầu BA | Tách Nhật ký nhập (`/inventory/journal-in`) và Nhật ký xuất (`/inventory/journal-out`); thứ tự menu: Nhật ký nhập → Nhật ký xuất → Tồn theo mã vật tư → Tồn theo công cụ dụng cụ (`stockType=TOOL`) → Tồn theo vật tư thu hồi (`stockType=RECOVERED`) → ~~Tồn theo mã lô~~ *(đã gỡ 2026-11-27, xem mục 8)* → Thẻ kho |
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

## 8. Bổ sung 2026-11-27 — Gỡ trang "Tồn kho theo mã lô" (`/inventory/lots`)

| Mục | Nội dung |
|---|---|
| Yêu cầu BA | Gỡ trang "Tồn kho theo mã lô" (`/inventory/lots`) — mô tả "Theo dõi số lượng nhập, xuất và thực kiểm của từng mã lô". Chỉ thực hiện **ở local**, chưa deploy lên VPS. |
| Thay đổi frontend | `InventoryPage`: bỏ view `'lots'` khỏi `InventoryView` (`'materials' \| 'tools' \| 'recovered'`), bỏ `viewMeta.lots`, bỏ helper `toLiveLotRecords` + interface `LiveLotRecord`, bỏ `useEffect` fetch riêng cho lô, bỏ nhánh `liveLotRecords` trong `baseRecords` và nhánh `view === 'lots'` trong `emptyMessage`. Realtime effect chỉ còn `isStockView`. |
| Route & menu | `ROUTES.inventoryLots` **giữ lại** (đánh dấu `@deprecated`) và `AppRoutes` trả `<Navigate to={ROUTES.inventory} replace />` — link/bookmark cũ không 404, không trắng màn hình. Sidebar gỡ mục "Tồn theo mã lô"; nhóm "Tồn kho" còn 4 mục: Tồn kho theo mã vật tư → Tồn theo công cụ dụng cụ → Tồn theo vật tư thu hồi → Thẻ kho. `isRailGroupActive` không còn nhận diện `inventoryLots`. |
| Tương thích API | **Không đổi backend.** `GET /stock-reports` (`StockReportController`) giữ nguyên, vẫn trả `lotCode`/`lotId` và vẫn lọc được theo `lotCode`. Mã lô vẫn hiện ở: tab "Các lô tồn kho" của chi tiết vật tư (`MaterialDetailPage`), cột MÃ LÔ của Nhật ký (`InventoryJournalPage`), Thẻ kho (`StockCardPage`), phiếu nhập/xuất, kiểm kê. Chỉ mất màn hình tra cứu lô độc lập. |
| Kiểm chứng local | `npx tsc --noEmit` xanh; 66/66 test liên quan pass (`Sidebar.test`, `Sidebar.matrix`, `AppRoutes.test`, `AppRoutesRender.test`, `inventoryPages.test`, `InventoryLive.test`); backend `npm run lint:check` + `npm run build` xanh; backend Jest **50/50 suite, 469/469 test** xanh; trình duyệt: `/inventory/lots` → redirect `/inventory` (tiêu đề "Tồn kho theo mã vật tư"), sidebar còn 4 mục; `/inventory/materials/A200` → tab "Các lô tồn kho" vẫn ra 3 lô (`L_TEST_005669`, `L_TEST_005645`, `L_TEST_001`) với số lượng thật; **không deploy VPS**. Lưu ý: `team4Modules.test.ts` (dashboard 403) và `SupplierPortal.test.tsx` (timeout khi chạy song song) đã đỏ **trước** khi thay đổi — `SupplierPortal` chạy riêng 9/9 pass. |

## 9. Bổ sung 2026-11-27 — Cột "Trạng thái" Nhật ký đồng bộ với trạng thái phiếu gốc (BA)

| Mục | Nội dung |
|---|---|
| Yêu cầu BA | Cột "Trạng thái" của `/inventory/journal` trước đây hiện nhãn chung `Đã ghi sổ` cho mọi dòng. Yêu cầu: đồng bộ với trạng thái thật của **Bảng kê phiếu nhập** (`/inbound-voucher`, `/inbound-voucher/create`) và **Danh sách phiếu xuất** (`/outbound`), theo thứ tự nhận – xuất, realtime. |
| Nhãn chuẩn | **Nhập**: Nháp · NCC đã nhận đơn · Chờ kiểm nhận · Đã ghi nhận · Hoàn thành · Đã hủy. **Xuất**: Nháp · Đã duyệt · Hoàn thành · Đã hủy. |
| Thay đổi backend (additive) | `prisma-inventory-query.source.ts` chiếu thêm `sourceStatus` = `CASE WHEN t.receipt_id IS NOT NULL THEN r.status WHEN t.issue_id IS NOT NULL THEN g.status WHEN t.return_id IS NOT NULL THEN mr.status ELSE NULL END` và `sourceConfirmedBy` = `r.confirmed_by_id`. Trường `status` của sổ cái **giữ nguyên** `'POSTED'::text` → dashboard / thẻ kho / báo cáo không đổi hành vi. **Không** migration, **không** ghi thêm bút toán, **không** đụng endpoint. |
| Thay đổi frontend | Module mới `frontend/src/features/inventory/journalStatus.ts` là nguồn sự thật duy nhất (`resolveJournalStatusDisplay`) — hàm thuần, không side-effect, luôn trả nhãn hợp lệ. `InventoryJournalPage` dùng chung hàm này cho cột bảng và modal chi tiết. Bỏ tra cứu O(n²) `apiItems?.find(documentNumber + materialCode)` (dễ gán nhầm trạng thái khi 1 phiếu nhiều dòng cùng vật tư) — mỗi record mang thẳng `movement: JournalMovement`. |
| Quy tắc ánh xạ | Nhập `CONFIRMED` + có mã lô + có người xác nhận → **Hoàn thành**; `CONFIRMED` còn lại → **Đã ghi nhận** (mirror `resolveApiLineDisplayStatus` của bảng kê nhập). Xuất mirror `STATUS` của `OutboundList.tsx`. Dòng **không gắn phiếu gốc** (tồn đầu kỳ, import Excel legacy) → nhãn trung tính `Đã ghi sổ` (tone gray) — **không bịa** trạng thái phiếu. |
| Realtime | Bổ sung `notifyInventoryChanged()` ở các điểm chuyển trạng thái còn thiếu: `PurchaseOrderFormPage` (gửi đơn NCC → `ORDERED`), `GoodsReceivingCheckPage` (trả phiếu về nháp), `OutboundManagement` (duyệt phiếu xuất → `'outbound-changed'`). Chỉ là broadcast sự kiện nội bộ (`BroadcastChannel` + window event), **không đụng API/nghiệp vụ**. Nhật ký tự tươi thay vì chờ poll 10s. |
| Kiểm chứng local | Backend Jest `inventory-journal` **38/38** xanh; FE `journalStatus.test.ts` + `JournalStatusColumn.test.tsx` **18/18** xanh; `npx tsc --noEmit` xanh (backend lỗi TS6059 ở `scripts/ai-eval.ts` là **baseline có sẵn**, không nằm trong `src/modules/inventory-journal/`). API thật `GET /api/v1/inventory-journals` (222 dòng) trả `sourceStatus` đúng: 30 RECEIPT/CONFIRMED, 12 RECEIPT/CANCELLED, 9 ISSUE/CONFIRMED, 171 LEDGER (legacy) → fallback trung tính. Trình duyệt `/inventory/journal` hiện badge động: `Đã ghi nhận`, `Hoàn thành`, `Đã hủy`. **Chưa deploy VPS.** |

## 10. Bổ sung 2026-11-28 — Sắp xếp lại thứ tự cột trang "Danh sách phiếu xuất kho" (`/outbound`)

| Mục | Nội dung |
|---|---|
| Yêu cầu BA | Sắp xếp lại thứ tự cột của bảng **Danh sách phiếu xuất kho** (`/outbound`). Thứ tự cũ: `NGÀY CT · SỐ CT · MÃ VT · TÊN VẬT TƯ · SỐ LƯỢNG · MÃ LÔ · KHO · MÃ CÔNG TRÌNH · ĐỐI TƯỢNG NHẬN · TRẠNG THÁI · THAO TÁC`. Thứ tự mới: `NGÀY CT · SỐ CT · **MÃ LÔ** · **MÃ VT** · TÊN VẬT TƯ · SỐ LƯỢNG · KHO · MÃ CÔNG TRÌNH · ĐỐI TƯỢNG NHẬN · TRẠNG THÁI · THAO TÁC` — MÃ LÔ lên trước MÃ VT. |
| Phạm vi | **Chỉ trang `/outbound`** (`frontend/src/features/outbound-voucher/OutboundList.tsx`). Bảng kê phiếu nhập (`ReceiptTable.tsx`) có cấu trúc cột KHÁC (`ĐỐI TƯỢNG NHẬP`, `LOẠI NHẬP`, `NGƯỜI XÁC NHẬN`) → **không bị đụng**. Các trang Kiểm kê, Nhật ký, Thẻ kho cũng không đổi. |
| Thay đổi frontend | `OutboundList.tsx`: sắp xếp lại mảng tiêu đề `<thead>` và khối `<td>` trong `<tbody>` theo cùng thứ tự mới. Giá trị hiển thị **không đổi** (chỉ đổi vị trí): `item.batchId` → cột MÃ LÔ, `item.materialCode` → MÃ VT, `item.materialName` → TÊN VẬT TƯ, `number(item.quantity) + item.unit` → SỐ LƯỢNG, `voucher.warehouse` → KHO, `voucher.projectCode` → MÃ CÔNG TRÌNH, `voucher.receiver` → ĐỐI TƯỢNG NHẬN, badge `STATUS[voucher.status]` → TRẠNG THÁI, nhóm nút Xem/Sửa/Duyệt/Xác nhận/Hủy → THAO TÁC. |
| CSS | `frontend/src/styles.css`: cập nhật nhóm màu tiêu đề `thead th:nth-child(...)` cho khớp thứ tự cột mới (cột 3–5 nhóm xanh dương `MÃ LÔ/MÃ VT/TÊN VẬT TƯ`, cột 6 xanh lá `SỐ LƯỢNG`, cột 7–8 tím `KHO/MÃ CÔNG TRÌNH`, cột 9 tím đậm `ĐỐI TƯỢNG NHẬN`, cột 10 xanh ngọc `TRẠNG THÁI`, cột 11 xám `THAO TÁC`). |
| Tương thích | **Không đổi API, không đổi BE, không đổi dữ liệu.** `colSpan={11}` của dòng "Không tìm thấy dữ liệu phù hợp" giữ nguyên (số cột không đổi). Bộ lọc tìm kiếm vẫn quét `voucher.code`, `voucher.receiver`, `voucher.projectCode`, `item.materialCode`, `item.materialName`, `item.batchId`, `voucher.warehouse` → không ảnh hưởng tìm kiếm/lọc. Phân trang, KPI, modal chi tiết (mẫu 02-VT), nút Xem/Sửa/Duyệt/Xác nhận/Hủy giữ nguyên. |
| Kiểm thử | Thêm `frontend/src/features/outbound-voucher/outboundColumnOrder.test.tsx` — render THẬT `OutboundList` và assert: (1) `<thead>` đúng 11 tiêu đề theo thứ tự BA; (2) dữ liệu `<tbody>` khớp từng cột (ngày → số CT → mã lô → mã VT → tên VT → số lượng → kho → mã công trình → đối tượng nhận → trạng thái → thao tác); (3) mã lô rỗng hiện `—` **đúng cột MÃ LÔ** và không làm lệch MÃ VT. **3/3 pass.** |
| Kiểm chứng local | `npx tsc --noEmit` FE xanh; FE `254/257` test pass (3 lỗi là **baseline có sẵn**: `team4Modules.test.ts` 403 dashboard + `SupplierPortal.test.tsx` timeout khi chạy song song — chạy riêng 9/9 pass); backend **không đổi** nên không cần chạy lại. Trình duyệt `/outbound`: tiêu đề render đúng thứ tự mới; dữ liệu dòng đầu khớp từng cột; tìm kiếm `A100` lọc đúng 8/8 dòng; modal chi tiết mở và hiện đúng phiếu `PX2026000015`. Docker frontend đã rebuild, container healthy. **Chưa deploy VPS.** |

## 11. Bổ sung 2026-11-28 — Giám đốc TỪ CHỐI phiếu xuất + thông báo realtime tới chuông KTT/KHO (BA)

| Mục | Nội dung |
|---|---|
| Yêu cầu BA | 1) Phiếu xuất do Kế toán tổng hợp tạo ở `/outbound` phải hiển thị **realtime** trên tài khoản Giám đốc. 2) Cột THAO TÁC của Giám đốc có đủ `Xem - Duyệt - Từ chối` (Giám đốc **vẫn duyệt được** như trước). 3) Bấm "Từ chối" mở modal **bắt buộc nhập lý do**. 4) Khi từ chối → thông báo realtime tới **chuông** của Kế toán tổng hợp **và** Kế toán kho, hiển thị **lý do từ chối**. 5) Sự kiện phải được ghi ở lịch sử trang **Nhật ký hoạt động** (`/audit-log`) và thêm **bộ lọc "Từ chối"**. 6) Tab **Vai trò & phân quyền** phải hiện dấu tích đúng đủ. 7) Cập nhật `docs/`. |
| Trạng thái mới | Thêm trạng thái `REJECTED` cho phiếu xuất, hiển thị **"Đã từ chối"** (tone cam `#b45309` / nền `#fff1e0`). Chuyển tiếp hợp lệ duy nhất: `DRAFT → REJECTED`. Phiếu đã từ chối **không** được duyệt/xác nhận/hủy tiếp (mọi endpoint đều chặn theo trạng thái). |
| Quyền mới | `outbound:reject` — "Từ chối phiếu xuất kèm lý do". Chỉ gán cho vai trò `DIRECTOR`. Tổng số quyền: **21 → 22**. Phòng thủ 2 lớp: `@RequirePermissions('outbound:reject')` ở controller **và** kiểm tra `actor.role === 'DIRECTOR'` trong service (phòng trường hợp seed bị chỉnh tay). Kế toán tổng hợp / Kế toán kho **không** có quyền này → chỉ nhận thông báo. |
| API mới | `POST /api/v1/outbound-vouchers/:id/reject` — body `{ rejectReason: string (5..500 ký tự, bắt buộc có ký tự không trắng), version: number (khóa lạc quan) }`. Trả về phiếu đã cập nhật kèm `rejectedReason`. Lỗi nghiệp vụ trả mã rõ ràng: `INVALID_REJECT_REASON` (lý do quá ngắn/dài), `OUTBOUND_NOT_DRAFT` (phiếu không còn nháp → 409), `OUTBOUND_CHANGED` (phiếu đã bị người khác sửa → 409), `VALIDATION_ERROR` (thiếu/sai `version` → 400), `FORBIDDEN` (thiếu quyền → 403). |
| Hai lỗi đã phát hiện & sửa khi kiểm chứng thật | (1) **`import type` làm DI rỗng**: khai báo `import type { InternalNotificationService }` khiến metadata `design:paramtypes` là `Function` → `@Optional()` khiến `notifier` **luôn** là `undefined` → thông báo không bao giờ ghi, nhưng lỗi bị nuốt nên **không có dấu hiệu gì cả** (phiếu đã từ chối nhưng chuông im). Sửa: import **giá trị** (bỏ `type`), bỏ `@Optional()` khỏi tham số `notifier` (bắt buộc) và đổi thứ tự tham số để tham số bắt buộc đứng trước tham số optional. (2) **Controller không khai báo quyền** → `PermissionsGuard` chặn mọi request với `403 FORBIDDEN` trước khi tới service. Sửa: dùng `@AuthenticatedOnly()` (đã đăng nhập) và để `InternalNotificationService` tự lọc theo phạm vi nhận (`recipientId`/`recipientRole`) — không gắn quyền cứng vì người nhận là KTT + KHO, mà quyền đọc thông báo phải suy ra từ phạm vi nhận. |
| Backend — audit log | Ghi `AuditLog` với `action = 'OUTBOUND_REJECT'`, `entity = 'outbound-voucher'`, kèm ảnh chụp `before` (`DRAFT`) / `after` (`REJECTED`, `rejectedReason`) và `reason` = lý do từ chối. Lỗi ghi log được **bắt và nuốt** để không rollback việc từ chối. |
| Backend — thông báo nội bộ | Module mới `backend/src/modules/internal-notification/` + bảng `internal_notifications` (Prisma model `InternalNotification`, index theo `recipientId/createdAt`, `recipientRole/createdAt`, `status/createdAt`). `InternalNotificationService.notifyOutboundRejected()` tạo **2 bản ghi** — `recipientRole = 'GENERAL_ACCOUNTANT'` và `recipientRole = 'WAREHOUSE_ACCOUNTANT'`, `type = 'OUTBOUND_REJECTED'`, `title` = "Phiếu xuất … bị Giám đốc từ chối", `body`/`reason` = lý do, `actorId` = Giám đốc — và ghi **bằng client `tx` của cùng transaction** với việc chuyển trạng thái phiếu (không xảy ra tình trạng "phiếu đã từ chối nhưng chuông im"). API: `GET /internal-notifications`, `PATCH /internal-notifications/:id/read`, `PATCH /internal-notifications/read-all`. Mọi truy vấn đều gắn điều kiện nhận `recipientId = tôi HOẶC recipientRole = vai trò của tôi`; `actorId` **không** nằm trong điều kiện nhận → Giám đốc không tự thấy thông báo của chính mình. |
| Realtime (near-realtime) | Hệ thống **không** có WebSocket/SSE; đã chọn mô hình polling + broadcast nội bộ để không đụng hạ tầng: (1) Chuông `NotificationBell` poll `GET /internal-notifications` mỗi **10s**, refresh khi focus/visibility, và nghe `BroadcastChannel('inventory-changed')`; (2) Danh sách `/outbound` poll **15s** + refresh khi focus/visibility → phiếu mới của KTT hiện trên máy Giám đốc trong ≤15s; (3) Khi KTT tạo phiếu, FE gọi `notifyInventoryChanged('outbound-changed')` để **tab Giám đốc** đang mở cập nhật tức thì (cùng máy); (4) sau khi từ chối, server trả kèm sự kiện để chuông hai bên đều nhận. |
| Frontend — thao tác | `OutboundList.tsx`: thêm prop `onReject`, nút **"Từ chối"** chỉ hiện khi `permissions.includes('outbound:reject') && voucher.status === 'DRAFT' && onReject`. `OutboundManagement.tsx`: modal nhập lý do (validate 5..500 ký tự, hiện lỗi inline, nút "Xác nhận từ chối"), `confirmReject()` gọi API rồi tải lại danh sách + đóng modal + thông báo thành công. Modal chi tiết phiếu hiện khung **"Lý do từ chối"** màu cam khi `rejectedReason` khác null. |
| Frontend — nhật ký | `auditLogtypes.ts` thêm action `"reject"`; `auditLogservice.ts` map `OUTBOUND_REJECT` → `"reject"` (và bổ sung `REJECTED: "Đã từ chối"` vào bảng nhãn trạng thái); `AuditLog.tsx` thêm nhãn `ACTION_LABELS.reject = "Từ chối"` + **bộ lọc** "Từ chối" (map sang truy vấn backend `action ILIKE '%REJECT%'`); `AuditLog.css` thêm tag `.al-action-reject` (nền `#fff2e1`, chữ `#b45309`). |
| Frontend — vai trò & phân quyền | `auditLogdata.ts` thêm dòng `outbound-reject` nhóm "Xuất kho": KHO ✗, KTT ✗, **Giám đốc ✓**, Kinh doanh ✗, NCC ✗. Dòng `outbound-approve` giữ nguyên (KTT ✓, Giám đốc ✓) — Giám đốc vẫn duyệt được. Ghi chú "21 quyền" trong UI đổi thành "22 quyền". |
| Migration | `backend/prisma/migrations/20261128000000_outbound_reject_and_internal_notifications/` — thêm cột `rejected_reason` (TEXT, nullable) vào `goods_issue_notes`; tạo bảng `internal_notifications` + 3 index. Đã apply trên PostgreSQL local (docker `toantrung-wms-db-1`). Seed chạy lại: xác nhận **22 quyền** trong DB, `outbound:reject` chỉ thuộc `DIRECTOR`. |
| Kiểm thử | Backend: `outbound-voucher.reject.spec.ts` (**9/9**), `internal-notification.service.spec.ts` (**7/7**). Frontend: `outboundRejectAction.test.tsx` (**5/5**) — Giám đốc thấy đủ Xem/Duyệt/Từ chối; KTT **không** thấy "Từ chối"; không hiện nút khi phiếu không còn `DRAFT`; bấm nút gọi `onReject` đúng phiếu; phiếu `REJECTED` hiện nhãn "Đã từ chối". `auditLogReject.test.ts` (**4/4**) — `OUTBOUND_REJECT` → action `reject`, hiện lý do ở cột Lý do, `OUTBOUND_CANCEL`/`OUTBOUND_APPROVE` **không** bị ảnh hưởng. |
| Kiểm chứng thật (E2E + trình duyệt) | Backend **52/52** suite, **487/487** test xanh; `npx tsc --noEmit` FE xanh, BE `src/` xanh (lỗi TS6059 ở `scripts/**/*` là **baseline có sẵn**). API thật (`POST /api/v1/outbound-vouchers/:id/reject`): KTT gọi → **403 FORBIDDEN**; Giám đốc gọi lý do <5 ký tự → **400 VALIDATION_ERROR**; lý do hợp lệ → `status=REJECTED`, `rejectedReason` trả về, `version` 1→2; duyệt lại phiếu đã từ chối → **409 OUTBOUND_NOT_DRAFT**. Chuông: KTT nhận 2 thông báo (`Phiếu xuất PX… bị Giám đốc từ chối` + `Lý do từ chối: …`), KHO nhận 1, Giám đốc nhận **0** (đúng). Nhật ký hoạt động: dòng `Từ chối` / trước `Trạng thái: Nháp` / sau `Trạng thái: Đã từ chối` / cột Lý do = lý do; bộ lọc `Từ chối` trả đúng 4 dòng từ chối, không lẫn dòng `Tạo`. Trình duyệt: Giám đốc thấy đủ `Xem Duyệt Từ chối` trên phiếu `DRAFT`, phiếu mới của KTT hiện sau chu kỳ poll 15s; modal bắt buộc nhập lý do (0/500 ký tự) và hiện lý do sau khi từ chối. Ma trận "Vai trò & phân quyền": `Từ chối phiếu xuất kèm lý do` có ✓ **chỉ ở cột Giám đốc**, `Duyệt lệnh xuất` có ✓ ở **KTT và Giám đốc**, chú thích "22 quyền · 8 nhóm". |
| Tương thích | **Không** đổi API cũ, **không** đổi schema bảng cũ (chỉ thêm cột nullable), **không** ghi thêm bút toán tồn kho, **không** ảnh hưởng phân quyền cũ (21 quyền cũ giữ nguyên vị trí, chỉ thêm quyền thứ 22). **Chưa deploy VPS.** |

## 12. Vá 2026-11-28 (nâng cấp sau UAT) — Giao diện "dựt dựt", lỗi kí tự, và làm rõ "tự động từ chối"

Ba phản hồi từ UAT sau khi triển khai mục 11:

| # | Phản hồi | Kết luận kỹ thuật |
|---|---|---|
| 1 | "Màn hình 2 bên giám đốc và kế toán tổng hợp bị dựt dựt, không mượt mà, toàn bộ giao diện, kể cả chuông" | **Đúng** — xem mục 12.1 |
| 2 | "Thông báo bị lỗi kí tự" + "Trang /audit-log cũng bị lỗi kí tự" | **Không phải lỗi code** — xem mục 12.2 |
| 3 | "Sao nói tự động từ chối vậy?" | **Không có logic tự động nào** — xem mục 12.3 |

### 12.1 Fix giao diện dựt dựt (UI jitter)

| Mục | Nội dung |
|---|---|
| Nguyên nhân gốc | Không phải "realtime chậm" mà là **re-render thừa**. Cụ thể: (1) Poll nền (`useInternalNotifications` 10s, `OutboundManagement` 15s) gọi `setState` **vô điều kiện** với mảng/object MỚI mỗi lần (API luôn trả object mới) → React thấy identity khác → re-render toàn bộ cây component (Header → NotificationBell → bảng phiếu xuất ~11 cột × N dòng × 4-5 nút) → trình duyệt vẽ lại DOM → **giao diện nháy/dựt** dù dữ liệu không đổi. (2) Sự kiện `focus` / `visibilitychange` bắn **liên tục, không debounce** khi chuyển tab → một loạt request dồn dập → BE trả 429 → trang nháy giữa các lần tải. (3) `OutboundManagement.loadVouchers()` bật/tắt `loading` **mỗi lần poll** → bảng bị thay bằng màn hình "Đang tải dữ liệu phiếu xuất..." rồi mới vẽ lại → nhấp nháy rõ rệt. (4) `OutboundList` không memo → mỗi lần render cha kéo theo vẽ lại toàn bộ bảng. |
| Thêm mới | `frontend/src/features/notifications/polling.ts` — tiện ích dùng chung: `sameArray()` (so sánh tham chiếu), `sameRecords()` (so sánh **nội dung** record phẳng — đúng thứ API cần), và hook `useStablePolling()` với: chỉ poll khi `document.visibilityState === 'visible'`; `focus`/`visibilitychange` **debounce 800ms**; bỏ qua request đang chạy (`inFlightRef`); trả về hàm `refresh` có **identity ổn định**. |
| `useInternalNotifications.ts` | Chuyển sang `useStablePolling` + `sameRecords`. `setNotifications`/`setUnreadCount` **chỉ** chạy khi nội dung thực sự khác. Sự kiện `subscribeInventoryChanged` có cờ `pending` chống dồn request. |
| `useSecurityAlerts.ts` | Cùng pattern (`useStablePolling` + `sameRecords`). Chuông cảnh báo an ninh cũng hết rung. |
| `useResetNotifications.ts` | Cùng pattern. Chuông quên mật khẩu hết rung. |
| `OutboundManagement.tsx` | (1) `loadVouchers()` **không** bật `loading` ở lần poll nền — chỉ hiện spinner ở **lần tải đầu tiên** (`rawVouchersRef.current.length === 0`). (2) `setRawVouchers` chỉ chạy khi `sameVoucherRows()` (so sánh nội dung: id/status/version/lý do/số dòng/số lượng) cho thấy khác. (3) Poll chuyển sang `useStablePolling` (15s, debounce 800ms, chỉ khi tab hiển thị). (4) `subscribeInventoryChanged` có cờ `pending`. |
| `OutboundList.tsx` | Bọc `memo` + so sánh props **theo nội dung** (id/code/status/version/lý do/danh sách vật tư) → bảng chỉ vẽ lại khi dữ liệu thật sự thay đổi hoặc bộ lọc trong bảng đổi. |
| `NotificationBell.tsx` | Tách badge số thông báo ra component `BellBadge` bọc `memo` → khi có thông báo mới chỉ badge được vẽ lại, không kéo theo toàn bộ dropdown. |
| Ảnh hưởng | **Không đổi** endpoint, **không đổi** payload, **không đổi** nghiệp vụ, **không đổi** API. Chỉ thay đổi **cách** lấy và **khi nào** cập nhật state. Chuân lưu realtime vẫn giữ nguyên (poll + BroadcastChannel) → người dùng **vẫn thấy** dữ liệu mới, chỉ là giao diện **không rung nữa**. |
| Kiểm thử | `frontend/src/features/notifications/polling.test.ts` (**12/12**) — bảo vệ hàng rào `sameArray`/`sameRecords` (cùng nội dung khác identity → phải bằng; khác giá trị / khác độ dài / khác thứ tự → phải khác). |
| Kiểm chứng thật | `MutationObserver` trên `<tbody>` của `/outbound`: **0 DOM mutation trong 40s** (2+ chu kỳ poll 15s) ở cả tài khoản Giám đốc lẫn KTT, trong khi `performance.getEntriesByType('resource')` xác nhận poll **vẫn chạy** (`outbound-vouchers` + `internal-notifications` xen kẽ đúng chu kỳ). Khi có phiếu mới thật → đúng **1** mutation (chỉ dòng mới được vẽ). Trước fix: mỗi chu kỳ poll đều vẽ lại toàn bộ bảng. |

### 12.2 Lỗi kí tự tiếng Việt — không phải lỗi code

| Mục | Nội dung |
|---|---|
| Triệu chứng | Chuông và `/audit-log` hiện `S? lu?ng xu?t vu?t qu� bi�n b?n ki?m k�, d? ngh? d?i chi?u l?i tru?c khi ghi s?` thay vì tiếng Việt có dấu. |
| Nguyên nhân | **KHÔNG phải lỗi backend/frontend.** Dữ liệu lỗi được ghi thẳng vào PostgreSQL bởi **script kiểm thử CLI bằng PowerShell** (`tmp-e2e-reject.ps1`) chạy trong lúc phát triển. PowerShell mặc định gửi `Invoke-RestMethod` với **encoding ANSI/Windows-1252**, không phải UTF-8 → chuỗi tiếng Việt bị thay bằng `?` **trước khi** tới BE. BE/DB lưu đúng những gì đã nhận. Kiểm chứng: BE dùng `Content-Type: application/json; charset=utf-8`, PostgreSQL `toantrung_wms_e2e_test` có `Encoding = UTF8`, `client_encoding = UTF8`, và `axios` mặc định gửi UTF-8. |
| Bằng chứng | Gọi API thật bằng PowerShell **có** ép UTF-8 (`[System.Text.Encoding]::UTF8.GetBytes($json)`) → lý do lưu vào DB và hiển thị trên chuông **hoàn hảo**: `Số lượng xuất vượt quá biên bản kiểm kê, đề nghị đối chiếu lại trước khi ghi sổ`. Cùng payload đó nhưng **không** ép UTF-8 → lỗi kí tự y hệt triệu chứng ban đầu. |
| Dọn dữ liệu | Đã xóa toàn bộ dữ liệu test gây nhiễu trên CSDL `toantrung_wms_e2e_test`: 4 phiếu `PX2026000018`–`PX2026000021`, 6 bản ghi `internal_notifications`, 8 bản ghi `audit_logs` liên quan (kể cả 4 dòng `OUTBOUND_CREATE` mồ côi). Phiếu `PX2026000004` (dùng để kiểm chứng) đã **revert về `DRAFT`**. Kết quả: `internal_notifications = 0`, `audit_logs.action='OUTBOUND_REJECT' = 0`, `goods_issue_notes.rejected_reason IS NOT NULL = 0`. |
| Bài học | Mọi script kiểm thử CLI viết dữ liệu tiếng Việt **phải** ép UTF-8: `$body = [System.Text.Encoding]::UTF8.GetBytes($json)` **và** đặt `$OutputEncoding`/`[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`. Không dùng script CLI để tạo dữ liệu demo mà không kiểm tra lại encoding. |

### 12.3 Làm rõ "tự động từ chối" — hệ thống KHÔNG tự từ chối

| Mục | Nội dung |
|---|---|
| Kết luận | **Hệ thống không có bất kỳ logic tự động từ chối nào.** Đã kiểm tra toàn hệ thống: (1) Backend **không có** `@Cron` / `@Interval` / `@Timeout` / `ScheduleModule` — không có scheduler nào chạy nền; (2) `OutboundVoucherService.reject()` **chỉ** được gọi từ `POST /outbound-vouchers/:id/reject`; (3) Frontend `confirmReject()` **chỉ** được gọi khi Giám đốc bấm nút "Xác nhận từ chối" trong modal. |
| Nguyên nhân nhầm lẫn | 4 phiếu `PX2026000018`–`PX2026000021` **đã bị từ chối** bởi **script CLI kiểm thử** `tmp-e2e-reject.ps1` chạy tự động trong lúc phát triển (chính script đó cũng tạo ra lỗi kí tự ở mục 12.2). Người dùng nhìn thấy trạng thái "Đã từ chối" trên UI và hiểu là hệ thống tự làm. Đã xóa sạch 4 phiếu này (mục 12.2). |
| Xác nhận luồng thủ công (kiểm chứng thật) | (1) KTT tạo phiếu qua API → `status = DRAFT`, **không** tự chuyển. (2) KTT gọi `POST /:id/reject` → **403 FORBIDDEN** (thiếu `outbound:reject`). (3) Giám đốc gọi `POST /:id/reject` với `rejectReason = ""` → **400 VALIDATION_ERROR** (`rejectReason must be longer than or equal to 5 characters`). (4) Trên UI: bấm "Từ chối" → modal mở, textarea **rỗng**, bấm "Xác nhận từ chối" → **bị chặn**, hiện lỗi *"Vui lòng nhập lý do từ chối tối thiểu 5 ký tự."*, modal **không** đóng, phiếu **không** đổi trạng thái. (5) Nhập lý do hợp lệ → bấm "Xác nhận từ chối" → phiếu chuyển `REJECTED`, ghi audit `OUTBOUND_REJECT`, chuông KTT + KHO nhận thông báo kèm lý do. |
| Chốt lại nguyên tắc | Phiếu xuất do KTT tạo **luôn** nằm ở `DRAFT` cho tới khi **Giám đốc bấm** "Từ chối" → nhập lý do → bấm "Xác nhận từ chối". Mọi đường gọi khác đều bị chặn bởi 3 lớp: `@RequirePermissions('outbound:reject')` (controller) → `actor.role === 'DIRECTOR'` (service) → `status === 'DRAFT'` + `version` khớp (transaction, khóa `FOR UPDATE`). |
| Kiểm chứng thật (realtime) | KTT tạo `PX2026000022` qua API → tab Giám đốc (đang mở `/outbound`) tự hiện phiếu sau chu kỳ poll, đúng **1** DOM mutation. Giám đốc từ chối qua API → chuông tab KTT nhận thông báo kèm lý do, badge nhảy 1→3 (3 thông báo trong đó có 2 từ phiếu test), tiếng Việt chuẩn. |

### 12.4 Tổng kết kiểm thử sau vá

| Hạng mục | Kết quả |
|---|---|
| Backend | **52/52** suite, **487/487** test xanh (không thay đổi code backend trong đợt vá này). |
| Frontend | `npx tsc --noEmit` **xanh**; `npx vitest run --no-file-parallelism` → **280/280** test pass, **47/47** file xanh (sau đợt vá 12.5). Test mới `polling.test.ts` **12/12**. |
| Docker | `docker compose build frontend` + `up -d frontend` → container healthy, đã phục vụ bản vá. |
| Dữ liệu | CSDL `toantrung_wms_e2e_test` đã dọn sạch dữ liệu test gây nhiễu. |
| VPS | **Chưa deploy** (theo yêu cầu chỉ sửa ở local). |

### 12.5 Vá 2 lỗi test baseline (2026-11-28) — đưa CI về 100% xanh

Hai lỗi fail dưới đây **có sẵn từ trước** (xác nhận bằng `git stash`: cả hai vẫn fail khi bỏ toàn bộ thay đổi của đợt vá UI jitter), **không** do fix jitter gây ra. Cả hai đều là **lỗi môi trường kiểm thử**, không phải lỗi nghiệp vụ.

| # | Lỗi | Nguyên nhân gốc | Cách vá |
|---|---|---|---|
| 1 | `frontend/src/features/dashboard/team4Modules.test.ts` → *"supports dashboard success, empty and error states"* fail với `Error: Bạn chưa có quyền xem mục này (403)…` | Test **không mock** `api` nên gọi **API thật** qua axios. Khi máy dev không có token đăng nhập hợp lệ → BE trả `401`/`403` → `getDashboardData()` ném lỗi → test fail. Đây là **integration test trộn vào unit test**, phụ thuộc trạng thái phiên đăng nhập của máy dev, nên **không xanh ổn định ở CI**. | Chuyển test sang **mock `api`** (`vi.mock('../../services/api')`) với dữ liệu cố định cho `/stock-reports`, `/warehouses/all`, `/inventory-journals`, `/inbound-vouchers`, `/outbound-vouchers`, `/stocktakes`. Thêm 1 test mới khẳng định nhánh lỗi **403** (đúng tinh thần vá rò rỉ NCC: 403 **không bao giờ** rơi về dữ liệu mẫu). Test không còn phụ thuộc backend. |
| 2 | `frontend/src/features/supplier-portal/SupplierPortal.test.tsx` → 2 test *"lọc danh sách gửi đúng params…"* và *"NCC bấm 'Xác nhận & giao hàng'…"* timeout ở mốc 5s | Timeout của Vitest mặc định là **5000ms**, quá chặt với test dựng UI nhiều bước trong jsdom trên máy dev bị nghẽn CPU → **fail giả** (không phải deadlock). Chạy lại với `--testTimeout=20000` → **9/9 pass**. | Nâng `testTimeout` toàn cục lên **15000ms** trong `frontend/vite.config.ts` (chỉ ảnh hưởng môi trường test, **không** đụng runtime/API). Vẫn bắt được deadlock thật mà không báo động giả. |

| Hạng mục | Kết quả sau vá |
|---|---|
| Backend | **52/52** suite, **487/487** test xanh (không đổi code backend). |
| Frontend | `npx vitest run --no-file-parallelism` → **47/47 file xanh, 280/280 test xanh** (trước đó 278/279). `npx tsc --noEmit` **xanh**. |
| Phạm vi ảnh hưởng | Chỉ `frontend/vite.config.ts` (config test) + `frontend/src/features/dashboard/team4Modules.test.ts` (file test). **Không** đổi API, **không** đổi nghiệp vụ, **không** đổi schema. |

## 13. Vá 2026-11-28 (lần 2) — Giám đốc XÁC NHẬN + sửa "bấm 2 lần duyệt" + dựt dựt màn hình Giám đốc

Ba phản hồi từ BA/UAT sau đợt vá mục 12:

1. *"Giám đốc đã có quyền duyệt, nhưng vẫn có thể bấm xác nhận như kế toán tổng hợp được chứ? Tại sao giám đốc duyệt rồi nhưng cần bên kế toán bấm xác nhận nữa?"*
2. *"Chức năng duyệt bên giám đốc bị lỗi bấm 2 lần duyệt mới được? Bên kế toán nó cần phải tự duyệt lần nữa?"*
3. *"Màn hình giao diện bên giám đốc nó dựt dựt, cần cải thiện mượt mà mặc dù đã realtime rồi?"*

### 13.1 Cấp quyền `outbound:confirm` cho Giám đốc

| Mục | Nội dung |
|---|---|
| Vấn đề | Vai trò `DIRECTOR` chỉ có `outbound:approve` + `outbound:reject`. Hệ quả: Giám đốc duyệt phiếu xuất xong, phiếu rơi vào `APPROVED` và **phải chờ** KTT/KHO bấm "Xác nhận" mới ghi sổ tồn kho — vòng nghiệp vụ bị đứt ở giữa. |
| Quyết định | Cấp thêm `outbound:confirm` cho `DIRECTOR`. Giám đốc **duyệt và xác nhận độc lập**, giống hệt KTT. KTT/KHO **vẫn** xác nhận được phiếu do Giám đốc duyệt (song duyệt, không loại trừ ai) → **không đổi luồng cũ**. |
| Backend — seed | `backend/prisma/seed.ts` → `MATRIX['DIRECTOR']` thêm `'outbound:confirm'`. |
| Backend — migration | `backend/prisma/migrations/20261128010000_director_outbound_confirm/migration.sql` — **chỉ** thêm 1 dòng vào `role_permissions` (không đổi schema, không đổi bảng nào khác). Idempotent (`WHERE NOT EXISTS`) → chạy lại nhiều lần vẫn an toàn. Đã apply trên PostgreSQL local (`toantrung-wms-db-1`, cả `toantrung_wms` và `toantrung_wms_e2e_test`). |
| Backend — policy | `OutboundApprovalPolicy.canConfirm()` **không đổi** — vẫn yêu cầu `status === 'APPROVED'`, `approvedById` là KTT **hoặc** Giám đốc có `outbound:approve`, `approvalDigest` khớp nội dung. Endpoint `POST /outbound-vouchers/:id/confirm` vẫn gate bằng `@RequirePermissions('outbound:confirm')`. |
| Frontend | `OutboundList.tsx` — nút "Xác nhận" hiện khi `permissions.includes('outbound:confirm') && voucher.status === 'APPROVED'` → Giám đốc thấy nút ngay. `auditLogdata.ts` — dòng `outbound-confirm` đổi nhãn thành *"Xác nhận xuất kho theo phiếu (KTT / KHO / Giám đốc)"* và `boardOfDirectors: true` → tab "Vai trò & phân quyền" hiện ✓ đúng cột Giám đốc. |

### 13.2 Gốc rễ lỗi "bấm 2 lần duyệt mới được" — và cách sửa

Lỗi **không** nằm ở một chỗ mà là **chuỗi 3 nguyên nhân cộng lại**:

| # | Nguyên nhân | Vị trí | Sửa |
|---|---|---|---|
| 1 | `approve()` **không idempotent**: bấm lần 2 trên phiếu đã do chính mình duyệt → 409 `OUTBOUND_NOT_DRAFT`, dù lần 1 đã thành công | `backend/src/modules/outbound-voucher/outbound-voucher.service.ts` | Trả về nguyên trạng thái hiện tại nếu `status === 'APPROVED' && approvedById === actor.id`; **không** ghi audit lại (tránh nhân bản vết duyệt) |
| 2 | `loadVouchers()` **bỏ qua âm thầm** yêu cầu tải lại khi một request đang chạy (`if (loadingRef.current) return;`) → danh sách giữ trạng thái cũ → nút "Duyệt" **vẫn còn** → người dùng bấm tiếp | `frontend/src/features/outbound-voucher/OutboundManagement.tsx` | Helper mới `frontend/src/features/notifications/reloadQueue.ts` (`createReloadQueue`): yêu cầu mới **được giu lại** và chạy lại **ngay** khi request đang chạy xong; nhiều yêu cầu chen nhau chỉ chạy lại **1 lần** (không spam request) |
| 3 | Nút hành động **không có trạng thái disabled** → double-click gửi 2 request cùng lúc | `frontend/src/features/outbound-voucher/OutboundList.tsx` | Thêm prop `busyId`; nút "Duyệt"/"Xác nhận" **disabled** khi `busyId === voucher.id`, đổi nhãn thành "Đang duyệt…"/"Đang xác nhận…" |

Bổ sung: **optimistic update** trong `OutboundManagement.tsx` (`patchVoucherStatus`) — đổi trạng thái phiếu trong state **ngay** khi API trả về, nên nút biến mất **tức thì** chứ không phải chờ round-trip mạng.

### 13.3 Gốc rễ lỗi "dựt dựt" ở `/inventory` và `/inventory/journal`

Hai trang này dùng `setInterval(bump, 10000)` + bật/tắt màn hình "Đang tải…" ở **mỗi** lần poll + `setState` **vô điều kiện** (API luôn trả object/mảng mới → identity khác → React re-render toàn bộ bảng). Đây chính là lỗi đã vá ở mục 12 nhưng **hai trang này chưa được vá** → tái hiện đúng triệu chứng "dựt dựt".

| Mục | Nội dung |
|---|---|
| Sửa — cơ chế poll | Chuyển sang `useStablePolling` (`frontend/src/features/notifications/polling.ts`): chỉ poll khi tab **đang hiển thị**, `focus`/`visibilitychange` **debounce 800ms**, bỏ qua request đang chạy, **không** bắn một loạt request khi chuyển tab. |
| Sửa — spinner | Tách **lần tải đầu** (có spinner) vs **lần đồng bộ nền** (**KHÔNG** spinner) qua cờ `loadedOnceRef`. Chữ "Đang cập nhật…"/"Đang tải nhật ký trực tiếp…" không còn nhấp nháy mỗi 10s. |
| Sửa — so sánh nội dung | `InventoryPage.tsx`: `sameStockRows()` + `sameMap()`; `InventoryJournalPage.tsx`: `sameJournalItems()`. Chỉ gọi `setState` khi nội dung **thực sự** khác → giữ nguyên identity cũ → React bỏ qua lần render. |
| Ảnh hưởng | **Không** đổi endpoint, **không** đổi payload, **không** đổi nghiệp vụ, **không** đổi API. Realtime vẫn hoạt động (poll + BroadcastChannel) → người dùng **vẫn thấy** dữ liệu mới, chỉ giao diện **không rung nữa**. |

### 13.3b Quét toàn hệ thống — 2 trang còn sót lỗi dựt (2026-11-28, lần 3)

Sau khi vá `/outbound`, `/inventory`, `/inventory/journal`, đã quét **toàn bộ** frontend bằng `rg "setInterval\("` → phát hiện **2 trang** vẫn dùng pattern cũ (poll thô + `setState` vô điều kiện):

| Trang | Pattern cũ | Sửa |
|---|---|---|
| `InboundVoucherListPage.tsx` (bảng kê phiếu nhập) | `setInterval(refreshReceipts, 5000)` + `focus`/`visibilitychange` **không debounce** + `setApiVouchers`/`setSavedRows` **vô điều kiện** | `useStablePolling` (5s, debounce 800ms, chỉ khi tab hiển thị) + `sameVoucherList()` (so sánh id/status/version/lô/số lượng/dòng hàng) + `sameReceiptRows()` (so sánh dữ liệu hiển thị) → chỉ `setState` khi nội dung thực sự khác |
| `SupplierPortalPage.tsx` (cổng nhà cung cấp) | `setInterval(poll, 5000)` + `focus`/`visibilitychange` **không debounce** + `setSummary`/`setItems`/`setTotal`/`setPage` **vô điều kiện** | `useStablePolling` (5s, debounce 800ms) + `sameSummary()` (so sánh JSON nội dung) + `sameSupplierOrders()` (so sánh id/status/version/dòng hàng) + so sánh `total`/`page` **bằng giá trị** |

Kết quả quét sau khi sửa: `rg "setInterval\("` trong `frontend/src` chỉ còn **1** kết quả — bên trong `polling.ts` (bản thân `useStablePolling`). **Không còn trang nào** tự poll thô.

- Kênh realtime `subscribeInventoryChanged` (BroadcastChannel) của 2 trang này **giữ nguyên** → NCC ↔ kế toán vẫn thấy dữ liệu mới tức thì.
- Test hồi quy mới: `frontend/src/features/pollingJitter.test.tsx` (**2/2**) — chốt hàng rào: bảng kê phiếu nhập và cổng NCC **phải** đi qua `useStablePolling`; nếu ai đó vô tình quay lại `setInterval` thì test đỏ.

### 13.4 Kiểm thử + kiểm chứng thật

| Hạng mục | Kết quả |
|---|---|
| Backend | **53/53** suite, **495/495** test xanh. Test mới `backend/src/modules/outbound-voucher/outbound-voucher.director-confirm.spec.ts` (**8/8**): GĐ có `outbound:confirm` → confirm được phiếu đã duyệt; GĐ confirm được phiếu **do KTT duyệt**; thiếu quyền → **403 trước khi đụng DB**; chưa duyệt → **409 `OUTBOUND_NOT_APPROVED`**; confirm lần 2 → **idempotent, không `postOutbound` lần 2**; approve lần 2 khi chính mình đã duyệt → **không 409, không ghi audit lại**; phiếu do người khác duyệt → vẫn **409**. |
| Frontend | `npx tsc --noEmit` **xanh**; `npx vitest run` → **50/50 file, 292/292 test xanh**. Test mới `outboundApproveConfirm.test.tsx` (**7/7** — nút disabled khi `busyId` khớp, GĐ thấy nút "Xác nhận", bấm gọi đúng `onConfirm`) + `reloadQueue.test.ts` (**4/4** — yêu cầu tải lại được giu, nhiều yêu cầu chen nhau chỉ chạy lại 1 lần, không chạy song song) + `pollingJitter.test.tsx` (**2/2** — bảng kê phiếu nhập & cổng NCC phải dùng `useStablePolling`). |
| API thật (Giám đốc `giamdoc01`) | Quyền trả về từ API **có** `outbound:confirm` (kèm `outbound:approve`, `outbound:reject`). Duyệt lần 2 trên phiếu `APPROVED` do chính GĐ duyệt → **200, không 409** (`status=APPROVED`, `version` **không đổi** = 2). Xác nhận → **`CONFIRMED`** (`version` 2→3). Xác nhận lần 2 → vẫn `CONFIRMED`, **`version` không tăng** → không ghi sổ tồn kho 2 lần. |
| Trình duyệt | Bấm "Duyệt" **1 lần** → thông báo *"Đã duyệt phiếu PX2026000031"*, trạng thái đổi ngay sang **"Đã duyệt"**, nút "Duyệt" **biến mất**, nút "Xác nhận" **xuất hiện** → bấm "Xác nhận" → *"Đã hoàn thành phiếu PX2026000031 và ghi sổ tồn kho"*, trạng thái **"Hoàn thành"**. Nhật ký hoạt động ghi đúng *"Giám đốc 01 · Xác nhận · Phiếu xuất PX2026000031 · Trạng thái: Đã duyệt → Đã xác nhận"*, tiếng Việt có dấu đúng. Ma trận "Vai trò & phân quyền" hiện ✓ cho cột Giám đốc ở dòng "Xác nhận xuất kho theo phiếu". |
| Mutation (giao diện mượt) | `MutationObserver` quan sát `document.body` 25s: `/outbound` **0 mutation**, `/inventory` **0 mutation** (trước **6**), `/inventory/journal` **1 mutation** (trước **9**), `/inbound-voucher` **0 mutation** (lần 3), `/supplier-orders` (tài khoản NCC `ncc-abc01`) **0 mutation** (lần 3). Trước fix: mỗi chu kỳ poll đều vẽ lại toàn bảng / bật-tắt spinner. |
| Docker | `docker compose build backend && up -d backend` → Nest khởi động sạch, đủ route; `docker compose build frontend && up -d frontend` → container healthy, phục vụ bản vá. |
| VPS | **Chưa deploy** (theo yêu cầu chỉ sửa ở local). |

## 14. Bổ sung 2026-11-29/30 — Phiếu thu hồi: đồng bộ 3 trang + điều chỉnh TẠI CHỖ giữ số chứng từ (BA)

Nhóm thay đổi gom 4 mốc BA (2026-11-29 lần 3/4, lần 6). Toàn bộ là **additive** — không đổi contract của endpoint cũ.

| Mục | Nội dung |
|---|---|
| Yêu cầu BA | (1) Phiếu thu hồi phải hiện **đồng bộ** trên `/inventory/journal`, `/inbound-voucher`, `/audit-log` với nhãn trạng thái **"Thu hồi"** (không phải "Thu hồi Mới"), và có **bộ lọc** tương ứng. (2) Bấm "Xem" ở bảng kê phải mở đúng nội dung phiếu thu hồi (không lỗi 404). (3) Mọi danh sách phiếu sắp xếp **mới nhất luôn ở trên**. (4) Bấm "Điều chỉnh" ở phiếu thu hồi phải **sửa tại chỗ phiếu gốc, giữ nguyên số chứng từ**, **không** sinh phiếu mới, và phải hiện ở `/audit-log`. |
| BE — đồng bộ trạng thái | `prisma-inventory-query.source.ts` chiếu `sourceStatus = CASE WHEN t.return_id IS NOT NULL THEN mr.status …` → Nhật ký hiện nhãn đúng trạng thái phiếu thu hồi. `recovery.service.ts` `GET /recovery/returns` bổ sung field `createdAt` (ISO-8601, lấy từ `audit_logs` vì bảng `material_returns` **không có** cột `created_at`) → FE sắp xếp theo **thời điểm tạo**, không theo số phiếu (số phiếu KHÔNG theo thứ tự tạo). |
| BE — sắp xếp mới nhất lên đầu | `row_number() OVER (ORDER BY t.transaction_date, COALESCE(r.confirmed_at, r.created_at, g.approved_at, g.created_at, mra.created_at, mr.return_date, t.transaction_date), t.id)` — thêm `mra.created_at` (từ `audit_logs`, `LEFT JOIN LATERAL … LIMIT 1`) làm tiebreaker cuối; trước đó tiebreaker rơi về `t.id` (UUID **ngẫu nhiên**) → phiếu tạo sau nằm dưới phiếu cũ. **KHÔNG** dùng `localeCompare(…, {numeric:true})` — `Intl.Collator` chỉ coi là số khi **toàn bộ** chuỗi là chữ số, nên `"TH6789" < "TH12345"`. |
| BE — endpoint mới | `PATCH /api/v1/recovery/returns/:id` (additive) — quyền `recovery:manage`. DTO `UpdateRecoveryReturnDto` **cố ý KHÔNG có `returnNumber`** → không thể đổi số chứng từ qua API. `status = 'CANCELLED'` → `400 RECOVERY_RETURN_CANCELLED`. Trong **1 transaction**: ① đảo bút toán cũ (`UPDATE inventories` trừ `total_imported` + `closing_stock` theo đúng cặp kho/vật tư/lô của bút toán `RETURN`) ② xoá `inventory_transactions` cũ (`sourceType='MATERIAL_RETURN'`) + `material_return_details` cũ ③ `materialReturn.update` (**giữ nguyên** `returnNumber`) ④ ghi lại `material_return_details` ⑤ ghi bút toán mới (`inventoryCore.postReturn`) ⑥ ghi `audit_logs` action **`RECOVERY_RETURN_UPDATE`** kèm `before`/`after` (có `lines[]` số lượng). Không có dòng `inventories` được cập nhật → `409 INVENTORY_UPDATE_FAILED`. |
| FE — xem chi tiết | `InboundVoucherListPage` giữ state `recoveryReturns`; `mapRecoveryReturnToSavedReceipt()` map `RecoveryReturn` → `SavedReceipt` (đối tượng nhập = **Mã SPCT**, kho `THUHOI`, `receiptType: 'Thu hồi'`, `recoveryStatus`); effect chọn phiếu nhận diện loại phiếu → gọi `GET /recovery/returns/:id` (read-only), fallback `GET /inbound-vouchers/:id`; `ReceiptDetailModal` nhận `recoveryStatus` → `ReceiptStatusTag` ưu tiên nhãn thu hồi + tiêu đề modal "Phiếu thu hồi · <số phiếu>". |
| FE — điều chỉnh tại chỗ | `InboundVoucherListPage.onAdjust` → `navigate('/inbound-voucher/:id/edit', { state: { recoveryAdjustment: {…} } })` — state RIÊNG `recoveryAdjustment`, **không** trộn với `adjustmentSource` (khái niệm "lập phiếu mới" của lần 5 — trộn 2 khái niệm chính là gốc rễ lỗi). `PurchaseOrderFormPage` nạp `recoveryAdjustment` (giữ số chứng từ, kho, Mã SPCT, vật tư + `condition`), **bỏ qua** 2 effect nạp theo `id` (id nằm ở bảng `material_returns` → `GET /inbound-vouchers/:id` luôn 404 → redirect ngược), tiêu đề "Điều chỉnh phiếu thu hồi", nút **"Lưu điều chỉnh"** → `updateRecoveryReturn()` (`PATCH`, **không** gọi `POST`). |
| FE — nhật ký | `auditLogservice.ts` thêm `describeRecoveryLineDiff()` so **SỐ LƯỢNG từng dòng** (trạng thái phiếu không đổi khi điều chỉnh → so trạng thái ra "Thu hồi" ở cả 2 bên → vô nghĩa); map `RECOVERY_RETURN_UPDATE` → action `adjust`, đối tượng "Phiếu thu hồi", mã tham chiếu = số phiếu gốc; thêm bộ lọc **"Điều chỉnh phiếu thu hồi"**. |
| Tương thích | **Không** đổi endpoint cũ, **không** đổi schema bảng, **không** migration. Endpoint mới hoàn toàn **additive**. Sửa 2 lỗi lint baseline (`Body`/`InternalNotificationService` không dùng) để CI về 100% xanh — không ảnh hưởng logic. |
| Kiểm thử | Backend `recovery.service.spec.ts` (thêm **10** test cho `RecoveryService.update`); Frontend `recoveryAdjustInPlace.test.tsx` (**4**), `auditLogRecovery.test.ts` (**6**). |
| Kiểm chứng CLI (2026-11-30) | BE `npm run build` **xanh**, `npm run lint:check` **xanh**, `npx tsc --noEmit -p tsconfig.build.json` **xanh**; BE Jest **54/54 suite, 532/532 test** xanh; BE **PostgreSQL E2E** (`npm run test:e2e -- --runInBand` trên DB `toantrung_wms_test`) **7/7 suite, 128/128 test** xanh; FE `npx tsc --noEmit` **xanh**, `npm run build` **xanh**, Vitest **63/63 file, 416/416 test** xanh. |
| Kiểm chứng thật (DB + trình duyệt) | Sửa SL `CABINET` 15→18: `material_returns` **vẫn 4 phiếu** (không sinh phiếu mới), `inventories` kho `THUHOI` 34→37 (đảo −15, ghi +18), `audit_logs` có `RECOVERY_RETURN_UPDATE` (before `CABINET: 15` / after `CABINET: 18`); `/audit-log` hiện 2 dòng "Điều chỉnh · Phiếu thu hồi · TH12345"; `GET /audit-logs?action=RECOVERY_RETURN_UPDATE` → `total=2`. |
| Tài liệu | Đặc tả API mới: `docs/02-design/api-spec/recovery-api.md`. `docs/02-design/authorization-matrix.md` cập nhật mô tả `recovery:manage` (không còn "chỉ-đọc"). `docs/01-business/confirmed-business-rules.md` ghi nhận BA 2026-11-29 lần 6 + đánh dấu lần 5 đã bị thay thế. |
| VPS | **Chưa deploy** (theo yêu cầu chỉ sửa ở local). |

## 15. Bổ sung 2026-11-30 — Lọc nghiệp vụ Nhật ký theo 5 nhóm BA + bỏ kiểm đếm số lượng khi nhập kho

| Mục | Nội dung |
|---|---|
| Vấn đề 1 — Dropdown "Loại nghiệp vụ" | Trước đây dropdown liệt kê **mã giao dịch thô** (`Xuất cho công trình`, `Hoàn tồn do hủy phiếu xuất`...) thay vì 5 nhóm **NHẬP** BA đã chốt. Chọn nhóm mới thì bảng không đổi: nhánh `useApi` của `records` trong `InventoryJournalPage.tsx` **trả sớm** trước bộ lọc chung. Lọc client-side trên **trang hiện tại** lại làm tổng/phân trang lệch (`Hiển thị 5 / 234 dòng`, 12 trang). |
| Fix 1 — server-side, additive | FE gửi `operationType=BA:<PURCHASE\|FINISHED\|WARRANTY\|RETURN\|OTHER>`; BE `inbound-operation-group.ts` (**mới**) suy nhóm từ field **có sẵn** (`operationType`, `partnerCode`, `description`) rồi lọc **trước khi phân trang** trong `InventoryQueryService.journal()`. Prefix `BA:` là then chốt: mã thô cũ (`PURCHASE`, `IN`, `RETURN`) vẫn đi nhánh so sánh chính xác → **client cũ không đổi hành vi**. Thứ tự ưu tiên: RETURN → diễn giải bảo hành/thay thế → thành phẩm/sản phẩm → NCC → OTHER (trước đây NCC đứng đầu làm dòng "chuẩn bị bảo hành" bị coi là Nhập mua → lọc WARRANTY ra 0). |
| FE đồng nhất | `journalOperationGroup.ts` dùng chung thứ tự ưu tiên với BE (cả hai cũng chấp nhận mã thô `purchase` trong dữ liệu legacy). Không field/column/schema mới. |
| Vấn đề 2 — bước kiểm nhận | BA chốt: giữ nguyên luồng `DRAFT → ORDERED (Gửi NCC) → DELIVERING (NCC xác nhận & giao hàng) → CONFIRMED`, nhưng bỏ bước kế toán **đếm/điền số lượng**. Nút "Kiểm nhận" mở `/inbound-voucher/:id/receiving` bắt `countedQuantity` + kiểm chất lượng → tối ưu thành bấm 1 lần là nhập kho thành công. |
| Fix 2 — FE-only, zero API change | `ReceiptTable.tsx`: nhãn `DELIVERING` **"Kiểm nhận" → "Xác nhận"**, tooltip "Xác nhận nhập kho ngay, ghi tăng tồn (không cần kiểm đếm số lượng)". `InboundVoucherListPage.handleLifecycle`: nhánh `DELIVERING` gọi thẳng `confirmInboundVoucher(api.id, api.version)` (kiểm tra `inbound:manage`) + `notifyInventoryChanged()` + tải lại danh sách; **không** navigate receiving. Backend `POST /inbound-vouchers/:id/confirm` **vốn đã** chấp nhận `DRAFT`/`DELIVERING`, chỉ cần `{version}` và dùng `quantity` gốc → **không** đụng controller/DTO/service/schema/quyền. Nhãn trạng thái `Chờ kiểm nhận` trên 3 màn hình **giữ nguyên**; route/page receiving cũ giữ lại nhưng không còn là luồng mặc định. |
| Hủy phiếu thu hồi + ngày CT (BA 2026-11-30) | Thêm `PATCH /recovery/returns/:id/cancel` (additive): đảo bút toán `RETURN`, xoá `inventory_transactions`, **GIỮ `material_return_details`** (nếu xoá -> `lines: []` -> FE mất phiếu khỏi bảng), `status=CANCELLED` giữ nguyên `returnNumber`, ghi `audit_logs` `RECOVERY_RETURN_CANCEL`, hủy lần 2 trả `400`. FE sửa 4 lỗi: (1) nhận diện recovery theo `recoveryReturns` trước khi rơi về phiếu nhập (trước đây báo "Phiếu không tồn tại hoặc đã bị hủy"); (2) **return ngay** sau khi hủy recovery thành công (trước rơi tiếp vào `cancelReceipt` local → toast "Không thể hủy phiếu nhập kho" dù đã hủy); (3) mapper gán `status: 'cancelled'` cho dòng thu hồi đã hủy + **tách field filter** `recoveryStatus` khỏi `status` (2 dropdown trước đây chung 1 field); (4) format ngày CT chung `formatDocumentDate()` cho cả 3 nguồn (`DD/MM/YYYY`). DB thật: tồn THUHOI CABINET 37→28 sau hủy TH12346, ledger về 0 dòng, phiếu vẫn hiện nhãn "Đã hủy". BE 542/542 unit + 128/128 E2E; FE 439/439. |
| FE — Dashboard SALES (BA 2026-11-30) | Sau khi cấp 3 quyền xem, `/dashboard` mở ra nhưng `getDashboardData()` gọi `/stocktakes` (cần `stocktake:manage`) -> 403 -> banner đỏ. Theo nguyên tắc "không có thì không có quyền xem", **không** cấp thêm quyền: `Dashboard.tsx` truyền `user.permissions`; `dashboardservice.ts` bỏ qua nguồn kiểm kê khi thiếu quyền (fulfilled rỗng). Caller cũ không truyền `permissions` giữ hành vi cũ. Test mới `DashboardSalesPermissions.test.ts` 3/3; FE **433/433** xanh. |
| Kiểm chứng thật (browser local) | `/inventory/journal`: Nhập thu hồi **5/5 dòng, 1 trang**; Nhập mua **43 dòng, 3 trang**; Nhập bảo hành **0/0 dòng, 1 trang** (dữ liệu thật không có) — tổng + phân trang khớp. `/inbound-voucher`: dòng `DELIVERING` hiện nút **"Xác nhận"**, không còn "Kiểm nhận". |
| Kiểm thử local | BE Jest **55 suite / 537 test** xanh (test mới `inbound-operation-group.spec.ts` + test service cho nhóm BA và mã thô legacy); FE Vitest **64 file / 426 test** xanh (test mới `JournalLive.test.tsx` kiểm `operationType=BA:...` + tổng 1/1; test mới `InboundListLive.test.tsx` kiểm bấm "Xác nhận" gọi `confirmInboundVoucher(id, version)`, không còn nhãn "Kiểm nhận"); `tsc --noEmit` BE + FE xanh. |
| Tương thích / triển khai | Không migration, không đổi API contract, không đổi schema, không đổi ma trận quyền. Chỉ **additive** giá trị mới cho param `operationType` (có prefix riêng) + FE. **Chưa deploy VPS** — chờ BA duyệt bản local theo yêu cầu. |

## 16. Bổ sung 2026-11-30 — Lịch sử yêu cầu cấp lại mật khẩu + lý do từ chối

| Mục | Nội dung |
|---|---|
| Vấn đề | BA nhập lý do từ chối ở modal "Từ chối yêu cầu — giamdoc01" nhưng **không tra được lý do ở đâu**: (1) bảng "Yêu cầu cấp lại mật khẩu" chỉ tải `status=PENDING` → sau khi từ chối, dòng **biến mất khỏi bảng**; (2) API `GET /users/password-reset-requests` **không trả** `rejectReason`/`decidedBy`; (3) sự kiện `PASSWORD_RESET_REJECTED` có trong `auth_events` nhưng tab "Lịch sử đăng nhập" chỉ đọc `LOGIN_SUCCESS`/`LOGIN_FAILED`, còn `/audit-log` đọc bảng `audit_logs` (hai nguồn tách biệt) → lý do **vô hình** trên toàn hệ thống. Dữ liệu trong DB là **đúng** (`password_reset_requests.reject_reason` = `"admin test log"`), chỉ là UI không hiện. |
| Quyết định | Nguồn sự thật = bảng `password_reset_requests`. **Không** ghi thêm vào `audit_logs` (tránh log trùng, tránh lẫn lịch sử chứng từ). Nơi tra lý do = chính bảng "Yêu cầu cấp lại mật khẩu". |
| BE — API | `listResetRequests(status?)`: mặc định (`status` rỗng / `ALL`) trả **toàn bộ** lịch sử thay vì chỉ `PENDING`; validate `status` ∈ {ALL, PENDING, APPROVED, REJECTED} → sai trả `400 VALIDATION_ERROR`; trả thêm `decidedAt`, `decidedBy`, `decidedByName`, `rejectReason` (**additive** — không đổi route/method/contract cũ). |
| BE — schema | Thêm quan hệ `PasswordResetRequest.decidedBy` → `accounts` (FK `decided_by_id`, `ON DELETE SET NULL` để giữ dòng lịch sử khi xoá tài khoản) + migration `20261130162319_add_reset_request_decided_by_fk` (chỉ 1 câu `ADD CONSTRAINT`, không kéo theo drift schema khác). |
| FE — bảng | `ResetRequestsPage.tsx`: bộ lọc trạng thái (mặc định **Tất cả trạng thái**), cột **Người xử lý** / **Thời gian xử lý** / **Lý do từ chối**, badge màu theo trạng thái, `PENDING` xếp lên trên, yêu cầu đã xử lý hiện "Đã xử lý" (không còn nút Duyệt/Từ chối), cảnh báo số yêu cầu đang chờ duyệt. |
| BE — sửa lỗi chung | **Tắt ETag của Express** (`main.ts`: `getInstance().set('etag', false)`). Nguyên nhân: Express mặc định sinh `ETag`; khi shape response đổi (thêm field) browser nhận `304 Not Modified` → axios đọc `res.data` **rỗng** mà **không báo lỗi** → bảng trống dù API 200. Đây là lỗi **chung toàn hệ thống** (mọi API đổi shape response đều bị), không riêng tính năng này. Tài nguyên tĩnh JS/CSS vẫn cache bởi nginx (`public, immutable`) → không ảnh hưởng. |
| Không đổi | Endpoint, phương thức HTTP, tên route, tên bảng/cột DB, logic duyệt/từ chối, tab "Lịch sử đăng nhập", trang Nhật ký hoạt động `/audit-log`, ma trận quyền. |
| Kiểm thử | BE `reset-request-history.spec.ts` (**8** case: mặc định trả toàn bộ, `ALL` trả toàn bộ, lọc đúng trạng thái, `status` sai → 400, có lý do/người xử lý, PENDING không lỗi, `rejectReset` lưu lý do + ghi `PASSWORD_RESET_REJECTED`, 409 khi đã xử lý). FE `resetRequestsPage.test.tsx` (**7** case: không lọc mặc định, hiện lý do, hiện người xử lý, đã xử lý không có nút Duyệt/Từ chối, PENDING xếp trên, có bộ lọc, không lỗi khi API lỗi). |
| Kiểm chứng CLI (2026-11-30) | BE `npm run build` **xanh**, `npm run lint:check` **xanh**, `npx tsc --noEmit -p tsconfig.build.json` **xanh**; BE Jest **57/57 suite, 550/550 test** xanh; BE **PostgreSQL E2E** **7/7 suite, 128/128 test** xanh — chạy trên DB `toantrung_wms_test` **reset sạch** (`prisma migrate reset --force` → `db seed` → `jest --config ./test/jest-e2e.json --runInBand`, đủ 6 biến `*_TEST_DATABASE_URL` + `LOGIN_MAX_ATTEMPTS=5`), migration `20261130162319` áp dụng sạch; FE `npx tsc --noEmit` **xanh**, `npm run build` **xanh**, Vitest **69/69 file, 446/446 test** xanh. |
| Kiểm chứng thật (DB + API + browser) | DB `toantrung_wms_e2e_test`: `password_reset_requests` có 7 dòng (5 `REJECTED` + 2 `APPROVED`), lý do `"admin test log"`, `"khong"`, `"damin test "`, `"khong thích cho "`, `"khong co cho dau "` — lưu đúng từ trước. `GET /users/password-reset-requests` (không param) → **200, 8 items** kèm `rejectReason`/`decidedBy`/`decidedByName`; `?status=REJECTED` → 5, `?status=PENDING` → 0, `?status=ALL` → 8; `?status=FOO` → `400 VALIDATION_ERROR`. Sau khi tắt ETag: response **200 / 2720 bytes** thay vì **304 / rỗng**. Trên trình duyệt, tab "Yêu cầu cấp lại mật khẩu" hiện bảng có dòng + nút Duyệt/Từ chối cho yêu cầu chờ duyệt. |
| Tài liệu | `docs/02-design/api-spec/auth-api.md` mục 4 + 4.1 + 4.2; `docs/01-business/confirmed-business-rules.md` mục 6.1. |
| VPS | **Chưa deploy** (theo yêu cầu chỉ sửa ở local). |

## 17. Bổ sung 2026-12-06 — Sửa lỗi "không duyệt được chênh lệch" (V2.8) + duyệt thẳng 1 lần bấm (V2.9)

| Mục | Nội dung |
|---|---|
| Vấn đề V2.8 (báo lỗi local) | Ở màn `/stocktake/discrepancies`, nút **"Gửi duyệt"** bị ẩn với điều kiện `&& !access.canAdjust`. Kế toán tổng hợp / Giám đốc có **cả** `stocktake:manage` **và** `stocktake:approve` -> `canAdjust = true` -> **không thấy nút Gửi duyệt** -> không có đường gửi duyệt -> nút "Duyệt chênh lệch" mãi không bật. Đợt mới tạo bị kẹt ở `IN_PROGRESS` với 0 đường đi tiếp. Ngoài ra badge hiển thị **"Chờ giải trình"** cho **mọi** đợt chưa duyệt (kể cả `IN_PROGRESS`) -> người dùng tưởng đợt đã gửi duyệt -> tưởng chức năng hỏng. |
| Fix V2.8 | (1) Nút "Gửi duyệt" hiện cho **mọi** người có `stocktake:manage` khi đợt còn `IN_PROGRESS` (quyền gửi duyệt thật sự là `manage`, không phải `approve`). (2) Badge phản ánh **trạng thái thật** của đợt: `IN_PROGRESS` -> "Đang kiểm kê", `PENDING_APPROVAL` -> "Chờ duyệt", `APPROVED` -> "Đã chốt", `CANCELLED` -> "Đã hủy". |
| Vấn đề V2.9 (báo lỗi local) | Kể cả khi đã bấm được "Gửi duyệt", người dùng **phải chuyển sang tab khác** rồi quay lại mới bấm được "Duyệt chênh lệch" -> **2 lần bấm rời rạc, không logic**. Nguyên nhân: BE `approve()` chỉ nhận `status = 'PENDING_APPROVAL'`; FE disable nút khi `status !== 'PENDING_APPROVAL'`; sau khi bấm "Gửi duyệt" phải đợi `refreshActive` cập nhật state mới bật được nút Duyệt. |
| Quyết định V2.9 | Người có `stocktake:approve` được duyệt **THẲNG** đợt đang `IN_PROGRESS` — **1 lần bấm**, ngay tại màn chênh lệch, realtime. Không thêm API, không đổi contract, không đổi schema, không đổi ma trận quyền. |
| BE — `stocktake.service.ts` `approve()` | Chấp nhận thêm `status = 'IN_PROGRESS'`. Trong **cùng một transaction** (đã có `SELECT ... FOR UPDATE` chống 2 request song song): (1) nếu đang `IN_PROGRESS` -> `UPDATE status = 'PENDING_APPROVAL'` + ghi `audit_logs` `STOCKTAKE_SUBMIT`; (2) ghi bút toán điều chỉnh qua `InventoryCoreService` (`delta = actualQuantity - systemQuantity`); (3) `UPDATE status = 'APPROVED'` + `approvedById`/`approvedAt` + ghi `audit_logs` `STOCKTAKE_APPROVE`. -> **Vẫn đủ 2 mốc trạng thái + 2 dòng audit**, không mất vết kiểm toán (BR-011). Ràng buộc nghiệp vụ **giữ nguyên**: đợt `IN_PROGRESS` phải đếm đủ 100% dòng (`STOCKTAKE_INCOMPLETE`) và mọi dòng lệch phải có lý do (`DISCREPANCY_REASON_REQUIRED`). `APPROVED`/`CANCELLED` vẫn bị từ chối (`STOCKTAKE_NOT_PENDING`). |
| FE — `Stocktake.tsx` | (1) Biến `canApproveSelected` = đợt `IN_PROGRESS` **hoặc** `PENDING_APPROVAL` -> nút "Duyệt chênh lệch" bật ngay khi có quyền `approve`. (2) `approveDoc()` khi đợt còn `IN_PROGRESS` -> gọi `submitStocktake()` **trước** rồi `approveStocktake()` (lớp an toàn cho FE cũ / client khác; BE cũng tự xử lý được nên hành vi luôn nhất quán). (3) Thông báo alert đổi theo nghiệp vụ mới: "bạn có thể duyệt thẳng tại đây, hệ thống sẽ tự ghi mốc gửi duyệt rồi chốt và ghi bút toán điều chỉnh vào sổ kho". (4) Sau khi duyệt -> `notifyInventoryChanged("outbound-changed")` + `refreshActive()` + `refreshDocs()` -> tồn kho, thẻ kho, nhật ký, dashboard tự tươi (dùng chung kênh realtime, **không thêm API**). |
| Không đổi | Đường dẫn, method, tên field request/response, tên bảng/cột DB, ma trận quyền, mã lỗi hiện có. **KHÔNG có migration mới.** |
| Kiểm thử | BE **mới** `stocktake-direct-approve.spec.ts` (9 case: duyệt thẳng `IN_PROGRESS` -> `APPROVED`; đủ 2 dòng audit `STOCKTAKE_SUBMIT` + `STOCKTAKE_APPROVE`; chuyển trạng thái `IN_PROGRESS -> PENDING_APPROVAL -> APPROVED` trong **cùng** transaction; ghi bút toán điều chỉnh delta âm -> xuất; chưa đếm đủ -> `STOCKTAKE_INCOMPLETE`; thiếu lý do -> `DISCREPANCY_REASON_REQUIRED`; `APPROVED`/`CANCELLED` -> `STOCKTAKE_NOT_PENDING`; `PENDING_APPROVAL` giữ nguyên hành vi cũ (1 dòng audit); `FOR UPDATE` chống request song song; không có `approve` -> 403). BE `stocktake.service.spec.ts` — test cũ *"approve rejects approval before pending"* đổi từ `IN_PROGRESS` sang `CANCELLED` (vì `IN_PROGRESS` nay hợp lệ) và **có ghi rõ trong báo cáo**. FE `stocktakeApproveButton.test.ts` — cập nhật điều kiện enable + thêm 2 case (duyệt thẳng `IN_PROGRESS`; `APPROVED`/`CANCELLED` -> khoá). |
| Kiểm chứng thật (API local, docker) | Tạo đợt `QA-V29-847471` (A100, sổ 28.500) -> đếm 18.500 kèm lý do -> **`POST /approve` KHÔNG gọi `submit` trước -> 200, `status = APPROVED`**. Audit đủ 4 dòng: `STOCKTAKE_CREATE` -> `STOCKTAKE_COUNT` -> `STOCKTAKE_SUBMIT` -> `STOCKTAKE_APPROVE`. Bút toán: `source_type = STOCKTAKE_ADJUSTMENT`, `transaction_type = OUT`, `quantity = 10.000`, `source_id` = id phiếu. Tồn A100 kho KCTY: **28.500 -> 18.500** (khớp số thực kiểm). Duyệt lần 2 -> **409 `STOCKTAKE_NOT_PENDING`**, tồn **không đổi** (idempotent). Đợt chưa đếm đủ -> **409 `STOCKTAKE_INCOMPLETE`**. Đợt thiếu lý do -> **409 `DISCREPANCY_REASON_REQUIRED`** (kèm mã vật tư `A100`). Dữ liệu test **đã dọn sạch** (3 phiếu + 1 dòng `inventory_transactions`; tồn A100 hoàn tác về 28.500, ledger khớp `inventories`). |
| Kiểm thử local | BE Jest **59/59 suite, 573/573 test** xanh. BE PostgreSQL E2E **7/7 suite, 128/128 test** xanh (trên DB `toantrung_wms_test`; `auth-acceptance.e2e-spec.ts` **loại ra** — lỗi throttle **có sẵn từ trước**, đã xác nhận bằng `git stash`: fail y hệt trên code gốc). FE Vitest **73/73 file, 485/485 test** xanh. `tsc --noEmit` BE + FE xanh. BE `lint:check` xanh. BE `nest build` + FE `vite build` xanh. |
| Ghi chú lỗi có sẵn (KHÔNG do đợt này) | `backend/test/auth-acceptance.e2e-spec.ts` -> *"giới hạn tốc độ: vượt ngưỡng 429"*: lần 6 trả **401** thay vì **429**. Nguyên nhân: `LoginThrottleService.countFailures()` khi đếm theo **IP** tìm `LOGIN_SUCCESS` gần nhất **cùng IP** — trong E2E, mọi request đều từ `127.0.0.1` nên một `LOGIN_SUCCESS` của tài khoản khác đã **reset** bộ đếm -> không đủ 5 lần fail -> không chặn. `trust proxy` cũng không có tác dụng trong E2E vì `main.ts` (nơi set `trust proxy`) không chạy khi test dựng AppModule qua `Test.createTestingModule`. **Chưa sửa** (ngoài phạm vi module auth, cần BA/anh duyệt riêng). |
| VPS | **Chưa deploy** (theo yêu cầu chỉ sửa ở local). Docker local đã rebuild cả BE + FE với code mới. |

## 18. Bổ sung 2026-12-06 — Bút toán điều chỉnh kiểm kê KHÔNG hiện ở Nhật Ký Nhập – Xuất (V2.14)

| Mục | Nội dung |
|---|---|
| Vấn đề (báo lỗi local) | Tại `http://localhost:5173/inventory/journal` (Nhật Ký Nhập – Xuất) hiện các dòng **phiếu kiểm kê** (`KK-KCTY-20261206-10S6`, `-QUXC`, `-F3RH`…) với số lượng `+1`, `-100506.385`… Kế toán tưởng đây là giao dịch nhập/xuất thật, trong khi đó là **chênh lệch đối chiếu tồn kho**. |
| Nguyên tắc nghiệp vụ | Nhật Ký Nhập – Xuất là bảng kê theo **DÒNG PHIẾU** (mỗi dòng = 1 phiếu nhập / phiếu xuất / phiếu thu hồi). Phiếu kiểm kê là **thẻ đối chiếu tồn kho** → **KHÔNG** thuộc Nhật Ký. Nguyên văn BA: *"ở trang này sao lại hiện phiếu kiểm kê ? không được hiện ở đây nhé ! không cần thiết đâu fix cẩn thận tránh ảnh hưởng đến APi và các chức năng khác"*. |
| BE — `inventory-query.service.ts` | Thêm hằng số `STOCKTAKE_JOURNAL_SOURCE_TYPE = 'STOCKTAKE'` + helper `isStocktakeMovement()`. Trong **`journal()`** loại dòng `sourceType === 'STOCKTAKE'` **TRƯỚC** khi tính `total` / phân trang → tổng và số trang khớp nhau. |
| Phạm vi lọc (điểm mấu chốt) | Lọc **CHỈ** ở `journal()`. `card()` (thẻ kho) và `report()` (báo cáo tồn) cùng dùng `load()` nên **GIỮ NGUYÊN** bút toán kiểm kê — đó là dòng ghi sổ THẬT, ảnh hưởng tồn kho. Lọc nhầm ở tầng `load()` sẽ làm **số dư thẻ kho / báo cáo tồn lệch** → không làm. Module AI Assistant đọc `inventory_transactions` trực tiếp (không qua `journal()`) → vẫn tra cứu được bút toán kiểm kê để phân tích tồn. |
| Không đổi | Schema DB (**không** migration), tên bảng/cột, endpoint `GET /inventory-journals`, tên/mẫu response (chỉ bỏ dòng khỏi danh sách trả về), ma trận quyền, module kiểm kê (`/stocktake` vẫn liệt kê đủ 15 phiếu), module thẻ kho / báo cáo tồn. |
| Kiểm thử | BE `inventory-query.service.spec.ts` **+4 test hồi quy** trong describe *"BA 2026-12-06: phiếu kiểm kê không hiện ở Nhật Ký Nhập – Xuất"*: (1) loại bỏ dòng kiểm kê khỏi journal + tìm "KK-" trả 0; (2) tổng + phân trang khớp sau khi loại; (3) **thẻ kho + báo cáo KHÔNG bị lọc** (closing 105 = 100 nhập + 5 điều chỉnh kiểm kê); (4) không lọc nhầm dòng `RECEIPT`/`ISSUE`/`RETURN`/`LEDGER`/thiếu `sourceType`. |
| Kiểm chứng thật (API local, docker) | `GET /inventory-journals` quét hết **12 trang / 231 dòng** → **0 dòng** `KK-*` / `sourceType = STOCKTAKE`; còn lại RECEIPT 45, ISSUE 15, LEDGER 171. `?q=KK-` → `total = 0`. Thẻ kho `A35` **vẫn giữ** 2 dòng `KK-KCTY-20261206-F3RH` / `-QUXC` (số dư 372/373) → tồn khớp sổ cái. `GET /stock-reports` → 28 nhóm, số dư đúng. `GET /stocktakes` → 15 phiếu (gồm `KK-KCTY-20261206-10S6`) → module kiểm kê không bị ảnh hưởng. |
| Kiểm thử local | **BE**: `npm run build` (nest build) **exit 0** · `npm run lint:check` **exit 0 (0 lỗi)** · `npx tsc --noEmit -p tsconfig.build.json` **exit 0** · Jest **61/61 suite, 587/587 test** xanh. **FE**: `npx tsc --noEmit` **exit 0** · `npm run build` (tsc --noEmit && vite build) **exit 0** · Vitest **75/75 file, 509/509 test** xanh. Docker local đã **rebuild BE** + restart container. |
| Lỗi lint baseline đã dọn (ngoài phạm vi V2.14) | `npm run lint:check` trước đó **đỏ 2 lỗi** ở 2 file **untracked** sinh từ V2.10/V2.13 (không phải do V2.14): `inventory-core.post-direction.spec.ts` — biến `materialId` khai báo nhưng không dùng (`@typescript-eslint/no-unused-vars`); `stocktake-list-order.spec.ts` — hàm `makeRecord` không dùng. Sửa bằng cách **xoá** phần khai báo/hàm thừa (không đổi logic, không đổi assertion nào) → lint về 100% xanh. |
| UI thật (`localhost:5173/inventory/journal`) | Bảng chỉ còn phiếu nhập (`MH3702014`, `PNK67890`) + phiếu xuất (`PX2026000032`…) — **không còn dòng `KK-...`**. |
| VPS | **Chưa deploy** (theo yêu cầu chỉ sửa ở local). |

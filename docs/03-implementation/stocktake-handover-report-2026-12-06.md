# BÁO CÁO BÀN GIAO — Sửa chức năng Kiểm kê kho (Stocktake)

**Ngày:** 06/12/2026 · **Phạm vi:** V1–V4 + V2.8–V2.14 · **Trạng thái:** ✅ Hoàn tất, đã kiểm chứng thật trên Docker local

---

## 1. BÁO CÁO CHẨN ĐOÁN (trước khi sửa)

| # | Vấn đề | Nguyên nhân gốc (tệp:dòng) | Ảnh hưởng |
|---|--------|------------------------------|-----------|
| **V1.1** | Mở thẳng `/stocktake/count`, `/stocktake/discrepancies` không có dữ liệu | `frontend/src/features/stocktake/Stocktake.tsx` — `loadData` chỉ đọc `?batch=` từ URL; không có thì `selectedDoc = null` → bảng trống, mất state sau F5 | 3 màn con "chết" khi F5 / deep-link / bookmark |
| **V1.2** | Cột "Tồn Asia" hiện 0, "Lệch so với Asia" ra +190/+200 | `Stocktake.tsx` render `formatViQty(item.asia)` với `asia` mặc định 0; `asiaDifference = counted - asia` → sinh lệch giả khi chưa tải file | Báo cáo chênh lệch sai, quyết định duyệt sai |
| **V2.1** | Đợt đã duyệt vẫn sửa được số thực kiểm | `backend/src/modules/stocktake/stocktake.service.ts` — `recordCounts` chỉ chặn `ALREADY_COUNTED`, không kiểm tra `status`; `submit`/`cancel` cũng vậy | Vi phạm BR-020 (kỳ đã chốt không được sửa) |
| **V2.2** | Chỉ cột "Ghi chú" hiện "Đã chốt", ô Thực kiểm/Nguyên nhân vẫn nhập | `Stocktake.tsx` — `disabled` chỉ phụ thuộc `access.canCount`, không tính `status` của đợt | Người dùng vẫn sửa được dữ liệu đã chốt |
| **V3.1** | Duyệt xong tồn vẫn 200 dù thực kiểm 190 | `stocktake.service.ts` `approve()` chỉ `UPDATE stock_take_notes SET status='APPROVED'` — không gọi `InventoryCoreService` | Tồn không bao giờ cập nhật; BR-010 vi phạm |
| **V3.2** | Không có audit log cho duyệt kiểm kê | `stocktake.service.ts` — không có lời gọi `auditLog.create` cho `approve` | Mất dấu vết BR-011 |
| **V4** | Vẫn xuất được 200 khi thực kiểm 190 | Hệ quả trực tiếp của V3 (tồn chưa giảm) | Sai lệch tồn thực tế |
| **V2.8** | KTT/Giám đốc không thấy nút "Gửi duyệt" ở bước 3 | `Stocktake.tsx` — nút "Gửi duyệt" có điều kiện `&& !access.canAdjust`. KTT có cả `manage` và `approve` → `canAdjust = true` → nút bị ẩn → không có đường gửi duyệt → "Duyệt chênh lệch" mãi không bật. Badge lại hiện "Chờ giải trình" cho mọi đợt chưa duyệt | Đợt mới tạo bị kẹt `IN_PROGRESS` với 0 đường đi tiếp; người dùng tưởng chức năng hỏng |
| **V2.9** | Phải bấm "Gửi duyệt" xong quay lại tab khác mới duyệt được | BE `approve()` chỉ nhận `status = 'PENDING_APPROVAL'`; FE disable nút khi `status !== 'PENDING_APPROVAL'`; sau khi submit phải đợi `refreshActive` cập nhật state | 2 lần bấm rời rạc, không logic — đúng lỗi BA báo |
| **V2.10** | Đợt kiểm kê vừa tạo nằm **dưới** đợt cũ trong danh sách `/stocktake` | BE `list()` sắp `stockTakeDate desc, id asc` → các đợt **cùng ngày** bị xếp theo UUID (ngẫu nhiên). **KHÔNG** dùng `stockTakeNumber`: mã do FE sinh `KK-<KHO>-<YYYYMMDD>-<base36(Date.now())>` nhưng collation `en_US.utf8` của Postgres xếp theo **locale** (chữ/số xen kẽ) KHÔNG theo thứ tự số — đã kiểm chứng trực tiếp: `'KK-KCTY-20261206-RS' > 'KK-KCTY-20261206-3UW'` dù `3UW` tạo sau | Đợt mới rơi xuống dưới → kế toán tưởng đợt không tạo được |
| **V2.11** | Sau "Lưu kết quả kiểm kê" phải tự bấm bước phía trên để sang bước 3 | `Stocktake.tsx` — không có lối điều hướng sau khi lưu thành công | Kế toán lạc giữa 3 tab |
| **V2.12** | Duyệt xong không có phản hồi rõ; nút "Duyệt chênh lệch" vẫn bấm lại được | Toast `message.success` của antd tự ẩn sau 3s, góc trên phải, dễ bị bỏ sót; nút không đổi trạng thái sau duyệt | Kế toán không biết đã chốt hay chưa → bấm lại lần 2 |
| **V2.13** | Duyệt đợt có **CẢ** dòng chênh lệch tăng VÀ giảm → lỗi **409 INVENTORY_SOURCE_ALREADY_POSTED**, không duyệt được | `InventoryCoreService.post()` tìm bản ghi idempotency bằng `where: { sourceType, sourceId }` **KHÔNG lọc theo chiều**. Phiếu kiểm kê ghi bút toán theo DẤU delta (`postInbound`→'IN' / `postOutbound`→'OUT') nhưng CÙNG `sourceId` = id phiếu → lần thứ hai thấy bản ghi lần đầu, `samePosting` lệch số dòng → 409 | **Không duyệt được** đợt có cả tăng lẫn giảm |
| **V2.14** | Phiếu kiểm kê (`KK-...`) hiện ở Nhật Ký Nhập – Xuất `/inventory/journal` | `backend/src/modules/inventory-journal/prisma-inventory-query.source.ts` lấy **toàn bộ** dòng `inventory_transactions`, gồm cả `source_type = 'STOCKTAKE_ADJUSTMENT'` (map ra `sourceType = 'STOCKTAKE'`); không có điều kiện loại trừ | Kế toán tưởng nhập/xuất ảo (số `+1`, `-100506.385` thực chất là **chênh lệch đối chiếu**) |

---

## 2. TỆP ĐÃ ĐỔI

### Backend

| Tệp | Lý do (1 dòng) |
|-----|----------------|
| `inventory-core/interfaces/inventory-posting.interface.ts` | Thêm `'STOCKTAKE_ADJUSTMENT'` vào `InventorySourceType` (TS union, không cần migration) |
| `inventory-core/inventory-core.service.ts` | Cho phép `STOCKTAKE_ADJUSTMENT` trong `postInbound`/`postOutbound`; **V2.13**: lọc idempotency theo `transactionType: direction` |
| `stocktake/stocktake.service.ts` | Lõi V2+V3+V2.9: khoá đợt (`STOCKTAKE_LOCKED`), `FOR UPDATE` trên 4 mutation, ghi bút toán điều chỉnh theo delta trong `approve()`, ghi `audit_logs`, cho phép duyệt thẳng `IN_PROGRESS`; **V2.10**: sort `createdAt desc, id asc` |
| `stocktake/stocktake.controller.ts` | Cập nhật Swagger: 409 (`STOCKTAKE_LOCKED`/`INSUFFICIENT_STOCK`) + nêu rõ duyệt ghi sổ |
| `inventory-journal/prisma-inventory-query.source.ts` | Join `stock_take_notes` (LEFT JOIN) → `documentNumber = stock_take_number`, `sourceType = 'STOCKTAKE'` |
| `inventory-journal/inventory-query.service.ts` | **V2.14**: hằng số `STOCKTAKE_JOURNAL_SOURCE_TYPE` + `isStocktakeMovement()`; `journal()` loại dòng `STOCKTAKE` **trước** khi tính `total`/phân trang |
| `ai-assistant/tools/adapters/prisma-inventory.adapter.ts` | Chuyển query ledger sang SQL `$queryRaw` để join `stock_take_notes` cho báo cáo AI |
| `prisma/schema.prisma` | **V2.10**: thêm `StockTakeNote.createdAt` (`@default(now())`) |
| `stocktake/stocktake-approve-adjustment.spec.ts` (mới) | 13 unit test: delta ±, idempotent, lock, rollback `INSUFFICIENT_STOCK`, RBAC |
| `stocktake/stocktake-direct-approve.spec.ts` (mới) | 9 unit test cho V2.9 (duyệt thẳng `IN_PROGRESS`) |
| `stocktake/stocktake-list-order.spec.ts` (mới) | **V2.10**: 5 unit test cho thứ tự danh sách (`createdAt desc, id asc`, không sort theo mã) |
| `inventory-core/inventory-core.post-direction.spec.ts` (mới) | **V2.13**: 5 unit test cho lọc idempotency theo chiều `IN`/`OUT` |
| `stocktake/stocktake.service.spec.ts` | Test cũ "approve rejects approval before pending" đổi `IN_PROGRESS` → `CANCELLED` (vì `IN_PROGRESS` nay hợp lệ) |
| `inventory-journal/inventory-query.service.spec.ts` | **V2.14**: +4 test hồi quy (loại khỏi journal, tìm "KK-" trả 0, tổng/phân trang khớp, **thẻ kho/báo cáo KHÔNG bị lọc**) |
| `test/stocktake.e2e-spec.ts` | Cập nhật e2e theo quyết định mới (duyệt có đổi tồn) |
| `test/stocktake-outbound-regression.e2e-spec.ts` (mới) | 2 e2e V4: duyệt→xuất 200 bị 409, xuất 190 thành công |

### Migration

| Mã | Nội dung | Tính chất |
|----|----------|-----------|
| `20261206190000_stocktake_created_at` | **V2.10**: thêm cột `stock_take_notes.created_at` — ① `ADD COLUMN` nullable → ② backfill cho đợt cũ bằng `stock_take_date` (rải theo `row_number()` × 1ms để giữ thứ tự ổn định) → ③ `SET DEFAULT CURRENT_TIMESTAMP` + `SET NOT NULL` → ④ index `(created_at DESC)` | **Additive** — chỉ thêm cột, không xoá/sửa cột cũ, không đổi hợp đồng API (cột không nằm trong response DTO) |

> Ngoài ra **KHÔNG** có migration cho `source_type`: cột `inventory_transactions.source_type` là `String @db.VarChar(30)` — không phải enum Postgres. `'STOCKTAKE_ADJUSTMENT'` chỉ là chuỗi mới → an toàn tuyệt đối, không đụng 20 migration cũ.

### Frontend

| Tệp | Lý do |
|------|-------|
| `features/stocktake/Stocktake.tsx` | V1 (tự tìm đợt + `?batch=`), V2 (`docLocked` + badge "Đã chốt"), V3 (`notifyInventoryChanged`), V2.8 (gỡ `!access.canAdjust` + badge theo trạng thái thật), V2.9 (`canApproveSelected` + `approveDoc` tự submit), **V2.10** (sort `createdAt`), **V2.11** (nút "Đến bước kế tiếp"), **V2.12** (nút duyệt làm mờ) |
| `features/stocktake/ApproveResultNotice.tsx` (mới) | **V2.12**: bảng thông báo duyệt — giữa màn hình, thanh đếm ngược, **tự đóng sau 20s**, nút ✕ + "Đã hiểu" |
| `features/stocktake/stocktaketypes.ts` | `CountItem.asia` / `DifferenceItem.asia`: `number` → `number \| null` (null = chưa có file) |
| `features/stocktake/Stocktake.css` | Thêm `.st-muted` (xám + italic) cho "Chưa có file" |
| `features/stocktake/stocktakeApi.ts` | Message tiếng Việt cho `STOCKTAKE_LOCKED` / `STOCKTAKE_NOT_PENDING` / `STOCKTAKE_ALREADY_APPROVED` / `INSUFFICIENT_STOCK` |
| `features/stocktake/CreateStocktakeModal.tsx` | Sửa chữ còn nói ngược: "Kiểm kê không làm thay đổi tồn kho" → chữ đúng quyết định mới |
| `features/stocktake/stocktakeAccess.test.ts` | Bổ sung test mapping lỗi mới |
| `features/stocktake/stocktakeApproveButton.test.ts` (mới) | 9 test: V2.8 (nút Gửi duyệt + badge) + V2.9 (duyệt thẳng `IN_PROGRESS`) |
| `features/stocktake/stocktakeAsiaAndLock.test.ts` (mới) | 31 test: `asia = null` → "Chưa có file", disable khi khoá |
| `features/stocktake/stocktakeUxOrdering.test.ts` (mới) | **V2.10–V2.12**: 14 test (sort đợt mới lên đầu + nút "Đến bước kế tiếp" + trạng thái nút duyệt) |
| `features/stocktake/ApproveResultNotice.test.tsx` (mới) | **V2.12**: 7 test (tự đóng đúng 20_000ms, có nút ✕ + "Đã hiểu") |
| `features/outbound-voucher/OutboundManagement.tsx` + `outboundVoucherApi.ts` + 2 test file | Banner "Tồn kho không đủ cho vật tư" (việc trước) |
| `src/styles.css` | Style cho banner tồn kho không đủ (đồng bộ theme, không banner xấu) |

### Docs / QA

| Tệp | Lý do |
|------|-------|
| `docs/03-implementation/phase2-e2e-connection.md` | Section 17 (V2.8 + V2.9) + **Section 18 (V2.14)** |
| `docs/01-business/confirmed-business-rules.md` | Quy tắc V2.10 → V2.14 (mỗi phiên 1 dòng, kèm kiểm chứng) |
| `docs/02-design/backend/inventory-core-design.md` | Mục **"Phạm vi hiển thị bút toán kiểm kê (2026-12-06)"** — bảng phân tầng để không ai lọc nhầm ở tầng `load()` |
| `qa/test-plan/stocktake-source-notes.md` | `STOCKTAKE_NOT_EDITABLE` → `STOCKTAKE_LOCKED`; mô tả bút toán + `STOCKTAKE_APPROVE` audit |
| `qa/test-plan/uat-ktth-plan.md` + `uat-ktth-source-notes.md` | K9 / Kiểm kê theo nghiệp vụ mới |

---

## 3. MÃ LỖI MỚI & CHỖ BỔ SUNG `sourceType`

| Mã lỗi | HTTP | Ý nghĩa |
|---------|------|---------|
| `STOCKTAKE_LOCKED` | 409 | Đợt đã gửi duyệt / đã duyệt / đã hủy → khoá ô nhập |
| `STOCKTAKE_ALREADY_APPROVED` | 409 | Đợt đã duyệt → không hủy được (lập đợt mới) |
| `STOCKTAKE_NOT_PENDING` | 409 | Đã tồn tại sẵn (dùng cho duyệt đợt chưa gửi duyệt / duyệt lần 2) |

### Chỗ đã bổ sung `sourceType = 'STOCKTAKE_ADJUSTMENT'`

| Tệp | Hướng |
|------|-------|
| `inventory-core/inventory-posting.interface.ts` | Thêm vào `InventorySourceType` |
| `inventory-core/inventory-core.service.ts` | `postInbound` (delta > 0) + `postOutbound` (delta < 0) |
| `stocktake/stocktake.service.ts` | `approve()` — `sourceType` + `sourceId` = `stockTakeId` + `sourceLineKey` = `detailId` |
| `inventory-journal/prisma-inventory-query.source.ts` | `sourceType = 'STOCKTAKE'`, `documentNumber = stock_take_number` |
| `ai-assistant/tools/adapters/prisma-inventory.adapter.ts` | Báo cáo AI join `stock_take_notes` |

> `INVENTORY_QUERY_POLICY` **không** cần sửa: policy map hướng theo `operationType` (`RECEIPT`/`ISSUE`) và `transaction_type` vẫn là `IN`/`OUT`. `inventory_transactions.source_type` **không có FK** → truy vết phiếu gốc qua `sourceType` + `sourceId` (đúng quyết định "no-fk").

---

## 4. BẢNG CHẨN ĐOÁN → SỬA

| Vấn đề | Cách sửa |
|--------|----------|
| **V1.1** | Tự tìm đợt `IN_PROGRESS`/gần nhất khi thiếu `?batch=` → `history.replaceState` |
| **V1.2** | `asia: number \| null`; `null` → `<span class="st-muted">Chưa có file</span>` |
| **V2.1** | Thêm `STOCKTAKE_LOCKED` (409) + `SELECT … FOR UPDATE` trước khi đọc trạng thái |
| **V2.2** | `docLocked` (`status ∉ {IN_PROGRESS, PENDING_APPROVAL}`) → disable count/reason/note, ẩn-disable Lưu/Gửi duyệt/Duyệt/Hủy, badge "Đã chốt" thống nhất |
| **V3.1** | Trong cùng transaction: `delta = actualQuantity − systemQuantity`; `delta>0` → `postInbound`, `delta<0` → `postOutbound` |
| **V3.2** | `writeAudit(tx, actor, 'STOCKTAKE_APPROVE', …, {adjustedInboundLines, adjustedOutboundLines})` |
| **V4** | Đã đạt: xuất 200 → 409 `INSUFFICIENT_STOCK`; xuất 190 → OK |
| **V2.8** | Gỡ `&& !access.canAdjust` khỏi nút "Gửi duyệt"; badge theo trạng thái thật (`IN_PROGRESS`→"Đang kiểm kê", `PENDING_APPROVAL`→"Chờ duyệt", `APPROVED`→"Đã chốt", `CANCELLED`→"Đã hủy") |
| **V2.9** | BE `approve()` nhận thêm `IN_PROGRESS` → tự `PENDING_APPROVAL` (kèm audit `STOCKTAKE_SUBMIT`) rồi `APPROVED` (audit `STOCKTAKE_APPROVE`), cùng 1 transaction. FE: nút "Duyệt chênh lệch" bật khi `IN_PROGRESS` **hoặc** `PENDING_APPROVAL`; `approveDoc()` gọi submit trước rồi approve (lớp an toàn cho FE cũ). Ràng buộc giữ nguyên: đếm đủ 100% + đủ lý do |
| **V2.10** | Migration additive `20261206190000_stocktake_created_at` (thêm cột `created_at` + backfill + index); BE `list()` sắp `orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]`. **KHÔNG** sort theo `stockTakeNumber` (collation locale không theo thứ tự số) |
| **V2.11** | Sau khi lưu thành công → hiện nút **"Đến bước kế tiếp"** → `navigate('/stocktake/discrepancies?batch=<id>')`. Chỉ hiện trong phiên hiện tại (`justSaved`), **không** gọi thêm API |
| **V2.12** | Component `ApproveResultNotice.tsx`: bảng thông báo giữa màn hình, thanh đếm ngược, **tự đóng 20s**, nút ✕ + "Đã hiểu"; nút "Duyệt chênh lệch" → `disabled` + `opacity: 0.55` + nhãn "Đã duyệt" |
| **V2.13** | `InventoryCoreService.post()` lọc `existing` theo `transactionType: direction` → mỗi chiều là 1 posting riêng. **An toàn**: mỗi dòng chi tiết chỉ có 1 delta nên chỉ thuộc 1 chiều → ràng buộc unique `(source_type, source_id, source_line_key)` nguyên vẹn; **không** đổi `sourceId` nên truy vết `LEFT JOIN stock_take_notes` vẫn đúng |
| **V2.14** | BE `InventoryQueryService.journal()` lọc `sourceType === 'STOCKTAKE'` **trước** khi tính `total`/phân trang. **Phạm vi chỉ ở `journal()`** — `card()` (thẻ kho) + `report()` (báo cáo tồn) cùng dùng `load()` nên **GIỮ NGUYÊN** bút toán kiểm kê (lọc ở `load()` sẽ làm lệch số dư) |

**Bất biến sổ cái giữ nguyên:** mọi thay đổi tồn đều đi qua `InventoryCoreService`; `pg_advisory_xact_lock` theo `sourceType:sourceId` giữ nguyên; `uq_inventory_transactions_source_line` chặn ghi trùng; cập nhật `inventories` có điều kiện chống tồn âm (delta âm → 409 `INSUFFICIENT_STOCK`, rollback toàn bộ).

---

## 5. KẾT QUẢ CHẠY KIỂM THỬ

| Hạng mục | Trước | Sau | Kết quả |
|----------|-------|-----|---------|
| BE unit (Jest) | 58 suite / 563 test | **61 suite / 587 test** | ✅ **587/587 pass** |
| BE e2e (PostgreSQL) | 8 suite / 135 test | 8 suite (1 loại) | ✅ **128/128 pass** (loại `auth-acceptance` — lỗi có sẵn, xem §7) |
| FE (Vitest) | 73 file / 485 test | **75 file / 509 test** | ✅ **509/509 pass** |
| `tsc --noEmit` BE (`tsconfig.build.json`) | — | — | ✅ **exit 0** (lỗi TS6059 pre-existing ở `scripts/**` chỉ hiện khi dùng `tsconfig.json`) |
| `tsc --noEmit` FE | — | — | ✅ **exit 0** |
| BE `npm run lint:check` | 2 lỗi baseline | **0 lỗi** | ✅ **exit 0** |
| BE `npm run build` (nest build) | — | — | ✅ **exit 0** |
| FE `npm run build` (vite build) | — | — | ✅ **exit 0** (chỉ warning chunk >500KB, pre-existing) |

> **Ghi chú lint:** `lint:check` lúc đầu đỏ 2 lỗi `@typescript-eslint/no-unused-vars` ở 2 file untracked sinh từ V2.10/V2.13 (không do V2.14): `inventory-core.post-direction.spec.ts` (biến `materialId`) + `stocktake-list-order.spec.ts` (hàm `makeRecord`) → đã **xoá phần thừa**, **không** đổi logic/assertion nào.

### Kiểm chứng thật trên Docker local (code mới đã rebuild)

| Kịch bản | Kết quả |
|----------|---------|
| Mở thẳng `/stocktake/count` `/stocktake/discrepancies` | ✅ tự tìm đợt + chèn `?batch=` |
| Mở `/stocktake/asia` | ✅ "Chưa có file đối chiếu" (không còn +190/+200 giả) |
| Đợt đã duyệt: ô nhập + nút | ✅ disabled, badge "Đã chốt" |
| `PATCH /counts`, `POST /submit` trên đợt đã duyệt | ✅ 409 `STOCKTAKE_LOCKED` |
| `POST /cancel` trên đợt đã duyệt | ✅ 409 `STOCKTAKE_ALREADY_APPROVED` |
| V3: tạo đợt (sổ 213) → đếm 190 → duyệt | ✅ tồn A4K 213 → 190 (delta −23 ghi bút toán XUẤT) |
| Nhật ký sau duyệt (thời điểm V3) | ✅ 1 dòng OUT 23.000, `sourceType = STOCKTAKE`, truy ngược được chứng từ gốc |
| Duyệt lần 2 | ✅ 409 `STOCKTAKE_NOT_PENDING`, tồn vẫn 190 |
| V4: sau duyệt, xuất 200 | ✅ 409 `INSUFFICIENT_STOCK` — "Tồn kho không đủ cho vật tư A4K" |
| V4: sau duyệt, xuất 190 | ✅ 200 OK, tồn 190 → 0 |
| V2.9: `POST /approve` KHÔNG gọi submit trước | ✅ 200, `status = APPROVED` |
| V2.9: audit log | ✅ đủ 4 dòng: CREATE → COUNT → SUBMIT → APPROVE |
| V2.9: bút toán điều chỉnh | ✅ `STOCKTAKE_ADJUSTMENT` / OUT / 10.000, `source_id` = id phiếu |
| V2.9: tồn A100 kho KCTY | ✅ 28.500 → 18.500 (khớp số thực kiểm) |
| V2.9: duyệt lần 2 | ✅ 409 `STOCKTAKE_NOT_PENDING`, tồn không đổi |
| V2.9: đợt chưa đếm đủ | ✅ 409 `STOCKTAKE_INCOMPLETE` |
| V2.9: đợt thiếu lý do | ✅ 409 `DISCREPANCY_REASON_REQUIRED` (kèm mã VT A100) |
| **V2.10**: đợt mới tạo lên đầu danh sách | ✅ `KK-KCTY-20261206-10S6` (tạo 11:47) hiện dòng đầu |
| **V2.11**: sau "Lưu kết quả kiểm kê" | ✅ hiện nút "Đến bước kế tiếp" → đúng `/stocktake/discrepancies?batch=876f514f-...` |
| **V2.12**: duyệt đợt `KK-KCTY-20261206-10S6` | ✅ bảng thông báo "3 dòng chênh lệch (2 dòng tăng, 1 dòng giảm)", nút đổi "Đã duyệt" + disabled + opacity 0.55 |
| **V2.13**: duyệt đợt `KK-KCTY-20261206-10S6` | ✅ APPROVED, bút toán ghi đúng 3 dòng (IN: X7 +929, X2M +107; OUT: A200 −100506.393) |
| **V2.14**: `GET /inventory-journals` quét hết 12 trang / 231 dòng | ✅ **0 dòng** `KK-*`/`STOCKTAKE` (còn RECEIPT 45, ISSUE 15, LEDGER 171) |
| **V2.14**: `GET /inventory-journals?q=KK-` | ✅ `total = 0` |
| **V2.14**: thẻ kho `A35` | ✅ **vẫn giữ** 2 dòng `KK-KCTY-20261206-F3RH` / `-QUXC` (số dư 372/373) → tồn khớp sổ cái |
| **V2.14**: `GET /stock-reports` | ✅ 28 nhóm, số dư đúng |
| **V2.14**: `GET /stocktakes` | ✅ 15 phiếu (gồm `KK-KCTY-20261206-10S6`) → module kiểm kê không bị ảnh hưởng |
| **V2.14**: UI `localhost:5173/inventory/journal` | ✅ chỉ còn `MH3702014`, `PNK67890`, `PX2026000032`… — **không còn dòng `KK-...`** |

> Dữ liệu kiểm chứng đã dọn sạch: 4 phiếu `QA-V29*` xoá, 2 dòng `inventory_transactions` test xoá, tồn A100 hoàn tác về 28.500 (ledger khớp `inventories`). 2 dòng ledger `STOCKTAKE_ADJUSTMENT` còn lại thuộc phiếu `KK-KCTY-20261206-E3IA`/`U05C` (APPROVED, hợp lệ) — không xoá.

---

## 6. ĐIỂM CÒN TỒN / CẦN BA XÁC NHẬN

| # | Câu hỏi | Trạng thái |
|---|---------|------------|
| (a) | Delta so với số chụp lúc đếm hay yêu cầu tồn không đổi từ lúc đếm đến lúc duyệt? | ✅ Đang chọn delta theo số chụp lúc tạo đợt. Nếu BA đổi, cần thêm snapshot tồn tại thời điểm đếm (1 cột nullable trên `stock_take_details`) — chưa làm vì cần BA chốt. |
| (b) | Có cho Giám đốc duyệt kiểm kê không? | ✅ Đã cho: `DIRECTOR` có `stocktake:approve` → duyệt thẳng được. |
| (c) | Có cần cơ chế "mở lại đợt" theo mô tả bảng kỳ kho của BA? | ⏳ Chưa làm — hiện đợt đã duyệt chỉ hủy được bằng cách lập đợt mới. BR-020 nói "hoặc mở lại theo quy trình" → cần BA chốt quy trình trước khi làm. |
| (d) | V4 phần tùy chọn (cảnh báo không chặn ở màn lập phiếu xuất khi có đợt kiểm kê đang mở) | ⏳ Đã bỏ qua — cần endpoint mới / sửa module xuất, nằm ngoài phạm vi "không sửa module khác". |
| (e) | **V2.14**: phiếu kiểm kê có nên hiện ở Nhật Ký không? | ✅ Đã chốt theo BA: **KHÔNG** hiện. Lọc chỉ ở `journal()`; thẻ kho + báo cáo tồn giữ nguyên để số dư khớp sổ cái; AI Assistant vẫn phân tích được bút toán kiểm kê. |

---

## 7. LỖI CÓ SẴN (KHÔNG do đợt này) — cần anh quyết định có sửa không

`backend/test/auth-acceptance.e2e-spec.ts` → *"giới hạn tốc độ: vượt ngưỡng 429"*: lần 6 trả **401** thay vì **429**.

**Nguyên nhân:** `LoginThrottleService.countFailures()` khi đếm theo **IP** tìm `LOGIN_SUCCESS` gần nhất **cùng IP**. Trong E2E, mọi request đều từ `127.0.0.1` → một `LOGIN_SUCCESS` của tài khoản khác đã **reset** bộ đếm → không đủ 5 lần fail → không chặn. `trust proxy` cũng vô tác dụng trong E2E vì `main.ts` (nơi set `trust proxy`) không chạy khi test dựng `AppModule` qua `Test.createTestingModule`.

**Đã xác nhận là lỗi có sẵn:** `git stash` toàn bộ thay đổi → test fail y hệt trên code gốc. **Trạng thái:** chưa sửa (ngoài phạm vi module auth).

---

## 8. TRẠNG THÁI TRIỂN KHAI

| Hạng mục | Trạng thái |
|----------|-----------|
| Docker local | ✅ Đã rebuild **BE** (code mới) + restart container; **FE** không cần rebuild vì không đổi FE code cho V2.14. Tất cả container đang chạy. |
| Git | ⏳ **CHƯA** commit/push (theo yêu cầu trước đó). Đang ở branch `feature/recovery-in-place-adjustment`. 3 file spec mới vẫn **untracked** (chưa `git add`). |
| VPS | ⏳ **CHƯA** deploy. |

**Cách kiểm chứng nhanh:**
- `http://localhost:5173/stocktake/discrepancies` → bấm **"Duyệt chênh lệch"** ngay trên đợt đang "Đang kiểm kê" → 1 lần bấm là xong (V2.9).
- `http://localhost:5173/inventory/journal` → **không còn** dòng phiếu kiểm kê (V2.14).
- `http://localhost:5173/inventory` → Thẻ kho **vẫn thấy** dòng `KK-...` với số dư đúng (V2.14).

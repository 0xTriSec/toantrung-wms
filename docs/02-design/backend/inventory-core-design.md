# Inventory Core: posting, movement và balance

> 2026-11-24 (BA): frontend gộp nhật ký thành 1 trang duy nhất `Nhật Ký Nhập - Xuất`
> (`/inventory/journal`); 2 route cũ `/inventory/journal-in` và `/inventory/journal-out`
> chỉ còn là redirect tương thích. Không đổi API/BE/số liệu trong tài liệu này.
>
> 2026-12-06 (BA): bút toán điều chỉnh **kiểm kê** (`source_type = 'STOCKTAKE_ADJUSTMENT'`)
> **KHÔNG** hiển thị ở Nhật Ký Nhập – Xuất — xem mục "Phạm vi hiển thị bút toán kiểm kê" bên dưới.

## Contract

`backend/src/modules/inventory-core/interfaces/inventory-posting.interface.ts` là contract dùng chung cho inbound, outbound và return:

- `postInbound(tx, input)`: ghi tăng kho.
- `postOutbound(tx, input)`: ghi giảm kho; từ chối nếu tồn không đủ.
- `postReturn(tx, input)`: ghi tăng kho từ nguồn trả hàng.
- `getBalance(tx, dimension)` và `assertAvailable(tx, dimension, quantity)`: đọc tồn và kiểm tra khả dụng.

Input bao gồm `sourceType`, `sourceId`, `warehouseId`, ngày giao dịch, actor, công trình và các dòng `materialId`, `lotId`, số lượng decimal dưới dạng chuỗi. ID hoặc mã kho/vật tư/lô/công trình được resolve ở backend. `lineKey` nên là ID dòng chứng từ ổn định; nếu module chưa có ID dòng, Core dùng vị trí dòng trong chứng từ đã khóa.

## Transaction flow

1. Module chứng từ mở transaction và khóa chứng từ/version.
2. Module kiểm tra quyền và catalog trước khi gọi Core.
3. Core xác thực kho, actor, vật tư, lô, công trình và số lượng; lấy advisory transaction lock theo nguồn để serialize lần xác nhận trùng.
4. Core kiểm tra nguồn đã ghi trước đó. Cùng payload là replay idempotent; payload khác trả `409 INVENTORY_SOURCE_ALREADY_POSTED`.
5. Core ghi movement và cập nhật balance trong transaction truyền vào. Outbound dùng conditional SQL update để không thể đưa tồn xuống âm kể cả khi hai phiếu xuất chạy đồng thời.
6. Module chứng từ đánh dấu confirmed và ghi audit trong chính transaction đó. Lỗi bất kỳ làm toàn bộ thao tác rollback.

Core không tự mở transaction/commit. Không chuyển decimal qua `Number`. `InventoryTransaction.transactionType` dùng `IN`, `OUT` hoặc `RETURN`; bảng lưu `sourceType/sourceId/sourceLineKey` và unique index chống duplicate line. `Inventory.batchKey` dùng chuỗi rỗng cho dòng không có lô để unique key áp dụng được cả khi `batchId` null.

## Adapter của module

Repository phải truyền `InventoryTransactionContext` với `context` là Prisma transaction client. Adapter module lấy `InventoryCoreService` từ `InventoryCoreModule` và chỉ map DTO sang posting input; không tự cập nhật `inventories` hoặc `inventory_transactions`.

Inbound voucher có `warehouseId` bắt buộc. Outbound cũng phải xác định kho; không dùng kho mặc định ngầm. Nhóm nghiệp vụ cần chốt warehouse selection/authorization trước khi endpoint production được bật.

Giá vốn/đơn giá chưa thuộc phạm vi đã xác nhận; Core hiện ghi `unitPrice` và `totalAmount` bằng 0. Không dùng các trường này làm báo cáo tài chính cho đến khi có rule giá từ BA/Fast.

## Migration

Migration `20261104000000_inventory_core_posting` backfill khóa nguồn cho movement cũ, thêm unique source-line key và chuẩn hóa các dòng tồn không lô. Nếu dữ liệu tồn có nhiều dòng cùng kho/vật tư/lô null, migration cộng các số dư/counters vào một dòng giữ lại trước khi tạo unique key.

## Tích hợp còn phụ thuộc

- Inbound repository adapter thật phải lưu `warehouseId` và thực hiện khóa/transaction PostgreSQL.
- Outbound voucher module cần gọi `postOutbound` sau khi được duyệt theo nghiệp vụ.
- Warehouse scope trong permission chưa được mô hình hóa; khi nhiều kho có quyền tách biệt, phải kiểm tra quyền kho trước khi post.
- PostgreSQL concurrency/integration verification, migration rehearsal trên bản sao dữ liệu và CI là điều kiện trước khi bật production.

## Giai đoạn 2: sửa và hủy phiếu xuất (P0.1)

`goods_issue_notes.version` là khóa lạc quan cho vòng đời phiếu xuất:

| Thao tác | Điều kiện | Khi từ chối |
|----------|-----------|------------|
| `PUT /outbound-vouchers/:id` | `status = DRAFT` và `version` khớp phiên bản client đọc | `OUTBOUND_NOT_DRAFT` (đã duyệt) · `OUTBOUND_CHANGED` (đã bị sửa) |
| `POST /outbound-vouchers/:id/cancel` | `status ∈ {DRAFT, APPROVED}` và chưa có movement `OUTBOUND_VOUCHER` | `OUTBOUND_ALREADY_POSTED` (đã ghi sổ) · `OUTBOUND_CHANGED` |

Quy tắc bất di bất dịch:

- Phiếu đã `CONFIRMED` **không hủy trực tiếp** — đã làm thay đổi tồn, phải qua phiếu điều chỉnh/nhập lại.
- Lý do hủy bắt buộc (≥ 5 ký tự) và lưu vào `cancelReason`.
- `version` tăng 1 ở **mọi** lần đổi trạng thái (sửa, hủy, duyệt, xác nhận) để client luôn biết mình đang xem phiên bản nào.
- Dòng phiếu được khoá `SELECT ... FOR UPDATE` xuyên suốt transaction.

Số phiếu sinh ở server từ sequence PostgreSQL `next_goods_issue_number()` (`PX` + năm + 6 chữ số), không do client khai báo, để bảo đảm duy nhất kể cả khi tạo đồng thời.


## Nhật ký nhập – xuất GĐ2: nối API thật `GET /api/v1/inventory-journals`

- Frontend `InventoryJournalPage.tsx` gọi `journalApi.ts` tới `GET /api/v1/inventory-journals` khi tài khoản có `journal:view`.
- Tham số gửi lên: `from`, `to`, `warehouseCode`, `materialCode`, `lotCode`, `projectCode`, `stockType`, `operationType`, `page`, `pageSize` (20 dòng/trang).
- Backend chỉ trả dòng đã ghi sổ (`status = POSTED`), sắp xếp theo ngày chứng từ và `sequence`, phân trang ở service.
- Khi API lỗi 503/403/401 hoặc chưa cấu hình `INVENTORY_QUERY_POLICY`, giao diện tự rơi về dữ liệu mẫu và hiện cảnh báo tiếng Việt, không chặn thao tác lọc.
- Bộ lọc trên giao diện luôn giữ mọi lựa chọn ở trạng thái chọn được (kể cả khi rơi về dữ liệu mẫu): không disable option theo dữ liệu mẫu, để con trỏ chuột luôn đi qua hết danh sách. Mỗi lựa chọn hiển thị kèm số dòng sẽ khớp để người dùng biết trước khi chọn; số đếm tính theo dữ liệu mẫu, khi có nguồn thật thì số 0 được hiển thị cho lựa chọn chưa có phát sinh.
- Khi bộ lọc không khớp dòng nào, bảng hiển thị thông báo nêu rõ tiêu chí đang lọc thay vì để trống im lặng.
- Nút `Xóa lọc` hiển thị trạng thái nổi bật (nền đỏ) khi đang có ít nhất một tiêu chí lọc, và trở về nền trắng khi không còn tiêu chí nào.
- Cột trạng thái: dữ liệu trực tiếp hiện nhãn trạng thái vòng đời của PHIẾU GỐC (xem mục dưới); dữ liệu mẫu hiện `—`. Chi tiết dòng trực tiếp hiện `performedById` rút gọn, `lotCode`, `partnerCode`, `spctCode` từ nguồn sổ cái.
- Song duyệt lệnh xuất (GĐ1–GĐ2): cả `GENERAL_ACCOUNTANT` và `DIRECTOR` đều có `outbound:approve`; người duyệt phải khác người tạo (`doc.createdById !== actor.id`).

## Nhật ký nhập – xuất GĐ2: cột "Trạng thái" đồng bộ với phiếu gốc (2026-11-27)

Yêu cầu BA: cột "Trạng thái" của `/inventory/journal` trước đây hiện nhãn chung `Đã ghi sổ` cho mọi dòng; nay phải phản ánh đúng trạng thái vòng đời của phiếu gốc, khớp với hai màn hình nguồn:

| Màn hình nguồn | Nhãn |
|------------------|------|
| Bảng kê phiếu nhập (`/inbound-voucher`) | Nháp · NCC đã nhận đơn · Chờ kiểm nhận · Đã ghi nhận · Hoàn thành · Đã hủy |
| Danh sách phiếu xuất (`/outbound`) | Nháp · Đã duyệt · Hoàn thành · Đã hủy |

### Nguyên tắc an toàn

- **Additive, không phá vỡ contract.** Trường `status` của sổ cái vẫn giữ nguyên `POSTED` (tương thích dashboard, thẻ kho, báo cáo). Hai trường mới được **thêm** vào mỗi movement: `sourceStatus` và `sourceConfirmedBy`.
- **Không đổi schema, không đổi API, không ghi thêm bút toán.** Trạng thái phiếu chỉ được ĐỌC từ bảng gốc (`goods_receipt_notes.status`, `goods_issue_notes.status`, `material_returns.status`) qua các `LEFT JOIN` đã có sẵn trong snapshot sổ cái. Không chèn bút toán cho phiếu nháp → quy tắc kế toán `tồn đầu + nhập − xuất = tồn cuối` giữ nguyên 100%.
- **Nguồn sự thật duy nhất ở FE:** `frontend/src/features/inventory/journalStatus.ts` (`resolveJournalStatusDisplay`). Hàm thuần, không gọi mạng, không side-effect, luôn trả về nhãn hợp lệ (không ném lỗi).
- **Bỏ tra cứu O(n²).** Trước đây `InventoryJournalPage` dò lại `apiItems?.find(...)` theo `documentNumber + materialCode` để gắn trạng thái — dễ gán nhầm trạng thái khi 1 phiếu nhiều dòng cùng vật tư. Nay mỗi record mang thẳng `movement: JournalMovement` từ `toApiRecord`.

### Ánh xạ trạng thái

Backend `prisma-inventory-query.source.ts` chiếu:

```sql
CASE WHEN t.receipt_id IS NOT NULL THEN r.status
     WHEN t.issue_id   IS NOT NULL THEN g.status
     WHEN t.return_id  IS NOT NULL THEN mr.status
     ELSE NULL END AS "sourceStatus",
r.confirmed_by_id AS "sourceConfirmedBy"
```

`sourceType` phân loại nguồn: `RECEIPT` / `ISSUE` / `RETURN` / `LEDGER`.

**Phiếu nhập (`RECEIPT`)** — mirror đúng `resolveApiLineDisplayStatus` của Bảng kê phiếu nhập:

| `sourceStatus` | Nhãn | Tone |
|----------------|------|------|
| `CANCELLED` | Đã hủy | red |
| `CONFIRMED` + có mã lô + có người xác nhận | Hoàn thành | green |
| `CONFIRMED` còn lại | Đã ghi nhận | blue |
| `ORDERED` | NCC đã nhận đơn | blue |
| `DELIVERING` | Chờ kiểm nhận | orange |

> **BA 2026-11-30:** nhãn `Chờ kiểm nhận` GIỮ NGUYÊN (đồng bộ 3 màn hình); riêng hành động trên Bảng kê phiếu nhập đổi từ "Kiểm nhận" (mở màn hình đếm số lượng) thành **"Xác nhận"** — bấm 1 lần gọi `POST /inbound-vouchers/:id/confirm` → `CONFIRMED`, ghi tồn ngay, không bắt điền số lượng. Không đổi API/schema/nhãn trạng thái.
| `DRAFT` / `PENDING` | Nháp | gray |

**Phiếu xuất (`ISSUE`)** — mirror đúng `STATUS` của `OutboundList.tsx`:

| `sourceStatus` | Nhãn | Tone |
|----------------|------|------|
| `APPROVED` | Đã duyệt | blue |
| `CONFIRMED` / `COMPLETED` | Hoàn thành | green |
| `CANCELLED` | Đã hủy | red |
| `DRAFT` / `PENDING` | Nháp | gray |

**Không gắn phiếu gốc (`LEDGER`, `sourceStatus = null`)** — tồn đầu kỳ, import Excel legacy: hiện nhãn trung tính `Đã ghi sổ` (tone gray, `fallback = true`). **Không bịa** trạng thái phiếu cho dòng không có phiếu.

### Đồng bộ realtime

`InventoryJournalPage` dùng `subscribeInventoryChanged` (`inventoryRealtime.ts`): `BroadcastChannel('wms-inbound-lifecycle')` + window event `wms-inbound-changed`/`wms-outbound-changed` + poll 10s + nghe `focus`/`visibilitychange`. Các điểm gọi `notifyInventoryChanged()`:

- Nhập: `InboundVoucherListPage` (chuyển `ORDERED`, **xác nhận nhập kho từ `DELIVERING`** BA 2026-11-30, hủy phiếu), `InboundVoucherFormPage` (tạo + xác nhận), `PurchaseOrderFormPage` (gửi đơn NCC → `ORDERED`), `GoodsReceivingCheckPage` (trả về nháp, xác nhận nhập kho — route cũ vẫn giữ nhưng không còn luồng mặc định), `SupplierPortalPage` (NCC giao hàng → `DELIVERING`).
- Xuất: `OutboundManagement` (tạo/sửa nháp, duyệt, xác nhận, hủy) → `'outbound-changed'`.

Việc thêm `notifyInventoryChanged` cho các điểm chuyển trạng thái chỉ là **broadcast sự kiện nội bộ**, không đụng API/nghiệp vụ — giúp nhật ký tự tươi trong ~0ms thay vì chờ poll 10s.

### Kiểm thử

- `frontend/src/features/inventory/journalStatus.test.ts` — unit test đủ 6 nhánh nhập, 4 nhánh xuất, fallback, giá trị legacy và dữ liệu lỗi.
- `frontend/src/features/inventory/JournalStatusColumn.test.tsx` — integration test render `InventoryJournalPage`, xác nhận đủ 6 nhãn nhập, 4 nhãn xuất, dòng không gắn phiếu không hiện `Đã ghi sổ`, và modal chi tiết hiện trạng thái động.
- `backend/src/modules/inventory-journal/prisma-inventory-query.source.spec.ts` — assert SQL chiếu `sourceStatus`, `sourceConfirmedBy` và giữ nguyên `'POSTED'::text AS status`.

## Phạm vi hiển thị bút toán kiểm kê (2026-12-06)

BA phản ánh: `/inventory/journal` (Nhật Ký Nhập – Xuất) hiện dòng **phiếu kiểm kê** (`KK-KCTY-...`) với số lượng `+1` / `-100506.385` → kế toán tưởng là giao dịch nhập/xuất thật, trong khi đó là **chênh lệch đối chiếu tồn kho**.

### Nguyên tắc

Nhật Ký Nhập – Xuất là bảng kê theo **DÒNG PHIẾU** (mỗi dòng = 1 phiếu nhập / phiếu xuất / phiếu thu hồi). Phiếu kiểm kê là **thẻ đối chiếu tồn kho** → không thuộc phạm vi Nhật Ký. Cơ sở kỹ thuật: `InventoryCoreService.postInbound/postOutbound` ghi bút toán kiểm kê với `sourceType = 'STOCKTAKE_ADJUSTMENT'`, adapter ánh xạ thành `sourceType = 'STOCKTAKE'` trong `InventoryMovement`.

### Phạm vi lọc (điểm mấu chốt)

| Tầng | Hành vi | Lý do |
|---|---|---|
| `InventoryQueryService.journal()` | **LOẠI** dòng `sourceType === 'STOCKTAKE'` (trước khi tính `total`/phân trang → tổng + số trang khớp) | Nhật Ký là bảng kê dòng phiếu nhập/xuất/thu hồi |
| `InventoryQueryService.card()` — thẻ kho | **GIỮ** | Bút toán kiểm kê là dòng ghi sổ **thật** → ảnh hưởng tồn; loại bỏ sẽ làm số dư lệch |
| `InventoryQueryService.report()` — báo cáo tồn | **GIỮ** | Cùng lý do: số dư phải khớp sổ cái |
| `card()` / `report()` / `journal()` — cùng dùng `load()` | `load()` **KHÔNG** lọc | Lọc ở tầng này sẽ làm lệch số dư thẻ kho + báo cáo |
| AI Assistant (`prisma-inventory.adapter.ts`) | **GIỮ** | Đọc `inventory_transactions` trực tiếp (không qua `journal()`) → vẫn phân tích tồn có bút toán kiểm kê |

Hằng số + helper: `STOCKTAKE_JOURNAL_SOURCE_TYPE = 'STOCKTAKE'` và `isStocktakeMovement()` trong `inventory-query.service.ts`.

### Không đổi

Schema DB (không migration) · tên bảng/cột · endpoint `GET /inventory-journals` · tên/mẫu response (chỉ bỏ dòng khỏi danh sách trả về) · ma trận quyền · module kiểm kê (`/stocktake` vẫn liệt kê đủ phiếu) · module thẻ kho / báo cáo tồn.

### Kiểm thử

`backend/src/modules/inventory-journal/inventory-query.service.spec.ts` — describe *"BA 2026-12-06: phiếu kiểm kê không hiện ở Nhật Ký Nhập – Xuất"* (4 case): loại khỏi journal + tìm "KK-" trả 0; tổng/phân trang khớp; **thẻ kho + báo cáo KHÔNG bị lọc** (closing 105 = 100 nhập + 5 điều chỉnh); không lọc nhầm `RECEIPT`/`ISSUE`/`RETURN`/`LEDGER`/thiếu `sourceType`.

### Kiểm chứng thật (docker local)

`GET /inventory-journals` quét hết 12 trang / 231 dòng → **0** dòng `KK-*`/`STOCKTAKE` (còn RECEIPT 45, ISSUE 15, LEDGER 171); `?q=KK-` → `total = 0`. Thẻ kho `A35` **vẫn giữ** 2 dòng `KK-KCTY-20261206-F3RH` / `-QUXC` (số dư 372/373). `GET /stock-reports` → 28 nhóm, số dư đúng. `GET /stocktakes` → 15 phiếu. UI `localhost:5173/inventory/journal` chỉ còn phiếu nhập `MH3702014`/`PNK67890` + phiếu xuất `PX2026000032`…

## Danh sách phiếu xuất kho: thứ tự cột bảng (2026-11-28)

BA yêu cầu sắp xếp lại thứ tự cột của trang **Danh sách phiếu xuất kho** (`/outbound`) — chỉ đổi **vị trí**, không đổi giá trị hiển thị:

| # | Tiêu đề | Nguồn dữ liệu |
|---|---------|---------------|
| 1 | NGÀY CT | `voucher.date` (định dạng `dd/MM/yyyy`) |
| 2 | SỐ CT | `voucher.code` (BE sinh `PX{YYYY}{seq}`) |
| 3 | MÃ LÔ | `item.batchId` (`null` → `—`) |
| 4 | MÃ VT | `item.materialCode` |
| 5 | TÊN VẬT TƯ | `item.materialName` |
| 6 | SỐ LƯỢNG | `number(item.quantity)` + `item.unit` |
| 7 | KHO | `voucher.warehouse` |
| 8 | MÃ CÔNG TRÌNH | `voucher.projectCode` |
| 9 | ĐỐI TƯỢNG NHẬN | `voucher.receiver` |
| 10 | TRẠNG THÁI | badge `STATUS[voucher.status]` |
| 11 | THAO TÁC | Xem / Sửa / Duyệt / Xác nhận / Hủy |

Nguyên tắc an toàn:

- **Chỉ đổi thứ tự** — không đổi nội dung ô, không đổi API, không đổi BE, không đổi dữ liệu.
- Số cột không đổi → `colSpan={11}` của dòng "Không tìm thấy dữ liệu phù hợp" giữ nguyên.
- Bộ lọc tìm kiếm vẫn quét đủ `code`, `receiver`, `projectCode`, `materialCode`, `materialName`, `batchId`, `warehouse` → không ảnh hưởng tìm kiếm.
- **Bảng kê phiếu nhập** (`ReceiptTable.tsx`) có cấu trúc cột khác (`ĐỐI TƯỢNG NHẬP`, `LOẠI NHẬP`, `NGƯỜI XÁC NHẬN`) → không bị đụng. Các trang Kiểm kê, Nhật ký, Thẻ kho cũng không đổi.
- Màu nhóm tiêu đề (`styles.css`, `thead th:nth-child(...)`) cập nhật theo thứ tự mới.

### Kiểm thử

- `frontend/src/features/outbound-voucher/outboundColumnOrder.test.tsx` — render THẬT `OutboundList`: assert `<thead>` đúng 11 tiêu đề theo thứ tự BA; assert dữ liệu `<tbody>` khớp **từng cột** (không chỉ kiểm tra header); assert mã lô rỗng hiện `—` đúng cột MÃ LÔ và không làm lệch MÃ VT.

## Giám đốc TỪ CHỐI phiếu xuất + thông báo nội bộ (2026-11-28)

BA yêu cầu: Kế toán tổng hợp tạo phiếu xuất thì **Giám đốc thấy realtime**; thêm nút **Từ chối** (kèm lý do bắt buộc) cho Giám đốc — Giám đốc **vẫn duyệt được**; khi từ chối → thông báo realtime tới **chuông** của Kế toán tổng hợp **và** Kế toán kho kèm lý do; sự kiện ghi ở **Nhật ký hoạt động** và có **bộ lọc "Từ chối"**.

### Vòng đời phiếu xuất sau thay đổi

| Trạng thái | Nhãn UI | Nguồn sự thật | Ghi sổ tồn kho? |
|------------|---------|----------------|----------------|
| `DRAFT` | Nháp | phiếu mới / vừa sửa | Không |
| `APPROVED` | Đã duyệt | đã duyệt, chờ ghi sổ | Không |
| `CONFIRMED` | Hoàn thành | đã ghi sổ | **Có** |
| `CANCELLED` | Đã hủy | hủy trước khi ghi sổ | Không |
| `REJECTED` | **Đã từ chối** | Giám đốc từ chối (mới) | Không |

Chuyển tiếp hợp lệ: `DRAFT → APPROVED → CONFIRMED`, `DRAFT/APPROVED → CANCELLED`, `DRAFT → REJECTED`. Phiếu `REJECTED` **không** đi tiếp được (duyệt/xác nhận/hủy đều trả 409 theo trạng thái).

### Nguyên tắc an toàn

- **Không đụng tồn kho.** Phiếu bị từ chối vẫn là `DRAFT` về mặt kế toán → **không** ghi bút toán, **không** gọi Inventory Core, quy tắc `tồn đầu + nhập − xuất = tồn cuối` giữ nguyên 100%.
- **Phòng thủ 2 lớp.** `@RequirePermissions('outbound:reject')` ở controller **và** `actor.role === 'DIRECTOR'` trong service (phòng trường hợp ma trận quyền bị sửa tay ngoài seed).
- **Chặn ghi đè.** Khóa lạc quan `version` (đọc → ghi, `version = version + 1`); sai version → 409 `OUTBOUND_CHANGED`.
- **Lý do bắt buộc.** 5..500 ký tự, phải có ký tự không trắng → không có phiếu từ chối mà không giải thích được.
- **Fail-safe hai tầng.** Lỗi ghi `audit_logs` và lỗi ghi `internal_notifications` đều bị bắt; nghiệp vụ từ chối vẫn giữ (người dùng vẫn xem được lý do ở Nhật ký hoạt động).
- **Không lộ thông báo người khác.** Mọi truy vấn thông báo gắn điều kiện `recipientId = tôi HOẶC recipientRole = vai trò của tôi`; `actorId` không nằm trong điều kiện nhận → Giám đốc không tự thấy thông báo của chính mình.

### Điểm dễ sai đã xử lý (rút ra từ kiểm chứng thật)

| Vấn đề | Nguyên nhân | Cách xử lý |
|---------|------------|------------|
| Thông báo không bao giờ được ghi, **không có lỗi nào hiện ra** | `import type { InternalNotificationService }` → metadata `design:paramtypes` là `Function` → `@Optional()` khiến `notifier` luôn `undefined`; lỗi bị nuốt nên im lặng | Import **giá trị** (bỏ `type`); `notifier` là tham số **bắt buộc** (không `@Optional()`), đặt trước tham số optional; ghi thông báo bằng **client `tx` của cùng transaction** |
| Mọi request chuông trả 403 | Controller không khai báo quyền → `PermissionsGuard` chặn trước khi tới service | Dùng `@AuthenticatedOnly()`; phạm vi nhận do **service** lọc theo id/vai trò |

### Bảng & API liên quan

| Mục | Nội dung |
|---|---|
| Cột DB | `goods_issue_notes.rejected_reason` (TEXT, nullable) |
| Bảng DB | `internal_notifications` (`type`, `title`, `body`, `entity`, `entity_id`, `reason`, `actor_id`, `recipient_id`, `recipient_role`, `status`, `read_at`, `created_at`) + 3 index |
| API từ chối | `POST /api/v1/outbound-vouchers/:id/reject` → `{ rejectReason, version }` |
| API thông báo | `GET /api/v1/internal-notifications`, `PATCH /api/v1/internal-notifications/:id/read`, `PATCH /api/v1/internal-notifications/read-all` |
| Audit | `AuditLog.action = 'OUTBOUND_REJECT'`, `entity = 'outbound-voucher'`, `detail = { before, after, reason }` |
| Quyền | `outbound:reject` — chỉ `DIRECTOR` (tổng 22 quyền) |

## Giám đốc XÁC NHẬN phiếu xuất đã duyệt (2026-11-28, lần 2)

BA yêu cầu: *"Giám đốc đã có quyền duyệt, nhưng vẫn có thể bấm xác nhận như kế toán tổng hợp được chứ? Tại sao giám đốc duyệt rồi nhưng cần bên kế toán bấm xác nhận nữa?"*

Trước đây vai trò `DIRECTOR` chỉ có `outbound:approve` + `outbound:reject`. Hệ quả: Giám đốc duyệt xong, phiếu rơi vào `APPROVED` và **phải chờ** KTT/KHO bấm "Xác nhận" mới ghi sổ tồn kho — vòng nghiệp vụ bị đứt ở giữa.

### Thay đổi

| Mục | Nội dung |
|---|---|
| Quyền | Thêm `outbound:confirm` cho `DIRECTOR` → Giám đốc **duyệt và xác nhận độc lập**, giống hệt KTT. KTT/KHO **vẫn** xác nhận được phiếu do Giám đốc duyệt (song duyệt, không loại trừ ai) → **không đổi luồng cũ**. |
| Seed | `backend/prisma/seed.ts` → `MATRIX['DIRECTOR']` thêm `'outbound:confirm'`. |
| Migration | `20261128010000_director_outbound_confirm` — **chỉ** thêm 1 dòng `role_permissions` (idempotent, `WHERE NOT EXISTS`). Không đổi schema, không đổi bảng nào khác. |
| Policy | `OutboundApprovalPolicy.canConfirm()` **không đổi** — vẫn yêu cầu `status === 'APPROVED'`, `approvedById` là KTT **hoặc** Giám đốc có `outbound:approve`, `approvalDigest` khớp nội dung. |
| Endpoint | `POST /api/v1/outbound-vouchers/:id/confirm` — vẫn gate `@RequirePermissions('outbound:confirm')`; đã idempotent (`status === 'CONFIRMED'` → trả nguyên trạng thái, **không** `postOutbound` lần 2). |
| Frontend | `OutboundList.tsx` — nút "Xác nhận" hiện khi có `outbound:confirm` && `status === 'APPROVED'`. `auditLogdata.ts` — dòng `outbound-confirm`: nhãn *"Xác nhận xuất kho theo phiếu (KTT / KHO / Giám đốc)"*, `boardOfDirectors: true`. |

### "Bấm 2 lần duyệt mới được" — gốc rễ & cách sửa

Lỗi **không** nằm ở một chỗ mà là chuỗi 3 nguyên nhân:

| # | Nguyên nhân | Sửa |
|---|---|---|
| 1 | BE `approve()` **không idempotent** → bấm lần 2 trên phiếu đã do chính mình duyệt → 409 `OUTBOUND_NOT_DRAFT` | Trả về nguyên trạng thái nếu `status === 'APPROVED' && approvedById === actor.id`; **không** ghi audit lại |
| 2 | FE `loadVouchers()` **bỏ qua âm thầm** yêu cầu tải lại khi request đang chạy (`if (loadingRef.current) return;`) → danh sách giữ trạng thái cũ → nút "Duyệt" vẫn còn | Helper `frontend/src/features/notifications/reloadQueue.ts` (`createReloadQueue`): yêu cầu mới **được giu lại**, chạy lại **ngay** khi request đang chạy xong; nhiều yêu cầu chen nhau chỉ chạy lại **1 lần** |
| 3 | Nút hành động **không disabled** → double-click gửi 2 request | Prop `busyId`; nút "Duyệt"/"Xác nhận" disabled khi `busyId === voucher.id` (nhãn "Đang duyệt…"/"Đang xác nhận…") |

Bổ sung: **optimistic update** (`patchVoucherStatus` trong `OutboundManagement.tsx`) — đổi trạng thái trong state ngay khi API trả về → nút biến mất tức thì.

## Tối ưu giao diện "dựt dựt" (2026-11-28)

Sau UAT, phản hồi là giao diện "dựt dựt" ở cả hai vai trò Giám đốc và Kế toán tổng hợp (kể cả chuông). Nguyên nhân **không** phải realtime chậm hay độ trễ mạng, mà là **re-render thừa**.

### Nguyên nhân gốc

| # | Nguyên nhân | Hệ quả |
|---|---|---|
| 1 | Poll nền gọi `setState` **vô điều kiện** với mảng/object **mới** mỗi lần (API luôn trả object mới, kể cả khi nội dung y hệt) | React so sánh tham chiếu → khác → re-render toàn bộ cây component (Header → NotificationBell → bảng phiếu xuất ~11 cột × N dòng × 4-5 nút) → trình duyệt vẽ lại DOM → giao diện nháy |
| 2 | `focus` / `visibilitychange` bắn liên tục, **không debounce** | Khi chuyển tab → một loạt request dồn dập → BE trả 429 → trang nháy giữa các lần tải |
| 3 | `loadVouchers()` bật/tắt `loading` **mỗi lần poll** | Bảng bị thay bằng màn hình "Đang tải dữ liệu phiếu xuất…" rồi mới vẽ lại → nhấp nháy rõ |
| 4 | `OutboundList` không memo | Mỗi lần render cha kéo theo vẽ lại toàn bộ bảng |

### Cơ chế sửa

`frontend/src/features/notifications/polling.ts` — tiện ích dùng chung cho mọi luồng "gần realtime":

- `sameArray(a, b)` — so sánh tham chiếu từng phần tử.
- `sameRecords(a, b)` — so sánh **nội dung** record phẳng (đúng thứ API cần vì object luôn mới).
- `useStablePolling(enabled, fetcher, onData, options)`:
  - chỉ poll khi `document.visibilityState === 'visible'` (tab ẩn thì không tải vô ích);
  - `focus`/`visibilitychange` **debounce** (mặc định 800ms) → gom nhiều sự kiện thành một lần gọi;
  - **bỏ qua request đang chạy** (`inFlightRef`) → không dồn request, không 429;
  - trả về hàm `refresh` có **identity ổn định** → dùng trong `useEffect` không tạo vòng lặp.

Áp dụng:

| Nơi | Thay đổi |
|---|---|
| `useInternalNotifications.ts` | `useStablePolling` + `sameRecords`; `setNotifications`/`setUnreadCount` chỉ chạy khi nội dung khác; cờ `pending` cho `subscribeInventoryChanged` |
| `useSecurityAlerts.ts` | Cùng pattern (chuông cảnh báo an ninh) |
| `useResetNotifications.ts` | Cùng pattern (chuông quên mật khẩu) |
| `OutboundManagement.tsx` | `loading` chỉ hiện ở **lần tải đầu**; `setRawVouchers` chỉ chạy khi `sameVoucherRows()` (so sánh id/status/version/lý do/số dòng/số lượng) khác; poll qua `useStablePolling` (15s, debounce 800ms) |
| `OutboundList.tsx` | Bọc `memo` + so sánh props **theo nội dung** |
| `NotificationBell.tsx` | Badge số thông báo tách thành `BellBadge` bọc `memo` → có thông báo mới chỉ badge vẽ lại |
| `InventoryPage.tsx` | **Bổ sung lần 2 (2026-11-28)** — trang này dùng `setInterval(bump, 10000)` + bật/tắt spinner mỗi lần poll + `setState` vô điều kiện → tái hiện đúng lỗi dựt. Sửa: poll qua `useStablePolling` (10s); `loadedOnceRef` tách lần tải đầu (có spinner) vs đồng bộ nền (không spinner); `sameStockRows()` + `sameMap()` để chỉ `setState` khi nội dung thực sự khác |
| `InventoryJournalPage.tsx` | **Bổ sung lần 2 (2026-11-28)** — cùng nguyên nhân; sửa: `useStablePolling` (10s) + `loadedOnceRef` + `sameJournalItems()` |
| `InboundVoucherListPage.tsx` | **Bổ sung lần 3 (2026-11-28)** — bảng kê phiếu nhập còn `setInterval(refreshReceipts, 5000)` + `focus`/`visibilitychange` **không debounce** + `setApiVouchers`/`setSavedRows` **vô điều kiện** → dựt. Sửa: `useStablePolling` (5s, debounce 800ms, chỉ khi tab hiển thị) + `sameVoucherList()` / `sameReceiptRows()` chỉ `setState` khi nội dung thực sự khác |
| `SupplierPortalPage.tsx` | **Bổ sung lần 3 (2026-11-28)** — cổng NCC còn `setInterval(poll, 5000)` + `focus`/`visibilitychange` không debounce + `setSummary`/`setItems`/`setTotal` vô điều kiện → dựt. Sửa: `useStablePolling` (5s, debounce 800ms) + `sameSummary()` / `sameSupplierOrders()` + so sánh `total`/`page` bằng giá trị |

### Nguyên tắc bất biến

> **Realtime vẫn hoạt động y như cũ** (poll + `BroadcastChannel`) — người dùng vẫn thấy dữ liệu mới đúng lúc. Thay đổi chỉ nằm ở **cách lấy** và **khi nào cập nhật state**: không bao giờ `setState` khi dữ liệu không đổi.

### Kiểm chứng

- `MutationObserver` trên `<tbody>` của `/outbound`: **0 DOM mutation trong 40s** (2+ chu kỳ poll 15s) ở cả Giám đốc và KTT, trong khi `performance.getEntriesByType('resource')` xác nhận poll **vẫn chạy** đúng chu kỳ. Khi có phiếu mới thật → đúng **1** mutation.
- Test `frontend/src/features/notifications/polling.test.ts` (12/12) bảo vệ hàng rào `sameArray`/`sameRecords`.
- **Không đổi** endpoint, **không đổi** payload, **không đổi** nghiệp vụ.
- **Bổ sung lần 2 (2026-11-28)** — đo trên `document.body` 28–35s: `/outbound` **0 mutation**, `/inventory` **0 mutation** (trước **6**), `/inventory/journal` **1 mutation** (trước **9**). Test mới `frontend/src/features/notifications/reloadQueue.test.ts` (4/4).
- **Bổ sung lần 3 (2026-11-28)** — quét toàn bộ FE (`rg "setInterval\("`): chỉ còn `polling.ts` (bên trong `useStablePolling`) — tức **không còn trang nào** tự poll bằng `setInterval` + `focus` không debounce. Đo `MutationObserver` 25s: `/inbound-voucher` **0 mutation**, `/supplier-orders` **0 mutation**. Test mới `frontend/src/features/pollingJitter.test.tsx` (**2/2**).

### Lỗi kí tự tiếng Việt — không phải lỗi code

Dữ liệu `S? lu?ng xu?t vu?t qu? bi?n b?n ki?m k?…` trên chuông và `/audit-log` do **script kiểm thử CLI bằng PowerShell** (`tmp-e2e-reject.ps1`) ghi thẳng vào DB: `Invoke-RestMethod` mặc định gửi **ANSI/Windows-1252**, không phải UTF-8 → chuỗi tiếng Việt bị thay bằng `?` **trước khi** tới BE.

- BE trả `Content-Type: application/json; charset=utf-8`; PostgreSQL dùng `UTF8` / `client_encoding = UTF8`; `axios` gửi UTF-8 → **stack đúng**.
- Kiểm chứng: cùng payload, ép UTF-8 (`[System.Text.Encoding]::UTF8.GetBytes($json)`) → lý do lưu và hiển thị **hoàn hảo**; không ép → đúng triệu chứng lỗi.
- Đã dọn sạch dữ liệu test gây nhiễu (`PX2026000018`–`PX2026000021` + thông báo + audit log liên quan).
- **Bài học vận hành**: mọi script CLI ghi dữ liệu tiếng Việt phải ép UTF-8, không dùng để tạo dữ liệu demo mà không kiểm tra encoding.

### "Tự động từ chối" — hệ thống không có logic tự động

Đã rà soát toàn hệ thống: backend **không** có `@Cron`/`@Interval`/`@Timeout`/`ScheduleModule`; `OutboundVoucherService.reject()` **chỉ** được gọi từ `POST /outbound-vouchers/:id/reject`; FE `confirmReject()` **chỉ** chạy khi Giám đốc bấm "Xác nhận từ chối" trong modal. Các phiếu bị từ chối "tự nhiên" trong UAT là do **script CLI kiểm thử** tạo ra, không phải hành vi hệ thống. Chi tiết chuỗi bảo vệ 4 lớp xem [`authorization-matrix.md`](../authorization-matrix.md) → *Luồng từ chối phiếu xuất — LUÔN thủ công*.

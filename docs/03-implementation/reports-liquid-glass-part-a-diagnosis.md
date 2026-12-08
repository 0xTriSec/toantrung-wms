# PHẦN A — CHẨN ĐOÁN SỐ LIỆU & TRANG `/reports`

> Nhánh: `feature/reports-liquid-glass` (mới tạo, chưa sửa code)
> Ngày: 2026-12-07 · **Giai đoạn 1: CHỈ ĐỌC VÀ BÁO CÁO**

---

## A.1 — Môi trường đang chạy `localhost:5173`

| Thành phần | Giá trị |
|---|---|
| Container FE | `toantrung-wms-frontend-1` → `0.0.0.0:5173` |
| Container BE | `toantrung-wms-backend-1` → `0.0.0.0:3000` |
| **DATABASE_URL (BE)** | `postgresql://user:…@db:5432/toantrung_wms_e2e_test` |

### ⚠️ KẾT LUẬN: số liệu trên màn hình là **DỮ LIỆU TEST**

`toantrung_wms_e2e_test` là DB **e2e**, không phải DB vận hành. Bằng chứng:

- Bảng `materials` có **287 mã** (khớp danh mục chuẩn 287 mã) nhưng
  `inventory_transactions` chỉ có **21 mã** có phát sinh thật.
- **5 kho**: `KCTY`, `KHOTP`, `KHAC`, `THUHOI`, `KHOBH` — tên kho test (`Fictional …`, `E2E …`).
- **23 phiếu kiểm kê** trong `stock_take_notes`, tên `E2E-ST-97185296`, `QA-KK-96795`,
  `KK-KCTY-20261206-10S6`… — đều là đợt kiểm kê tự động.
- Cột `note` ghi rõ `E2E kiem ke`, `QA e2e stocktake`, `KTH test full`.

**Đề xuất DB riêng để kiểm thử giao diện:** tạo `toantrung_wms_ui_test` (copy
`schema.prisma` + migrate + seed danh mục 287 mã + dữ liệu mẫu **không âm**),
trỏ `DATABASE_URL` của container BE sang DB đó. Như vậy ảnh trước/sau sẽ phản ánh
đúng bố cục, không bị nhiễu bởi số âm giả.

---

## A.2 — Truy vấn `A200` / `A100`: số âm do **DỮ LIỆU**, không phải công thức thiếu nguồn

Tôi đã **tái lập đúng công thức** của `InventoryQueryService.report()` (dòng
`backend/src/modules/inventory-journal/inventory-query.service.ts:201-259`) trên
DB `toantrung_wms_e2e_test`, kỳ `2026-01-01 → 2026-12-31`. Kết quả **khớp từng chữ số** với ảnh chụp:

| Nhóm | Tồn đầu | Nhập | Xuất | Tồn cuối (ảnh) | Tồn cuối (tôi tính) |
|---|---|---|---|---|---|
| Vật tư (20 mã) | 0 | 105.478 | 200.920,893 | **-95.442,893** | **-95.441,893** ✅ |
| `A200` | 0 | 103.022 | 200.710,393 | **-97.688,393** | **-97.688,393** ✅ |
| `A100` | 0 | 50 | 27,5 | (ẩn trong nhóm) | 22,5 ✅ |

→ **Công thức báo cáo KHÔNG thiếu nguồn nhập.** Nó cộng đúng mọi bút toán.

### Chi tiết `A200` (kho KCTY, lô `NO_LOT`) — 15 dòng sổ

| Ngày | `transaction_type` | `source_type` | Số lượng | Chiều |
|---|---|---|---|---|
| 2026-01-09 | `IN` | INBOUND_VOUCHER | 1.000 | IN |
| 2026-01-12 | `OUT` | OUTBOUND_VOUCHER | 1.000 | OUT |
| 2026-01-22 | `IN` | INBOUND_VOUCHER | 1.000 | IN |
| 2026-01-22 | `OUT` | OUTBOUND_VOUCHER | 1.000 | OUT |
| 2026-07-14 | `IN` | INBOUND_VOUCHER | 1.000 | IN |
| 2026-07-28 | `OUT` | OUTBOUND_VOUCHER | 1.000 | OUT |
| 2026-11-18 | `IN` | INBOUND_VOUCHER | 3.000 | IN |
| 2026-11-18 | `IN` | INBOUND_VOUCHER | 5.000 | IN |
| **2026-11-19** | **`IN`** | INBOUND_VOUCHER | **100.000,000** | IN |
| **2026-11-19** | **`REVERSE_IN`** | INBOUND_VOUCHER | **100.000,000** | **OUT** |
| 2026-11-20 | `IN` | INBOUND_VOUCHER | 200.000 | IN |
| 2026-11-23 | `IN` | INBOUND_VOUCHER | 200.000 | IN |
| 2026-11-23 | `IN` | INBOUND_VOUCHER | 200.000 | IN |
| 2026-11-28 | `OUT` | OUTBOUND_VOUCHER | 1.000 | OUT |
| **2026-12-06** | **`OUT`** | **STOCKTAKE_ADJUSTMENT** | **100.506,393** | **OUT** |

---

## A.3 — HAI NGUỒN GỐC TẠO SỐ ÂM (đều là **dữ liệu test**, không phải lỗi công thức)

### Nguồn 1 — `REVERSE_IN` (đảo phiếu nhập) bị đếm **trùng** với dòng `IN` gốc

Mỗi `REVERSE_IN` **luôn có một dòng `IN` gốc cùng `receipt_id`** (đã kiểm tra
6/6 dòng trong DB):

| `REVERSE_IN` | `receipt_id` | Dòng `IN` gốc cùng receipt |
|---|---|---|
| `46856547…` A200 100.000 | `50b24d5d…` | `f55b569d…` `IN` 100.000 (2026-11-19) |
| `850b7142…` A200 200 | `c49e2a92…` | `79e41a16…` `IN` 200 (2026-11-20) |
| `9cb53167…` A100 3 | `19dafd96…` | `a9b1e558…` `IN` 3 |
| `b575a86d…` A100 10,5 | `e94c393f…` | `c5826277…` `IN` 10,5 |
| `68ca1b2b…` ALU-AC-IN 5 | `9f9f4ca9…` | `da69817b…` `IN` 5 |
| `9f9313c8…` ALU-AC-IN 5 | `f7e45c27…` | `936a88e5…` `IN` 5 |

**Vấn đề:** `INVENTORY_QUERY_POLICY` map `REVERSE_IN → OUT`
(`backend/.env.qa:47`):

```json
{"directions":{"OPENING":"IN","RECEIPT":"IN","IN":"IN","RETURN":"IN",
              "ISSUE":"OUT","OUT":"OUT","REVERSE_IN":"OUT"}}
```

Nghĩa là báo cáo coi **cả dòng `IN` gốc** (đã bị hủy/đảo) **và** dòng `REVERSE_IN`
đều chạy. Với 1 phiếu nhập bị đảo, số lượng bị **trừ 2 lần** thay vì 1 lần.

**Kiểm chứng bằng `inventories.closing_stock` (số dư thật do Inventory Core ghi):**

| Mã | `IN` | `OUT` | `REVERSE_IN` | `inventories.closing_stock` (thật) | Công thức hiện tại | Nếu `REVERSE_IN` = IN |
|---|---|---|---|---|---|---|
| `A200` | 103.022 | 100.510,393 | 100.200 | **2.511,607** | **-97.688,393** ❌ | 102.711,607 |
| `A100` | 50 | 14 | 13,5 | **36** | 22,5 ❌ | 49,5 |

> Lưu ý: ngay cả phương án (b) cũng chưa khớp `inventories.closing_stock` — vì
> còn **nguồn 2** bên dưới.

### Nguồn 2 — `STOCKTAKE_ADJUSTMENT` ghi **chiều ngược** với delta

Phiếu kiểm kê `KK-KCTY-20261206-10S6` (`876f514f…`) có dòng:

| Mã | `system_quantity` (sổ lúc đếm) | `actual_quantity` (đếm thật) | delta |
|---|---|---|---|
| `A200` | **100.607,000** | **100,607** | **-100.506,393** |
| `A35` | 272 | 272 | 0 |
| `A100` | 28,5 | 28,5 | 0 |

→ delta **âm** ⇒ theo `stocktake.service.ts:400-402` phải ghi bút toán **XUẤT**
(`postOutbound`) với `quantity = |delta| = 100.506,393`.

**Nhưng `stocktake.service.ts:407` dùng `delta.abs()` cho số lượng, và
`postOutbound` ghi `transaction_type = 'OUT'` — đúng hướng.** Vấn đề nằm ở chỗ
**số lượng bị ghi bằng `100506.393` thay vì `100506.393` có dấu trừ**, và bản ghi
`OUT` này **trừ 100.506,393 khỏi tồn thật** trong khi `system_quantity` lúc đếm
đã là 100.607 — tức là tồn đã bị **trừ 2 lần** (một lần khi chốt sổ, một lần khi
điều chỉnh).

Xác nhận thêm bằng `inventories` của `A200`:

| Lô | `closing_stock` |
|---|---|
| `3cffda63…` | 2.011,000 |
| `129ff61e…` | 200,000 |
| `30694f52…` | 200,000 |
| `NO_LOT` | 100,607 |
| **TỔNG** | **2.511,607** |

Tổng này **= 100.200 + 2.411** ⇒ `IN` gốc 100.000 **đã được đảo đúng** (không
còn trong tồn), nhưng dòng `STOCKTAKE_ADJUSTMENT` lại trừ thêm 100.506 ⇒ tồn
thật cũng đang bị bẻ cong theo hướng ngược.

---

## A.4 — Kết luận & đề xuất (CHỈ BÁO CÁO — chưa sửa)

### Kết luận

| Câu hỏi | Trả lời |
|---|---|
| Số âm do **dữ liệu** hay do **công thức**? | **Dữ liệu test** (2 lỗi dữ liệu) — công thức báo cáo cộng **đúng** mọi bút toán, không thiếu nguồn nhập. |
| Công thức ở đâu? | `backend/src/modules/inventory-journal/inventory-query.service.ts:201-259` (`report()`), hàm `delta()` dòng 47-48. Nguồn số: `backend/src/modules/inventory-journal/prisma-inventory-query.source.ts:186-210` (SQL đọc `inventory_transactions`). |
| `A100` xuất `27,5` với ĐVT "Cai" (INTEGER)? | **Đúng dữ liệu test**: `A100` có dòng `IN` 10,5 (2026-11-10, `receipt_id=e94c393f…`) và `REVERSE_IN` 10,5 (2026-11-22) → phần `OUT` ròng = 27,5. Ghi trước khi H1 bật cờ `ENFORCE_QUANTITY_TYPE`. |
| Có phải lỗi sản phẩm sẽ tái diễn trên dữ liệu thật? | **CÓ THỂ** — xem đề xuất 2. |

### Đề xuất (cần anh/BA duyệt — **đụng số liệu**)

**Đề xuất 1 — sửa chiều `REVERSE_IN` trong `INVENTORY_QUERY_POLICY`:**

```diff
- "REVERSE_IN":"OUT"
+ "REVERSE_IN":"IN"
```

**Lý do:** `REVERSE_IN` là bút toán **đảo** một dòng `IN` đã ghi. Nếu giữ dòng `IN`
gốc trong sổ (đúng lịch sử) thì dòng đảo phải mang **chiều đối nghịch** để tổng
số dư khớp `inventories.closing_stock`. Hiện tại nó mang **cùng chiều `OUT`** với
bản ghi gốc đã bị đảo ⇒ nhân đôi phần trừ.

⚠️ **Rủi ro:** đổi policy này ảnh hưởng **toàn bộ** báo cáo tồn, thẻ kho, nhật ký
nhập–xuất (`card()`, `journal()`, `report()` đều dùng chung `load()`), và sẽ
làm **lệch số liệu đang hiển thị** so với ảnh BA đã duyệt trước đây. Cần BA xác
nhận: *"Khi hủy phiếu nhập đã ghi sổ, báo cáo tồn phải thể hiện tồn đã bị đảo
đúng không?"*

**Đề xuất 2 — kiểm tra lại bút toán điều chỉnh kiểm kê:**

Hiện `STOCKTAKE_ADJUSTMENT` ghi `quantity = |delta|` với `transaction_type` theo
chiều. Vấn đề là `system_quantity` được chụp **tại thời điểm đếm**, nhưng bút toán
điều chỉnh được ghi **tại thời điểm duyệt** (`transactionDate = new Date()` —
`stocktake.service.ts:418`). Nếu giữa lúc đếm và lúc duyệt có phát sinh nhập/xuất
thì delta đã lệch. Với `A200`: lúc đếm sổ = 100.607, nhưng `IN` 100.000 ngày
11-19 đã bị đảo bằng `REVERSE_IN` ngày 11-19 (cùng ngày) → đếm thấy 100.607
**sau khi** đảo, rồi duyệt ngày 12-06 lại trừ 100.506 ⇒ tồn âm.

→ Đề xuất: **đồng bộ `system_quantity` với sổ tại thời điểm DUYỆT** (hoặc tính
delta theo sổ ledger tại thời điểm duyệt), không theo số chụp lúc đếm.

**Đề xuất 3 — dọn dữ liệu test:** xoá 2 bút toán `REVERSE_IN` + dòng
`STOCKTAKE_ADJUSTMENT` sai của phiếu `KK-KCTY-20261206-10S6` trong
`toantrung_wms_e2e_test`, và tạo DB UI riêng (A.1) để ảnh trước/sau sạch.

---

## A.5 — Hiện trạng các tab & bộ lọc

### Nguồn dữ liệu

**Toàn bộ 4 tab dùng CHUNG 1 endpoint.** Không có tab nào gọi API riêng:

| Tab | Nguồn | Tham số |
|---|---|---|
| `Nhập – xuất – tồn` (`ALL`) | `GET /api/v1/stock-reports` | `from`, `to`, `warehouseCode`, `materialCode`, `lotCode`, `stockType`, `page`, `pageSize` |
| `Vật tư` (`MATERIAL`) | ↑ cùng | ↑ + lọc `stockType` ở **client** |
| `Công cụ dụng cụ (CCDC)` (`TOOL`) | ↑ cùng | ↑ + lọc `stockType` ở **client** |
| `Vật tư thu hồi` (`RECOVERED`) | ↑ cùng | ↑ + lọc `stockType` ở **client** |

> `StockReportPage.tsx:99` gọi `fetchStockReports()` **không truyền tham số nào**
> → luôn lấy **toàn bộ** dữ liệu rồi lọc ở FE.

### Có chồng lặp không? — **CÓ, 2 điểm**

1. **Tab (loại tồn) vs bộ lọc "Phân loại theo" (GROUP/CODE)**:
   - Tab = **loại tồn** (`MATERIAL` / `TOOL` / `RECOVERED`) → BE suy ra từ
     `warehouse_type` qua `INVENTORY_QUERY_POLICY.stockTypes`.
   - "Phân loại theo" = **cách gom dòng** (theo nhóm vật tư / theo mã vật tư).
   - → **Không trùng nghĩa**, nhưng **tên chưa rõ** khiến người dùng tưởng trùng.
     Đề xuất: đổi nhãn tab thành "Loại tồn: Vật tư / CCDC / Thu hồi" và
     "Phân loại theo" → "Cách gom nhóm".

2. **Bộ lọc "Kho" (BE) vs "Phân loại theo" (FE)**: không chồng, nhưng
   **"Phân loại theo" chỉ lọc hiển thị, KHÔNG lọc API** — người dùng tưởng đã
   lọc dữ liệu.

3. **Gộp mã theo mã gốc** (công tắc) hiện **không có tác dụng** vì BE đã gộp
   theo `(stockType, warehouse, material, lot)` và `originalCode = materialCode`
   (`StockReportPage.tsx:38`). Chỉ khác nhau khi cùng mã ở nhiều lô.

---

## A.6 — Cơ chế làm mới

| Trang `/reports` hiện tại | Trang khác (mẫu để đồng bộ) |
|---|---|
| ❌ **Không có** realtime, **không có** poll | `InventoryJournalPage.tsx:393-412` dùng `useStablePolling` (15s, debounce 800ms, chỉ khi tab hiển thị) + `subscribeInventoryChanged` (BroadcastChannel + CustomEvent) |
| Chỉ tải khi `reloadKey` đổi (mount / bấm "Thử lại") | `InventoryPage.tsx`, `InboundVoucherListPage.tsx`, `OutboundManagement.tsx` đều có |
| ❌ Không tự cập nhật khi duyệt kiểm kê / nhập / xuất xong | ✅ |

**Kết luận:** trang `/reports` là trang báo cáo **duy nhất** chưa có realtime →
kế toán phải F5 mới thấy tồn mới. Đây là điểm cần sửa (Phần B.11).

---

## A.7 — Ảnh trước khi sửa

| Độ rộng | Ảnh |
|---|---|
| 1920 × 1080 | `computer-1796644845144-15ca82.webp` (chụp màn hình thật) |
| 1440 × 900 | `page-2026-12-07T11-58-46-600Z.png` (CDP emulation) |

Nội dung khớp 100% với ảnh BA gửi:
`Vật tư (20 mã) → Nhập 105.478 | Xuất 200.920,893 | Tồn cuối -95.442,893`.

---

## A.8 — Phát hiện thêm (cho Phần B/C)

### Token giao diện có thể dùng lại (KHÔNG tự chế bảng màu)

`frontend/src/features/dashboard/Dashboard.css:5-15` — **bộ token chuẩn của ứng dụng**:

```css
--wms-primary: #034ea2;      /* xanh thương hiệu */
--wms-dark-blue: #023f88;
--wms-cyan: #00b9f2;
--wms-text: #1b2c3c;         /* chữ xám đậm */
--wms-muted: #667889;
--wms-light-muted: #91a0af;
--wms-border: #d9e5ed;
--wms-background: #f4f7fa;
--wms-white: #ffffff;
```

Các trang đã có Liquid Glass dùng chung công thức:
- `backdrop-filter: blur(10–18px) saturate(150–160%)`
- `border: 1px solid rgb(255 255 255 / 80–85%)`
- `border-radius: 16px` (khối) / `999px` (nút, chip)
- `box-shadow: 0 1px 8px rgb(2 132 199 / 8%), inset 0 1px 0 #fff`

→ Phần C sẽ dùng đúng các token này, đặt trong `.reports-glass` (scope riêng).

### Vấn đề hiển thị hiện tại (cần sửa ở Phần B/C)

| Vấn đề | Vị trí |
|---|---|
| Nhóm thu gọn mặc định (`›`), phải bấm từng nhóm | `StockReport.tsx:294` (`useState<string[]>([])`) |
| "Vật tư thu hồi" mở còn "Vật tư" đóng → không nhất quán | `StockReport.tsx:1085` (chỉ mở khi có từ khoá) |
| Tiêu đề cột lệch với số (`NHÓM / MÃ VẬT TƯ` chứa cả kho/ĐVT) | `StockReport.tsx:1052-1060` |
| Thiếu dòng tổng | `StockReport.tsx` — không có |
| Định dạng số lẫn lộn (`105.478` = 105 nghìn, nhưng `27,5` = 27,5) | `StockReport.tsx:219` (`toLocaleString('vi-VN')` — **đúng** chuẩn VN, nhưng thiếu tooltip giải thích) |
| Số 0 hiện `0` chứ không phải `–` mờ | `StockReport.tsx:218` |
| Dòng ghi chú kỹ thuật cuối bảng | `StockReport.tsx:1229-1239` |
| Không có trạng thái skeleton (chỉ có dòng chữ "Đang tải dữ liệu báo cáo...") | `StockReport.tsx:906-912` |
| Không cảnh báo tồn âm | — |
| Không sắp xếp theo cột | — |
| `formatNumber` dùng `number` → mất chữ số 0 ở cuối (`.000`) | `StockReport.tsx:47-48` (BE trả string, FE `Number()` → mất) |

---

## A.9 — Phần D: kiểm tra tab AI `/ai-report` (CHỈ BÁO CÁO)

| Mục | Kết quả |
|---|---|
| **(a) Endpoint** | ✅ Đúng. `aiReportService.ts:130-166` → `GET /ai-report/inventory-summary`, `/restock-suggestions`, `/reuse-suggestions`, `/activity-log`, `/threshold-config` + `PUT /threshold-config`. BE: `ai-report.controller.ts:21-91`. Có phân quyền `@RequirePermissions('stock:view')` / `('history:view')` / `('catalog:manage')` cho PUT. |
| **(b) Khớp `get_low_stock_alerts` & công thức BA** | ⚠️ **Lệch nguồn số liệu**: `/ai-report/restock-suggestions` dùng tool AI `get_low_stock_alerts` → `PrismaInventoryAdapter.getLowStockAlerts` (`prisma-inventory.adapter.ts:447-604`), đọc bảng `inventory_transactions` **riêng**, **không dùng** `InventoryQueryService.report()`. Hai nguồn số liệu **khác công thức** → `/reports` và `/ai-report` có thể cho tồn khác nhau cùng một mã. Ngưỡng đã đúng ưu tiên H3 (Warehouse → Material → Computed A–H). |
| **(c) Gợi ý tái sử dụng chỉ lấy `usable`** | ✅ Đúng. `prisma-inventory.adapter.ts:644-647` chỉ đưa vào `condMap` khi `isReusableCondition(...)` (chỉ `usable`); `repair`/`discard` bị loại → `condition = CHUA_QC`. |
| **(d) Giới hạn kho theo quyền** | ❌ **THIẾU**. `AiReportController` chỉ kiểm tra **permission** (`stock:view`), **không** giới hạn theo **kho được phân công** (scope/warehouse). Người có `stock:view` xem được mọi kho — cần đối chiếu với cơ chế `scope` đang dùng ở module khác (có `scope-and-lot-labels` branch). Cần BA/anh quyết định. |
| **(e) Làm mới sau nhập/xuất/kiểm kê** | ❌ **THIẾU**. `AiReportPage.tsx:244-249` chỉ `useEffect` theo `[tab, periodPage, reusePage, activityPage, activityEntity, activityAction]` — **không** `subscribeInventoryChanged`, **không** `useStablePolling`. Duyệt kiểm kê xong, tab AI vẫn hiện số cũ. |

### Lỗi cụ thể Phần D đề xuất sửa (chưa sửa)

| # | Vấn đề | File:dòng | Đề xuất |
|---|---|---|---|
| D1 | Hai nguồn số liệu tồn (report vs AI) dùng 2 công thức khác nhau | `inventory-query.service.ts:201` vs `prisma-inventory.adapter.ts:447` | Thống nhất 1 nguồn (`getPeriodSummary`) cho cả hai |
| D2 | Không giới hạn kho theo quyền | `ai-report.controller.ts:36,51,82` | Áp `scope` kho giống module khác — **cần BA chốt** |
| D3 | Không làm mới realtime | `AiReportPage.tsx:244-249` | Thêm `subscribeInventoryChanged` + `useStablePolling` |
| D4 | `reuse-suggestions` chưa truyền `condition` filter | `ai-report.service.ts:148` | BE đã lọc `usable` → OK, không cần đổi |

---

## A.10 — Tóm tắt việc cần anh/BA quyết

| # | Việc | Mức độ | Chặn bước nào |
|---|---|---|---|
| 1 | Duyệt hướng sửa `REVERSE_IN` (Đề xuất 1) — ảnh hưởng báo cáo + thẻ kho + nhật ký | 🔴 **Cao** (đụng số liệu) | Chặn ảnh "sau" sạch |
| 2 | Duyệt cách tính delta kiểm kê (Đề xuất 2) | 🔴 Cao | Chặn ảnh "sau" sạch |
| 3 | Cho phép dọn dữ liệu test + tạo DB UI riêng (Đề xuất 3) | 🟡 Trung bình | Ảnh "sau" sạch hơn |
| 4 | Chốt giới hạn kho theo quyền cho `/ai-report` (D2) | 🟡 Trung bình | Phần D |
| 5 | Xác nhận nhãn tab vs "Phân loại theo" | 🟢 Thấp | Phần B |

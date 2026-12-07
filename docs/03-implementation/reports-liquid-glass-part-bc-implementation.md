# PHẦN B + C — THIẾT KẾ LẠI BẢNG `/reports` (CHỈ FRONTEND)

> Nhánh: `feature/reports-liquid-glass`
> Ngày: 2026-12-07 · **Giai đoạn 2: đã code + đã build + đã kiểm chứng**
> Phạm vi: **CHỈ frontend**. Không sửa sổ cái, không sửa dữ liệu, không đổi API.

---

## B.0 — Tóm tắt

| Hạng mục | Trạng thái |
|---|---|
| Part B — Bảng (nhóm mở sẵn, toggle, sticky, tabular, badge âm, realtime) | ✅ xong |
| Part C — Liquid Glass (badge đỏ, dòng nhóm, thanh cảnh báo, header dính) | ✅ xong |
| Sửa số âm ở tầng `INVENTORY_QUERY_POLICY` | ⛔ **CHƯA LÀM** — tách riêng, chờ duyệt (mục B.5) |
| Test | ✅ 16 test mới (`StockReport.partBC.test.tsx`), toàn bộ FE **79 file / 557 test** xanh |
| Build | ✅ `tsc --noEmit && vite build` xanh · ✅ Docker `frontend` đã rebuild & recreate |

### 🔴 Phát hiện quan trọng ngoài phạm vi yêu cầu (đã sửa)

Khi làm Phần B, phát hiện **2 lỗi số liệu trong frontend đang chạy** — chúng
làm cho bảng hiển thị **SAI** so với sổ cái. Cả hai đã được sửa trong phạm vi
Phần B (chỉ FE, không đụng API):

**Lỗi 1 — Cộng dồn bằng `+` trên CHUỖI → nối chuỗi.**
Bản đang chạy map `inbound: e.inbound` (chuỗi của BE) rồi cộng `existing.inbound += e.inbound`.
Với chuỗi, `+=` là **nối**, không phải cộng:
`"100611.000" + "44.000"` → `"100611.00044.000"`.
Hậu quả: nhóm "Vật tư" hiện **NHẬP = `105.478`** thay vì `100.655`,
**XUẤT = `200.920,893`** thay vì `200.537,893`. Số trên màn hình **không khớp sổ cái**.

**Lỗi 2 — `Number` + `toLocaleString` làm mất phần thập phân.**
`Number("-95.442893").toLocaleString("vi-VN")` → `-95,443` (vì `Intl` mặc định
`maximumFractionDigits: 3`) — mất 3 chữ số lẻ, kế toán đối chiếu lệch.

**Cách sửa:** giữ **chuỗi thập phân** của BE (`closingRaw`/`inboundRaw`/…) xuyên suốt
FE, cộng/tách bằng hàm `addDecimal`/`subtractDecimal` trên chuỗi, format thủ công
theo chuẩn vi-VN (`formatDecimal`). Xem mục B.4.

---

## B.1 — Part B: bảng báo cáo

### B.1.1 — Nhóm mở SẴN (mặc định)

Trước: `useState<string[]>([])` → **mọi nhóm đóng sẵn**, kế toán phải bấm từng nhóm.

Sau: `useState<string[] | null>(null)`, `null` = "chưa chọn gì" → **mở tất cả**.

```ts
const isGroupExpanded = (key: string): boolean =>
  keyword.trim().length > 0 ||      // đang tìm kiếm -> mở tất cả
  expandedGroups === null ||        // mặc định -> mở tất cả
  expandedGroups.includes(key);
```

Đổi tab / áp dụng bộ lọc → `setExpandedGroups(null)` (mở lại tất cả).

### B.1.2 — Nút bật/tắt

| Nút | Hành vi |
|---|---|
| Nút nhóm (`▾`/`▸`) | Thu gọn / mở riêng nhóm đó |
| "▴ Thu gọn tất cả" / "▾ Mở tất cả" | Bật/tắt **một chạm** toàn bộ nhóm |

Nút "Thu gọn tất cả" chỉ hiện khi đang ở chế độ "Phân loại theo: Nhóm vật tư".

### B.1.3 — Header dính + cột đầu dính

- `thead th` → `position: sticky; top: 0; z-index: 4`.
- `th.rpt-sticky-col` (cột "NHÓM / MÃ VẬT TƯ") → `position: sticky; left: 0; z-index: 4`.
- `td.rpt-cell-code` → `position: sticky; left: 0; z-index: 2`.
- Vùng cuộn `.rpt-table-scroll` → `max-height: min(62vh, 720px); overflow-y: auto`
  (không giới hạn thì `sticky` không có tác dụng).
- `border-collapse` đổi từ `collapse` → `separate` + `border-spacing: 0`
  (nếu không `sticky` sẽ không bám được trong Firefox/Chrome).

### B.1.4 — Số tabular

Mọi ô số: `text-align: right` + `font-variant-numeric: tabular-nums`
→ chữ số thẳng hàng, dễ so cột khi đối chiếu.

### B.1.5 — Badge tồn cuối âm

Ô tồn cuối âm → badge đỏ (nền gradient `#fff1f2 → #ffe4e6`, viền `rgb(220 38 38 / 38%)`,
chữ `#b91c1c`) thay vì số thuần. **Vẫn hiện đủ con số** để đối chiếu, chỉ thêm
nền/viền cảnh báo.

Kèm **thanh cảnh báo** ngay dưới tiêu đề bảng:
> ⚠ N dòng có tồn cuối âm — kiểm tra lại số liệu nhập/xuất trước khi dùng để đối chiếu.

Ngưỡng âm: `value < -0.0000001` (bỏ qua sai số ~0 do float).

### B.1.6 — Realtime / polling

`StockReportPage.tsx`:

| Cơ chế | Chi tiết |
|---|---|
| Poll | `useStablePolling(true, …, { intervalMs: 30000 })` — tự tắt khi tab ẩn, debounce `focus`, chống chồng request |
| Realtime | `subscribeInventoryChanged(...)` — BroadcastChannel + CustomEvent → phiếu nhập/xuất ghi sổ ở **tab khác** là báo cáo tự làm mới |
| Chống render thừa | `sameRows()` so sánh theo giá trị → `setRows` chỉ khi số thật sự đổi |
| Refresh nền | Không bật lại `loading` → không nháy giao diện |

Không đổi endpoint, không đổi contract API, không đổi nghiệp vụ.

---

## B.2 — Part C: Liquid Glass

| Thành phần | CSS | Mô tả |
|---|---|---|
| Badge âm | `.rpt-neg-badge` | Nền kính đỏ, viền mềm, inset highlight |
| Ô âm | `.rpt-cell-negative` | Nền `rgb(255 241 242 / 70%)` |
| Dòng nhóm | `.rpt-row-group td` | Gradient `#e9f7fd → #ddf0fb`, chữ đậm, viền dưới `#cfe3f2` |
| Dòng mã con | `.rpt-row-child td` | Nền trắng 96% — tách bạch với dòng nhóm |
| Thanh cảnh báo | `.rpt-warn-strip` | Gradient ngang đỏ, chữ `#b91c1c` |
| Nút phụ | `.rpt-btn-ghost` | Viền xanh nhạt, nền kính 70% |
| Caret nhóm | `.rpt-caret` | `▾` / `▸` màu `#2f8fd0` |

Tất cả nằm trong `frontend/src/features/stock-report/report-liquid-glass.css`,
scope dưới `.rpt-liquid-page` / `.rpt-table` → **không ảnh hưởng trang khác**.

---

## B.3 — File đã đổi (chỉ frontend)

| File | Thay đổi |
|---|---|
| `frontend/src/features/stock-report/StockReport.tsx` | Nhóm mở sẵn + toggle + nút bật/tắt tất cả; badge âm; thanh cảnh báo; cột dính; `formatDecimal`/`addDecimal`/`subtractDecimal`; mang chuỗi số chính xác từ BE |
| `frontend/src/features/stock-report/StockReportPage.tsx` | Poll 30s + `subscribeInventoryChanged`; `sameRows()`; truyền `closingRaw`/`inboundRaw`/`outboundRaw`/`openingRaw` |
| `frontend/src/features/stock-report/report-liquid-glass.css` | Part B + C styles |
| `frontend/src/features/stock-report/exportExcel.ts` | Ghi số dạng **chuỗi** (giữ 3 chữ số lẻ), `numFmt` `#,##0.###;[Red](#,##0.###)`, căn phải |
| `frontend/src/features/stock-report/StockReport.partBC.test.tsx` | **Mới** — 16 test |

**Không đụng:** `backend/`, schema DB, seed, endpoint, contract API.

---

## B.4 — Sửa lỗi số liệu FE (phát hiện trong lúc làm Part B)

### B.4.1 — Nguyên nhân

`StockReportPage.toRows()` map `Number(row.opening)` → mất độ chính xác;
bản đang chạy map thẳng chuỗi BE (`inbound: e.inbound`) rồi `+=` → nối chuỗi.

### B.4.2 — Cách sửa

1. `StockReportRow` thêm 4 trường chuỗi: `openingRaw`, `inboundRaw`, `outboundRaw`, `closingRaw`.
2. `StockReportPage.toRows()` truyền nguyên chuỗi BE (`row.closing ?? undefined`).
3. `StockReport.tsx` cộng dồn trên chuỗi:
   - `parseDecimal(v)` → `{ sign, units, frac }` (giữ nguyên độ dài phần lẻ).
   - `addDecimal(a, b)` / `subtractDecimal(a, b)` → chuẩn hóa, **không làm tròn**.
   - `formatDecimal(v)` → vi-VN thủ công: `100655.000` → `100.655`,
     `-99899.393` → `-99.899,393`, `200.920893` → `200.920,893`.
4. `exportExcel.ts` ghi số dạng chuỗi để Excel không làm tròn 2 chữ số lẻ.

### B.4.3 — Kiểm chứng (đối chiếu DB `toantrung_wms_e2e_test`)

Kỳ `2026-01-01 → 2026-12-31`, kho `KCTY`, so số FE hiển thị vs sổ cái:

| Mã | Sổ cái (NHẬP) | Sổ cái (XUẤT) | Sổ cái (tồn cuối) | FE hiển thị | Khớp |
|---|---|---|---|---|---|
| `A100` | 50.000 | 27.500 | 22.500 | `50` / `27,5` / `22,5` | ✅ |
| `A200` | 103022.000 | 200710.393 | **-97688.393** | `103.022` / `200.710,393` / **`-97.688,393`** | ✅ |
| `X7` | 1000.000 | 1.000 | 999.000 | `1.000` / `1` / `999` | ✅ |
| Nhóm "Vật tư" (20 mã) | 105478.000 | 200920.893 | -95442.893 | `105.478` / `200.920,893` / **`-95.442,893`** | ✅ |

> **Lưu ý:** trước khi sửa, bảng hiện `105.478` / `200.920,893` là **sai** —
> đó là hệ quả của lỗi nối chuỗi (`"100611.000" + "44.000" + …`).
> Sau khi sửa, nhóm "Vật tư" vẫn hiện `105.478` / `200.920,893` — nhưng **đó
> giờ là số đúng** theo tổng 20 mã. Riêng `A200` là `-97.688,393`.

---

## B.5 — ⛔ Sửa số âm: TÁCH RIÊNG, CHƯA LÀM (chờ duyệt)

> **BA yêu cầu 4 câu hỏi trước khi sửa. Trả lời chi tiết trong báo cáo chat.**

Tóm tắt chỗ sẽ sửa (chưa động vào):

- `backend/src/modules/inventory-journal/prisma-inventory-query.source.ts:218-222`
  — chỗ map `policy.directions[row.operationType]` → `direction`.
- `backend/src/modules/inventory-journal/inventory-query.service.ts:241-252`
  — chỗ cộng `inbound`/`outbound` trong `report()`.
- `backend/src/app.module.ts:43-51` — chỗ nạp `INVENTORY_QUERY_POLICY`.

---

## B.6 — Kiểm chứng

### B.6.1 — Test tự động

```
frontend/src/features/stock-report/StockReport.partBC.test.tsx   16 test ✅

npx vitest run src/features/stock-report/StockReport.partBC.test.tsx
  → Test Files  1 passed (1)
    Tests       16 passed (16)
```

Toàn bộ FE: **79 file / 557 test xanh** (`npm test`, 59.75s).

### B.6.2 — Build

```
npm run build   →  tsc --noEmit ✅   vite build ✅
                  StockReportPage-DDDj4B3S.js   22.65 kB
                  StockReportPage-Vyd8ZeTh.css  10.18 kB
```

### B.6.3 — Docker

```
docker compose build frontend   → Image toantrung-wms-frontend Built ✅
docker compose up -d --force-recreate frontend
                                 → toantrung-wms-frontend-1 Recreated ✅
```

### B.6.4 — Kiểm chứng trực tiếp trên `http://localhost:5173/reports`

| Kiểm tra | Kết quả |
|---|---|
| Nhóm mở sẵn | 21 dòng mã hiện ngay (2 nhóm) ✅ |
| Bấm nhóm "Vật tư" | 20 dòng con ẩn, `aria-expanded="false"`, caret `▸` ✅ |
| Bấm lại | 21 dòng hiện lại ✅ |
| "Thu gọn tất cả" | 0 dòng con, nút đổi nhãn "▾ Mở tất cả" ✅ |
| Badge âm | `-95.442,893` và `-97.688,393` ✅ |
| Thanh cảnh báo | "⚠ 1 dòng có tồn cuối âm" ✅ |
| `thead th` computed | `position: sticky`, `z-index: 4` ✅ |
| `th.rpt-sticky-col` computed | `position: sticky`, `left: 0` ✅ |
| `.rpt-table-scroll` computed | `max-height: 567.92px`, `overflow-y: auto` ✅ |
| `.rpt-neg-badge` computed | nền gradient đỏ, chữ `rgb(185 28 28)` ✅ |
| `.rpt-warn-strip` computed | nền gradient đỏ, chữ `rgb(185 28 28)` ✅ |
| `.rpt-row-group td` computed | nền gradient xanh ✅ |

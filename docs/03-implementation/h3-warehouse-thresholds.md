# H3 — Cảnh báo tồn thấp theo KHO (ngưỡng riêng từng kho)

> BA 2026-12-06, **câu 40**: *"Ngưỡng có khác nhau giữa kho công ty và kho thu hồi không?"*
> → **CÓ.** Trước H3, bảng `material_thresholds` (GĐ4) khoá theo **MÃ VẬT TƯ**,
> nên cùng một mã vật tư chỉ có **một** ngưỡng dù đang ở kho nào.
> H3 thêm bảng `warehouse_thresholds` khoá theo **(KHO, MÃ VẬT TƯ)**.

---

## 1. Vì sao cần (bối cảnh)

| | Trước H3 | Sau H3 |
|---|---|---|
| Bảng ngưỡng | `material_thresholds` (khoá: `materialCode`) | + `warehouse_thresholds` (khoá: `warehouse_id`, `material_code`) |
| Số ngưỡng/mã vật tư | 1 | 1 **+ 1 per kho** |
| Kho thu hồi dùng chung ngưỡng kho công ty | ✅ (sai) | ❌ (đã tách) |

Thay đổi **additive**: bảng cũ giữ nguyên, dữ liệu đang chạy không phá gì.

---

## 2. Thứ tự ưu tiên khi tính cảnh báo

```
1. warehouse_thresholds  (đúng kho + đúng mã)   -> source = WAREHOUSE
2. material_thresholds   (đúng mã)               -> source = MATERIAL
3. Công thức BA A–H     (không có gì trong DB)   -> source = COMPUTED
```

Nguồn ngưỡng được trả về cho FE để kế toán thấy rõ dòng cảnh báo đang dùng
ngưỡng nào (cột **"Nguồn ngưỡng"**).

Logic thuần (không cần DB) nằm ở `backend/src/common/warehouse-threshold.ts`:

- `resolveThreshold(rows, warehouseCode, materialCode, materialRow)` → `ResolvedThreshold`
- `computeWarehouseThresholdRow({...})` → dòng cảnh báo + `thresholdSource`
- `toWarehouseThresholdRow(raw)` → chuẩn hoá bản ghi DB (Decimal → number)
- `normalizeGroupCode(value)` → nhóm A–H hợp lệ

---

## 3. Schema & migration

`backend/prisma/schema.prisma`:

```prisma
model WarehouseThreshold {
  warehouseId     String   @map("warehouse_id") @db.VarChar(50)
  materialCode    String   @map("material_code") @db.VarChar(50)
  groupCode       String?  @map("group_code") @db.VarChar(5)
  safetyMonths    Decimal? @map("safety_months") @db.Decimal(18, 3)
  manualThreshold Decimal? @map("manual_threshold") @db.Decimal(18, 3)
  updatedBy       String?  @map("updated_by")
  updatedAt       DateTime @default(now()) @updatedAt @map("updated_at")

  warehouse Warehouse @relation(fields: [warehouseId], references: [id], onDelete: Cascade)

  @@id([warehouseId, materialCode])
  @@index([materialCode])
  @@map("warehouse_thresholds")
}
```

Migration: `backend/prisma/migrations/20261207140000_warehouse_thresholds/migration.sql`

> **Lưu ý kỹ thuật:** `warehouses.id` là **TEXT** trong Postgres, nên `warehouse_id`
> phải là `VARCHAR(50)` (không phải `UUID`) — nếu dùng `UUID` sẽ lỗi P3018/42804.

---

## 4. Seed ngưỡng từ file BA

`backend/prisma/seed-warehouse-thresholds.ts`

- Đọc `Nguong_canh_bao_nhap_kho.xlsx` (180 dòng).
- Map mã ERP của BA (`N_*`, `R_*`) → mã danh mục chuẩn (287 mã) bằng `suggestCatalogCode` (`normalize.ts`).
- Chỉ ghi dòng có **kho thật** trong DB **và** **vật tư thật** trong DB.
- **Mặc định DRY-RUN** — chỉ in báo cáo. Muốn ghi thật:

```bash
cd backend
npx tsx prisma/seed-warehouse-thresholds.ts --apply
```

- **Idempotent**: dùng `upsert` theo khoá `(warehouse_id, material_code)` → chạy lại nhiều lần không nhân bản.
- Mã **chưa map được** được liệt kê để BA duyệt, **không** tự tạo vật tư giả.

Kết quả lần chạy đầu (DB `toantrung_wms_test`):

| Nhóm | Số dòng | Xử lý |
|---|---|---|
| Đã map + có kho + có vật tư | 10 | Ghi vào `warehouse_thresholds` |
| Mã ERP chưa map được | 170 | Chờ BA duyệt danh mục |

---

## 5. Backend

`backend/src/modules/ai-assistant/tools/adapters/prisma-inventory.adapter.ts`

- `getLowStockAlerts` đọc `warehouseThreshold` **song song** với `materialThreshold`.
- Chuẩn hoá về `WarehouseThresholdRow[]` → `resolveThreshold` → `computeWarehouseThresholdRow`.
- Trả thêm `thresholdSource` / `configuredGroupCode` / `configuredSafetyMonths`.

`backend/src/modules/ai-assistant/tools/data-ports.ts` — bổ sung 3 trường vào `LowStockAlertItem`.

> **An toàn tương thích:** truy vấn `warehouseThreshold` bọc `.catch(() => [])`.
> DB cũ chưa có bảng này vẫn chạy được (rơi về `MATERIAL` / `COMPUTED`).

---

## 6. Frontend

`frontend/src/features/ai-assistant/warehouseThreshold.ts` — hàm thuần, test bằng vitest:

- `warehouseTypeLabel` / `thresholdSourceLabel` / `thresholdSourceColor`
- `filterByWarehouse` / `filterByMaterial` / `filterByKeyword`
- `countByStatus` / `toWarehouseOptions`

`frontend/src/features/ai-assistant/AiReportPage.tsx`

- Ô chọn **Kho** dùng `Select` từ danh sách kho thật (`fetchWarehouses()`), có `showSearch`,
  `allowClear`, fallback "gõ tay được" nếu API kho lỗi.
- Thêm cột **"Nguồn ngưỡng"** (Tag màu theo nguồn).
- Mô tả thứ tự ưu tiên trong `Descriptions`.

---

## 7. Kiểm chứng

| Bộ test | Kết quả |
|---|---|
| `backend/src/common/warehouse-threshold.spec.ts` | 13/13 xanh |
| `backend/src/modules/ai-assistant/tools/adapters/prisma-inventory.adapter.spec.ts` | 15/15 xanh (3 test mới về thứ tự ưu tiên ngưỡng) |
| `frontend/src/features/ai-assistant/warehouseThreshold.test.ts` | 13/13 xanh |
| `npm run build` (BE) | xanh |
| `npx jest --runInBand` (BE unit) | 68 suite / 653 test xanh |
| `npx vitest run` (FE) | 78 file / 541 test xanh |
| `npm run test:e2e` (BE, `--runInBand`) | 11 suite / 153 test xanh |

---

## 8. Ranh giới (không làm trong H3)

- **KHÔNG** tự tạo vật tư/kho mới cho mã chưa map → chờ BA duyệt (170 dòng).
- **KHÔNG** đổi công thức A–H (`threshold-rules.ts` khớp file BA, giữ nguyên).
- **KHÔNG** sửa bảng `material_thresholds` — nó vẫn là nguồn mức 2.

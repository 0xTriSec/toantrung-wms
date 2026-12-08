-- H3 (BA 2026-12-06, câu 40): ngưỡng cảnh báo nhập kho THEO KHO.
--
-- MỤC ĐÍCH:
--   Bảng `material_thresholds` (GĐ4) khoá theo MÃ VẬT TƯ, nên không biểu đạt
--   được "ngưỡng khác nhau giữa kho cty và kho thu hồi" cho cùng một mã.
--   Bảng mới khoá theo (KHO, MÃ VẬT TƯ) — mỗi kho một ngưỡng riêng.
--
-- AN TOÀN:
--   - Bảng MỚI, không sửa/xoá bảng `material_thresholds` -> dữ liệu đang có
--     vẫn chạy y như cũ (mã chưa có ngưỡng theo kho thì dùng ngưỡng cũ).
--   - Dữ liệu ngưỡng của BA được nạp bằng SCRIPT SEED idempotent riêng
--     (prisma/seed-warehouse-thresholds.ts), KHÔNG nhúng vào migration.
--   - Không đổi hợp đồng API hiện có.

CREATE TABLE "warehouse_thresholds" (
    "warehouse_id"     VARCHAR(50) NOT NULL,
    "material_code"    VARCHAR(50)  NOT NULL,
    "group_code"       VARCHAR(5),
    "safety_months"    DECIMAL(18,3),
    "manual_threshold" DECIMAL(18,3),
    "updated_by"       VARCHAR(50),
    "updated_at"       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_thresholds_pkey" PRIMARY KEY ("warehouse_id", "material_code")
);

-- Truy vấn cảnh báo theo kho -> index theo kho giúp lọc nhanh.
CREATE INDEX "warehouse_thresholds_warehouse_id_idx"
ON "warehouse_thresholds" ("warehouse_id");

-- Truy vấn "mã này có ngưỡng ở những kho nào" -> index theo mã.
CREATE INDEX "warehouse_thresholds_material_code_idx"
ON "warehouse_thresholds" ("material_code");

-- Quan hệ với kho: xoá kho -> xoá luôn ngưỡng của kho đó.
ALTER TABLE "warehouse_thresholds"
ADD CONSTRAINT "warehouse_thresholds_warehouse_id_fkey"
FOREIGN KEY ("warehouse_id") REFERENCES "warehouses" ("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- H1 (BA 2026-12-06): thêm cột quantity_type cho bảng materials.
--
-- MỤC ĐÍCH: phân loại số lượng nhập/xuất theo vật tư — số NGUYÊN DƯƠNG
-- (mặc định, giữ nguyên hành vi cũ) hay số THẬP PHÂN (tối đa 3 chữ số lẻ).
--
-- VÌ SAO KHÔNG SỬA CỘT SỐ LƯỢNG HIỆN TẠI:
--   Mọi bảng ghi số lượng đều đang là Decimal(18,3) — đủ chứa cả 2 loại.
--   Vì vậy KHÔNG cần đổi kiểu cột, chỉ thêm cột để BE/FE biết vật tư nào
--   được phép nhập phần thập phân. Migration additive, không đụng dữ liệu cũ.
--
-- AN TOÀN:
--   - ADD COLUMN ... NOT NULL DEFAULT 'INTEGER' -> dòng cũ tự động là INTEGER.
--   - Không đổi hợp đồng API, không xoá/sửa cột cũ.
--   - Danh mục BA (20 mã thập phân) được nạp bằng SCRIPT SEED idempotent
--     riêng (prisma/seed-quantity-type.ts), KHÔNG nhúng vào migration.

ALTER TABLE "materials"
ADD COLUMN "quantity_type" VARCHAR(10) NOT NULL DEFAULT 'INTEGER';

-- Index phục vụ truy vấn "vật tư nào là thập phân" (báo cáo, validate seed).
CREATE INDEX "materials_quantity_type_idx"
ON "materials" ("quantity_type");

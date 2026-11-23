-- Vòng đời phiếu nhập kho theo định hướng BA 2026-11-22 (phiếu nhập = hoạt động đặt mua hàng).
--
--   DRAFT (Nháp) -> ORDERED (NCC nhận đơn) -> DELIVERING (NCC giao hàng / Kho kiểm tra)
--     -> CONFIRMED (Nhập kho thành công, tự ghi tăng tồn) | CANCELLED (Đã hủy)
--
-- Cột "status" đã là kiểu String/VarChar(30) nên KHÔNG cần đổi kiểu cột:
-- các trạng thái mới nằm trong cùng miền giá trị, chỉ cần chuẩn hóa dữ liệu cũ.
--
-- Bước 1: đưa mọi phiếu đang ở giá trị legacy "PENDING" về "DRAFT"
-- (PENDING là default cũ của migration gốc, ý nghĩa là phiếu nháp chưa ghi sổ).
UPDATE "goods_receipt_notes" SET "status" = 'DRAFT' WHERE "status" = 'PENDING';

-- Bước 2: chuẩn hóa các giá trị lạ về DRAFT để không còn trạng thái
-- không xác định trong dữ liệu cũ (phiếu chưa ghi sổ = nháp).
UPDATE "goods_receipt_notes" SET "status" = 'DRAFT'
WHERE "status" IS NULL
   OR "status" NOT IN ('DRAFT', 'ORDERED', 'DELIVERING', 'CONFIRMED', 'CANCELLED');

-- Bước 3: đặt giá trị mặc định mới là DRAFT cho các phiếu tạo sau này.
ALTER TABLE "goods_receipt_notes" ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- Bước 4: chỉ mục phục vụ lọc theo trạng thái vòng đời (bảng kê phiếu nhập).
CREATE INDEX "idx_goods_receipt_status" ON "goods_receipt_notes"("status");

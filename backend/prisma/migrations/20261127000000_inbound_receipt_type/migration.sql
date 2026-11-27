-- Lưu loại nhập người dùng đã chọn; phiếu cũ chưa xác định giữ NULL.
-- Không suy loại nhập từ mã kho hoặc gán mọi phiếu cũ thành nhập mua.
ALTER TABLE "goods_receipt_notes"
  ADD COLUMN "receipt_type" VARCHAR(30);

ALTER TABLE "goods_receipt_notes"
  ADD CONSTRAINT "goods_receipt_notes_receipt_type_check"
  CHECK ("receipt_type" IS NULL OR "receipt_type" IN (
    'purchase', 'production', 'return', 'recovered', 'warranty', 'other'
  ));

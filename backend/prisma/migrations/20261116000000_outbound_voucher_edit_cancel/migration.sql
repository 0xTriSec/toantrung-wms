-- Giai đoạn 2 (P0.1): Phiếu xuất cần sửa được khi còn Nháp và hủy được khi chưa ghi sổ.
-- Thêm `version` để chống ghi đè phiếu đã bị người khác sửa/duyệt (đồng bộ với phiếu nhập).
ALTER TABLE "goods_issue_notes" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

-- `issue_number` sinh tự động khi tạo phiếu: PX + năm + dấu phân cách + số thứ tự trong năm.
CREATE SEQUENCE IF NOT EXISTS "goods_issue_number_seq" AS BIGINT START WITH 1;

CREATE OR REPLACE FUNCTION next_goods_issue_number() RETURNS TEXT AS $$
DECLARE
  v_seq BIGINT;
  v_year TEXT;
BEGIN
  v_year := to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY');
  v_seq := nextval('goods_issue_number_seq');
  RETURN 'PX' || v_year || lpad(v_seq::TEXT, 6, '0');
END;
$$ LANGUAGE plpgsql;

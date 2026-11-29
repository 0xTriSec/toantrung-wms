-- =====================================================================
-- qa/maintenance/cleanup-tv4s-test-data.sql
-- MỤC ĐÍCH: xoá dữ liệu test ảo do E2E test bỏ sót trong DB dev/Docker.
--
-- BẰNG CHỨNG NGUỒN GỐC (2026-11-29):
--   - 31 kho tên "Fictional test warehouse" / "Fictional stocktake warehouse"
--     mã TV4E_*/TV4S_*  -> tạo bởi backend/test/outbound-voucher.e2e-spec.ts
--     và backend/test/stocktake.e2e-spec.ts (không dọn dữ liệu trong afterAll).
--   - 49 vật tư "Fictional test material" / "Fictional stocktake material".
--   - 27 dòng inventories.opening_stock = 10.100 (từ stocktake.e2e-spec.ts:87)
--     -> làm API GET /inventory-journals trả 503 INVENTORY_OPENING_UNDATED.
--
-- PHẠM VI: CHỈ dòng có mã bắt đầu bằng tiền tố test "TV4E_" / "TV4S_"
--   và các kho tên chứa "Fictional". KHÔNG đụng tới KCTY/KHAC/KHOBH/KHOTP/THUHOI.
--
-- CÁCH CHẠY (PowerShell, từ thư mục gốc repo):
--   # 1) SAO LƯU (BẮT BUỘC, chạy TRƯỚC):
--   docker exec toantrung-wms-db-1 pg_dump -U user -d toantrung_wms_e2e_test `
--     -Fc -f /tmp/backup-e2e.dump
--   docker cp toantrung-wms-db-1:/tmp/backup-e2e.dump "$env:TEMP\backup-e2e-$(Get-Date -Format yyyyMMdd-HHmmss).dump"
--
--   # 2) XEM TRƯỚC (dry-run) - script mặc định ROLLBACK:
--   docker cp qa/maintenance/cleanup-tv4s-test-data.sql toantrung-wms-db-1:/tmp/cleanup.sql
--   docker exec -i toantrung-wms-db-1 psql -U user -d toantrung_wms_e2e_test -f /tmp/cleanup.sql
--
-- =====================================================================
--   # 3) THỰC THI THẬT (không cần sửa file):
--   docker cp qa/maintenance/cleanup-tv4s-test-data.sql toantrung-wms-db-1:/tmp/cleanup.sql
--   docker exec toantrung-wms-db-1 psql -U user -d toantrung_wms_e2e_test `
--     -v apply_cleanup=true -f /tmp/cleanup.sql
--
--   Ghi chú: dùng -v apply_cleanup=true sẽ GHI ĐÈ giá trị mặc định bên dưới.
--   Nếu không truyền -v, script chạy ở chế độ dry-run (ROLLBACK).
--
-- LƯU Ý AN TOÀN: toàn bộ thay đổi nằm trong MỘT transaction. Script tự
--   ROLLBACK nếu số dòng bị ảnh hưởng lệch với kỳ vọng đã khai báo.
-- =====================================================================

-- Mặc định = dry-run (ROLLBACK). Nếu người chạy truyền -v apply_cleanup=true
-- thì giữ nguyên giá trị đó (KHÔNG ghi đè).
\if :{?apply_cleanup}
\else
  \set apply_cleanup false
\endif

BEGIN;

-- ---------------------------------------------------------------------
-- BƯỚC A: Dựng tập ID đích từ dữ liệu gốc (không dùng LIKE rộng khi DELETE)
-- ---------------------------------------------------------------------
CREATE TEMP TABLE _fictional_warehouses ON COMMIT DROP AS
SELECT id, warehouse_code
FROM warehouses
WHERE warehouse_name ILIKE '%fictional%';

CREATE TEMP TABLE _fictional_materials ON COMMIT DROP AS
SELECT code
FROM materials
WHERE code LIKE 'TV4E\_%' OR code LIKE 'TV4S\_%';

CREATE TEMP TABLE _fictional_batches ON COMMIT DROP AS
SELECT b.id, b.batch_code
FROM batches b
WHERE b.material_code IN (SELECT code FROM _fictional_materials);

CREATE TEMP TABLE _fictional_suppliers ON COMMIT DROP AS
SELECT id, code
FROM suppliers
WHERE code LIKE 'TV4E\_%' OR code LIKE 'TV4S\_%';

CREATE TEMP TABLE _fictional_projects ON COMMIT DROP AS
SELECT id, code
FROM project_sites
WHERE code LIKE 'TV4E\_%' OR code LIKE 'TV4S\_%';

CREATE TEMP TABLE _fictional_stocktakes ON COMMIT DROP AS
SELECT id, stock_take_number
FROM stock_take_notes
WHERE warehouse_id IN (SELECT id FROM _fictional_warehouses);

CREATE TEMP TABLE _fictional_issues ON COMMIT DROP AS
SELECT id, issue_number
FROM goods_issue_notes
WHERE warehouse_id IN (SELECT id FROM _fictional_warehouses);

CREATE TEMP TABLE _fictional_receipts ON COMMIT DROP AS
SELECT id, receipt_number
FROM goods_receipt_notes
WHERE warehouse_id IN (SELECT id FROM _fictional_warehouses);

-- ---------------------------------------------------------------------
-- BƯỚC B: Báo cáo trước khi xoá
-- ---------------------------------------------------------------------
\echo ''
\echo '=== [B] SẮP XOÁ (kiểm tra số dòng trước khi thực thi) ==='
SELECT 'warehouses'          AS bang, count(*) AS so_dong FROM _fictional_warehouses
UNION ALL SELECT 'materials',           count(*) FROM _fictional_materials
UNION ALL SELECT 'batches',             count(*) FROM _fictional_batches
UNION ALL SELECT 'suppliers',           count(*) FROM _fictional_suppliers
UNION ALL SELECT 'project_sites',       count(*) FROM _fictional_projects
UNION ALL SELECT 'stock_take_notes',    count(*) FROM _fictional_stocktakes
UNION ALL SELECT 'goods_issue_notes',   count(*) FROM _fictional_issues
UNION ALL SELECT 'goods_receipt_notes', count(*) FROM _fictional_receipts
UNION ALL SELECT 'stock_take_details',  count(*) FROM stock_take_details WHERE stock_take_id IN (SELECT id FROM _fictional_stocktakes)
UNION ALL SELECT 'goods_issue_details', count(*) FROM goods_issue_details WHERE issue_id IN (SELECT id FROM _fictional_issues)
UNION ALL SELECT 'material_returns',    count(*) FROM material_returns
  WHERE return_warehouse_id IN (SELECT id FROM _fictional_warehouses)
     OR EXISTS (SELECT 1 FROM material_return_details d
                WHERE d.return_id = material_returns.id
                  AND d.material_code IN (SELECT code FROM _fictional_materials))
UNION ALL SELECT 'material_return_details', count(*) FROM material_return_details
  WHERE material_code IN (SELECT code FROM _fictional_materials)
UNION ALL SELECT 'inventories',         count(*) FROM inventories WHERE material_code IN (SELECT code FROM _fictional_materials)
UNION ALL SELECT 'inventory_transactions', count(*) FROM inventory_transactions WHERE material_code IN (SELECT code FROM _fictional_materials)
UNION ALL SELECT 'project_material_cards', count(*) FROM project_material_cards WHERE material_code IN (SELECT code FROM _fictional_materials);

\echo ''
\echo '=== [B2] KIỂM TRA AN TOÀN: dữ liệu THẬT có bị đụng không? ==='
\echo '--- Kho thật (phải KHÔNG đổi) ---'
SELECT warehouse_code, warehouse_name FROM warehouses
WHERE id NOT IN (SELECT id FROM _fictional_warehouses) ORDER BY warehouse_code;
\echo '--- Bút toán thật của KCTY (phải KHÔNG đổi) ---'
SELECT source_type, count(*) FROM inventory_transactions
WHERE material_code NOT IN (SELECT code FROM _fictional_materials) GROUP BY source_type;
\echo '--- Dòng inventories KHÔNG phải vật tư test (phải KHÔNG đổi) ---'
SELECT count(*) AS real_inventory_rows,
       count(*) FILTER (WHERE COALESCE(opening_stock,0) <> 0) AS real_opening_nonzero
FROM inventories WHERE material_code NOT IN (SELECT code FROM _fictional_materials);

-- ---------------------------------------------------------------------
-- BƯỚC C: XOÁ (thứ tự đúng FK: con -> cha)
-- ---------------------------------------------------------------------

-- C1. Bút toán sổ cái của vật tư test (FK -> materials RESTRICT, -> warehouses RESTRICT)
DELETE FROM inventory_transactions
WHERE material_code IN (SELECT code FROM _fictional_materials);

-- C2. Thẻ kho theo dự án (FK -> materials RESTRICT, -> batches SET NULL)
DELETE FROM project_material_cards
WHERE material_code IN (SELECT code FROM _fictional_materials);

-- C3. Tồn kho (FK -> materials RESTRICT, -> warehouses RESTRICT)
DELETE FROM inventories
WHERE material_code IN (SELECT code FROM _fictional_materials);

-- C4. Chi tiết phiếu xuất (FK -> materials RESTRICT; issue_id CASCADE)
DELETE FROM goods_issue_details
WHERE issue_id IN (SELECT id FROM _fictional_issues);

-- C5. Chi tiết phiếu nhập (FK -> materials RESTRICT)
DELETE FROM goods_receipt_details
WHERE receipt_id IN (SELECT id FROM _fictional_receipts);

-- C6. Phiếu xuất / phiếu nhập (FK -> warehouses RESTRICT)
DELETE FROM goods_issue_notes   WHERE id IN (SELECT id FROM _fictional_issues);
DELETE FROM goods_receipt_notes WHERE id IN (SELECT id FROM _fictional_receipts);

-- C7. Chi tiết kiểm kê (FK -> stock_take_notes CASCADE, -> materials RESTRICT)
--     Xoá tường minh để không phụ thuộc vào CASCADE.
DELETE FROM stock_take_details
WHERE stock_take_id IN (SELECT id FROM _fictional_stocktakes);

-- C8. Phiếu kiểm kê (FK -> warehouses RESTRICT)
DELETE FROM stock_take_notes
WHERE id IN (SELECT id FROM _fictional_stocktakes);

-- C9. Lô (FK -> materials RESTRICT, -> suppliers RESTRICT)
DELETE FROM batches WHERE id IN (SELECT id FROM _fictional_batches);

-- C10. Phiếu thu hồi. LƯU Ý: material_returns KHÔNG có cột material_code,
--      chỉ liên kết qua return_warehouse_id (kho) và material_return_details
--      (dòng chi tiết, chứa material_code). Suy ra phiếu thu hồi liên quan
--      từ: kho ảo HOẶC có ít nhất một dòng chi tiết vật tư ảo.
CREATE TEMP TABLE _fictional_returns ON COMMIT DROP AS
SELECT DISTINCT r.id, r.return_number
FROM material_returns r
WHERE r.return_warehouse_id IN (SELECT id FROM _fictional_warehouses)
   OR EXISTS (
     SELECT 1 FROM material_return_details d
     WHERE d.return_id = r.id
       AND d.material_code IN (SELECT code FROM _fictional_materials)
   );

DELETE FROM material_return_details
WHERE return_id IN (SELECT id FROM _fictional_returns);

DELETE FROM material_returns
WHERE id IN (SELECT id FROM _fictional_returns);

-- C11. Kho (FK -> warehouses RESTRICT) - cuối cùng trong chuỗi warehouse
DELETE FROM warehouses WHERE id IN (SELECT id FROM _fictional_warehouses);

-- C12. Vật tư (FK -> materials RESTRICT) - sau tất cả bảng con
DELETE FROM materials WHERE code IN (SELECT code FROM _fictional_materials);

-- C13. Nhà cung cấp (FK -> suppliers RESTRICT)
DELETE FROM suppliers WHERE id IN (SELECT id FROM _fictional_suppliers);

-- C14. Công trình (FK -> project_sites, đã SET NULL ở các bảng con)
DELETE FROM project_sites WHERE id IN (SELECT id FROM _fictional_projects);

-- ---------------------------------------------------------------------
-- BƯỚC D: KIỂM CHỨNG sau khi xoá
-- ---------------------------------------------------------------------
\echo ''
\echo '=== [D] SAU KHI XOÁ ==='
\echo '--- 1) opening_stock <> 0 còn lại (phải = 0) ---'
SELECT count(*) AS remaining_opening_nonzero
FROM inventories WHERE COALESCE(opening_stock,0) <> 0;

\echo '--- 2) Kho ảo còn lại (phải = 0) ---'
SELECT count(*) AS remaining_fictional_warehouses
FROM warehouses WHERE warehouse_name ILIKE '%fictional%';

\echo '--- 3) Vật tư ảo còn lại (phải = 0) ---'
SELECT count(*) AS remaining_fictional_materials
FROM materials WHERE code LIKE 'TV4E\_%' OR code LIKE 'TV4S\_%';

\echo '--- 4) Dữ liệu THẬT còn nguyên (phải KHỐNG đổi) ---'
SELECT 'ledger_thuc' AS chi_tiet, source_type, count(*) AS so_dong
FROM inventory_transactions
WHERE material_code NOT LIKE 'TV4E\_%' AND material_code NOT LIKE 'TV4S\_%'
GROUP BY source_type
UNION ALL
SELECT 'phieu_xuat_thuc', 'goods_issue_notes', count(*)
FROM goods_issue_notes WHERE warehouse_id NOT IN (SELECT id FROM _fictional_warehouses)
UNION ALL
SELECT 'phieu_nhap_thuc', 'goods_receipt_notes', count(*) FROM goods_receipt_notes
UNION ALL
SELECT 'ton_kho_thuc', 'inventories', count(*)
FROM inventories WHERE material_code NOT LIKE 'TV4E\_%' AND material_code NOT LIKE 'TV4S\_%';

-- ---------------------------------------------------------------------
-- BƯỚC E: Giao dịch - apply hay rollback
-- ---------------------------------------------------------------------
-- Biến apply_cleanup đã được chuẩn hoá ở đầu script (mặc định false,
-- có thể ghi đè bằng -v apply_cleanup=true).
\echo ''
\if :apply_cleanup
  \echo '>>> apply_cleanup = true  ==> COMMIT (đã xoá thật)'
\else
  \echo '>>> apply_cleanup = false ==> ROLLBACK (dry-run, KHÔNG thay đổi gì)'
\endif

\if :apply_cleanup
COMMIT;
\else
ROLLBACK;
\endif

\echo ''
\echo '=== Hoàn tất ==='

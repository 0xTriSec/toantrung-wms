-- BA 2026-11-30: cấp thêm 3 quyền XEM cho KINH DOANH (SALES).
--
-- Trước đây SALES chỉ có `outbound:view` -> không mở được Danh mục vật tư,
-- Nhật ký/Bảng kê nhập-xuất, Tồn kho/Thẻ kho. BA yêu cầu mở đúng 3 quyền
-- CHỈ ĐỌC để kinh doanh tra cứu; KHÔNG cấp quyền ghi/sửa/xác nhận/hủy,
-- không cấp `history:view` (lịch sử vẫn chỉ KTT/GĐ).
--
-- Additive + idempotent: chỉ INSERT vào bảng nối `role_permissions`,
-- `WHERE NOT EXISTS` -> chạy lại nhiều lần an toàn. Không đổi schema,
-- không đổi permission/role khác, không đụng API hay logic nghiệp vụ.
-- Các permission này đã có sẵn từ `20251103000000_init_auth`.

INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."code" = 'SALES'
  AND p."code" IN ('catalog:view', 'journal:view', 'stock:view')
  AND NOT EXISTS (
    SELECT 1
    FROM "role_permissions" rp
    WHERE rp."roleId" = r."id" AND rp."permissionId" = p."id"
  );

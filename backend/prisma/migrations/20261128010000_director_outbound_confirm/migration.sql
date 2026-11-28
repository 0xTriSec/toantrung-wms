-- BA 2026-11-28: Giám đốc được XÁC NHẬN phiếu xuất đã duyệt.
--
-- Bối cảnh: trước đây vai trò DIRECTOR chỉ có outbound:approve + outbound:reject.
-- Hệ quả: Giám đốc duyệt phiếu xuất xong thì phiếu rơi vào trạng thái APPROVED
-- và KHÔNG ai có quyền xác nhận ghi sổ tồn kho nếu KTT/KHO không bấm.
-- Yêu cầu BA: "giám đốc vẫn có thể bấm xác nhận và duyệt như bên kế toán".
--
-- Thay đổi: CHỈ thêm 1 dòng vào bảng `role_permissions` (bảng nối quyền-vai trò).
-- Không đổi schema, không đổi bảng nào khác, không đổi logic nghiệp vụ khác.
--
-- Idempotent: dùng WHERE NOT EXISTS để chạy lại nhiều lần vẫn an toàn.
-- Permission `outbound:confirm` đã tồn tại từ migration init_auth.

INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."code" = 'DIRECTOR'
  AND p."code" = 'outbound:confirm'
  AND NOT EXISTS (
    SELECT 1
    FROM "role_permissions" rp
    WHERE rp."roleId" = r."id" AND rp."permissionId" = p."id"
  );

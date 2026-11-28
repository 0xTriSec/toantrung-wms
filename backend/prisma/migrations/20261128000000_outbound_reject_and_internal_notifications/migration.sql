-- Giai đoạn 2 (P0.1): Giám đốc TỪ CHỐI phiếu xuất.
-- 1) Thêm cột `rejected_reason` lưu lý do từ chối (bắt buộc, >= 5 ký tự, <= 500 ký tự — kiểm tra ở tầng service).
-- 2) Thêm bảng `internal_notifications` — thông báo nội bộ cho chuông realtime
--    (Kế toán tổng hợp + Kế toán kho nhận thông báo khi Giám đốc từ chối phiếu xuất).
--    Chỉ thêm bảng/cột mới, không sửa bảng hiện có.

ALTER TABLE "goods_issue_notes" ADD COLUMN "rejected_reason" TEXT;

-- Thông báo nội bộ (chuông realtime).
CREATE TABLE "internal_notifications" (
  "id" TEXT NOT NULL,
  "type" VARCHAR(50) NOT NULL DEFAULT 'OUTBOUND_REJECTED',
  "title" VARCHAR(200) NOT NULL,
  "body" TEXT,
  "entity" VARCHAR(50),
  "entity_id" VARCHAR(100),
  "reason" TEXT,
  "actor_id" TEXT,
  -- Người nhận: NULL = nhóm vai trò (KTT + KHO), còn có id = gửi riêng một tài khoản.
  "recipient_id" TEXT,
  "recipient_role" VARCHAR(50),
  "status" VARCHAR(20) NOT NULL DEFAULT 'UNREAD',
  "read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "internal_notifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_internal_notifications_recipient_created"
  ON "internal_notifications"("recipient_id", "created_at");
CREATE INDEX "idx_internal_notifications_role_created"
  ON "internal_notifications"("recipient_role", "created_at");
CREATE INDEX "idx_internal_notifications_status_created"
  ON "internal_notifications"("status", "created_at");

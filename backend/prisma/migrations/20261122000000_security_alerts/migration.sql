-- Cảnh báo an ninh đăng nhập thất bại theo IP. Chỉ thêm bảng mới, không sửa bảng hiện có.
CREATE TABLE "security_alerts" (
  "id" TEXT NOT NULL,
  "type" VARCHAR(50) NOT NULL DEFAULT 'LOGIN_FAILURE_BURST',
  "ip" VARCHAR(100) NOT NULL,
  "ip_kind" VARCHAR(20) NOT NULL,
  "failure_count" INTEGER NOT NULL,
  "window_minutes" INTEGER NOT NULL,
  "first_seen_at" TIMESTAMP(3) NOT NULL,
  "last_seen_at" TIMESTAMP(3) NOT NULL,
  "usernames" TEXT[] NOT NULL DEFAULT '{}',
  "status" VARCHAR(20) NOT NULL DEFAULT 'UNREAD',
  "read_at" TIMESTAMP(3),
  "read_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "security_alerts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_security_alerts_status_created" ON "security_alerts"("status", "created_at");
CREATE INDEX "idx_security_alerts_ip_created" ON "security_alerts"("ip", "created_at");

-- Chống spam: mỗi IP tối đa 1 cảnh báo UNREAD. Lần thất bại tiếp theo UPDATE cảnh báo đó
-- thay vì INSERT mới. Sau khi KTT đánh dấu READ mới được tạo cảnh báo mới cho đợt tiếp theo.
CREATE UNIQUE INDEX "security_alerts_one_unread_per_ip" ON "security_alerts"("ip") WHERE "status" = 'UNREAD';

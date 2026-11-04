-- Giai đoạn 1+2: hạn dùng mật khẩu tạm và thời điểm xoay vòng refresh token.
-- Không sửa migration cũ, chỉ thêm cột mới.
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "temp_password_expires_at" TIMESTAMP(3);
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "rotated_at" TIMESTAMP(3);

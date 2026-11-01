# Chính sách bảo mật

## Không commit

- Mật khẩu, API key, JWT secret, chuỗi kết nối cơ sở dữ liệu.
- File `.env` (đã chặn trong `.gitignore`).
- Dữ liệu thật của công ty: bảng tính tồn kho, danh sách nhà cung cấp, giá.
- Thư viện cài sẵn và file build.

## Cách làm đúng

- Biến môi trường đặt trong `.env` trên máy cá nhân. Chỉ commit file mẫu `.env.example` với giá trị giả.
- Dữ liệu thử nghiệm dùng dữ liệu giả trong `database/seeds/`.
- Bật xác thực hai lớp (2FA) cho tài khoản GitHub.
- Không chia sẻ tài liệu nội bộ qua liên kết công khai. Google Docs và Sheets đặt chế độ Hạn chế.

## Khi lộ thông tin nhạy cảm

1. Báo ngay cho Lead.
2. Đổi mật khẩu hoặc khóa bị lộ. Chỉ xóa commit là chưa đủ.
3. Lead xử lý lịch sử Git. Thành viên không tự ý `push --force`.

## Báo lỗ hổng bảo mật

Gửi riêng cho Lead hoặc Quản trị viên của Organization, không mở Issue công khai.

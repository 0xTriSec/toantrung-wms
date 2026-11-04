# Backend configuration

`ConfigModule` gọi `validateEnvironment` trước khi nạp cấu hình cho ứng dụng. Lỗi chỉ nêu tên biến và điều kiện sai, không in giá trị bí mật.

- `DATABASE_URL` phải là PostgreSQL URL và bắt buộc ngoài test.
- `DATABASE_URL_DOCKER` (nếu đặt) phải là PostgreSQL URL; URL credentials phải khớp với `POSTGRES_USER`/`POSTGRES_PASSWORD`. Nếu không dùng Docker Compose, có thể bỏ các biến `POSTGRES_*` và `DATABASE_URL_DOCKER`.
- `NODE_ENV` nhận `development`, `test`, `staging` hoặc `production`.
- `JWT_SECRET` phải có ít nhất 32 byte, không dùng placeholder; test được bỏ trống để `getJwtSecret` dùng khóa test riêng.
- Port, TTL, giới hạn thử đăng nhập, độ dài mật khẩu và số tầng proxy phải là số nguyên trong giới hạn đã định.
- Cờ `COOKIE_SECURE`, `SWAGGER_ENABLED`, `SEED_DEV_ACCOUNTS` chỉ nhận `true`/`false`; không cho tắt Secure cookie hoặc bật seed tài khoản thử ngoài development/test.
- `SEED_ADMIN_USERNAME` và `SEED_ADMIN_PASSWORD` phải được đặt cùng nhau; mật khẩu mẫu/yếu bị từ chối.
- `FRONTEND_URL` là một hoặc nhiều HTTP(S) origin, phân tách bằng dấu phẩy.

Tạo `.env` riêng từ `.env.example`; không commit giá trị thật. Docker Compose hiện cung cấp thông tin DB mẫu cho môi trường phát triển. Môi trường thật phải cấp DB credentials/JWT secret từ secret store của nơi triển khai.

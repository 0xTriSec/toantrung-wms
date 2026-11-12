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

## Biến môi trường Trợ lý AI (khớp `configuration.ts` + `.env.example` ngày 11/11/2026)

| Biến | Ý nghĩa | Mặc định | Ràng buộc validate |
|---|---|---|---|
| `AI_ENABLED` | Tắt cứng toàn hệ thống (`false` thì `effective.enabled=false` dù DB đang bật) | `false` | — |
| `AI_PROVIDER` | `mock` (giả lập, dùng cho CI/test) hoặc `gemini` (gọi thật) | `mock` | Chỉ nhận `gemini` hoặc `mock` |
| `GEMINI_API_KEY` | Khóa Gemini, chỉ backend đọc, không log | `replace-with-...` (mẫu, cấm dùng thật) | Bắt buộc khi `AI_ENABLED=true` + `AI_PROVIDER=gemini`; cấm tiền tố `replace-with` |
| `GEMINI_MODEL` | Model Gemini, tối đa 200 ký tự | `gemini-3.6-flash` (vì `2.0-flash` bị Google ngừng) | Không được rỗng khi đã đặt |
| `AI_REQUEST_TIMEOUT_MS` | Timeout mỗi lần gọi Gemini | `30000` | — |
| `AI_MAX_QUESTION_CHARS` | Độ dài câu hỏi tối đa ở orchestrator (DTO cho phép tới 20000) | `2000` | — |
| `AI_MAX_OUTPUT_TOKENS` | Trần token đầu ra mỗi lượt | `1024` | — |
| `AI_DAILY_LIMIT_PER_USER` | Số lượt (chat + report) mỗi người mỗi ngày | `50` | PATCH `1–10000` |
| `AI_DAILY_TOKEN_BUDGET` | Trần token vào+ra mỗi ngày toàn hệ thống | `500000` | PATCH `1000–100000000` |
| `AI_KNOWLEDGE_DIR` | Đường dẫn tri thức; để trống thì tự tìm `ai/knowledge` cạnh repo hoặc `/app/ai/knowledge` trong Docker | `''` | Tối đa 500 ký tự |

Tạo `.env` riêng từ `.env.example`; không commit giá trị thật. Docker Compose hiện cung cấp thông tin DB mẫu cho môi trường phát triển. Môi trường thật phải cấp DB credentials/JWT secret từ secret store của nơi triển khai.

# Đặc tả API Authentication

Trạng thái: Bản nháp, đã cập nhật theo câu trả lời của BA. Tiền tố chung `/api/v1`. Định dạng lỗi dưới đây là tạm thời, Backend Lead chốt định dạng lỗi chung của toàn hệ thống.

## 1. Định dạng lỗi

```json
{
  "statusCode": 401,
  "code": "INVALID_CREDENTIALS",
  "message": "Tên đăng nhập hoặc mật khẩu không đúng"
}
```

| Mã HTTP | `code` | Khi nào |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Thiếu hoặc sai định dạng dữ liệu |
| 401 | `INVALID_CREDENTIALS` | Sai tên đăng nhập hoặc mật khẩu, không nói rõ sai ở ô nào |
| 401 | `TOKEN_EXPIRED`, `TOKEN_INVALID` | Access token hết hạn hoặc không hợp lệ |
| 401 | `REFRESH_TOKEN_INVALID` | Refresh token sai, hết hạn hoặc đã bị thu hồi |
| 403 | `ACCOUNT_LOCKED` | Tài khoản bị khóa hoặc ngừng sử dụng (chỉ trả sau khi mật khẩu đúng) |
| 403 | `FORBIDDEN` | Không đủ quyền |
| 403 | `PASSWORD_CHANGE_REQUIRED` | Phải đổi mật khẩu trước khi dùng chức năng khác |
| 404 | `NOT_FOUND` | Không tìm thấy, hoặc tài nguyên không thuộc về nhà cung cấp đang đăng nhập |
| 409 | `USERNAME_EXISTS` | Tên đăng nhập đã tồn tại |
| 409 | `PARTNER_ALREADY_HAS_ACCOUNT` | Đối tượng nhập này đã có tài khoản |
| 409 | `REQUEST_ALREADY_DECIDED` | Yêu cầu cấp lại mật khẩu đã được xử lý |
| 429 | `TOO_MANY_ATTEMPTS` | Đăng nhập sai hoặc gửi yêu cầu quá nhiều lần |

## 2. Authentication

### POST /auth/login (công khai)

Request:
```json
{ "username": "ketoankho01", "password": "********" }
```

Response 200. Refresh token nằm trong cookie `HttpOnly`, không có trong nội dung trả về:
```json
{
  "accessToken": "eyJ...",
  "expiresIn": 900,
  "user": {
    "id": "b6f1...",
    "username": "ketoankho01",
    "fullName": "Nguyen Van A",
    "role": "WAREHOUSE_ACCOUNTANT",
    "permissions": ["catalog:view", "inbound:manage", "stock:view"],
    "mustChangePassword": false
  }
}
```
Lỗi: 400, 401, 403 (`ACCOUNT_LOCKED`), 429.

### POST /auth/refresh (cookie refresh token)

Trả access token mới và thay refresh token mới trong cookie (xoay vòng). Dùng lại refresh token cũ bị coi là bị đánh cắp và thu hồi cả nhóm phiên.

Response 200: `{ "accessToken": "eyJ...", "expiresIn": 900 }`. Lỗi: 401 `REFRESH_TOKEN_INVALID`.

### POST /auth/logout

Thu hồi phiên hiện tại, xóa cookie. Response 204.

### GET /auth/me

Trả `user` như trong response đăng nhập. Frontend gọi khi tải lại trang để dựng menu theo quyền.

### POST /auth/change-password

```json
{ "currentPassword": "********", "newPassword": "********" }
```
Response 204. Thu hồi các phiên khác của tài khoản. Lỗi: 400, 401.

### POST /auth/forgot-password (công khai)

Người quên mật khẩu gửi yêu cầu cho Kế toán tổng hợp (câu hỏi 20).

```json
{ "username": "ketoankho01" }
```

Response 202, luôn trả cùng một nội dung dù tên đăng nhập có tồn tại hay không, để người ngoài không dò được tài khoản:
```json
{ "message": "Yêu cầu đã được gửi đến Kế toán tổng hợp" }
```
Chỉ tạo yêu cầu khi tài khoản tồn tại, đang hoạt động và chưa có yêu cầu `PENDING`. Có giới hạn số lần gọi (429). Lỗi: 400, 429.

## 3. Quản lý người dùng (cần `user:manage`)

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/users?role=&status=&q=&page=&pageSize=` | Danh sách, lọc, phân trang |
| POST | `/users` | Tạo tài khoản |
| GET | `/users/:id` | Chi tiết |
| PATCH | `/users/:id` | Sửa họ tên, vai trò, `partnerId` |
| POST | `/users/:id/lock` | Khóa tài khoản, thu hồi mọi phiên |
| POST | `/users/:id/unlock` | Mở khóa |

Tạo tài khoản, request:
```json
{
  "username": "ncc-abc01",
  "fullName": "Cong ty ABC",
  "roleCode": "SUPPLIER",
  "partnerId": "KH0012",
  "initialPassword": "********"
}
```
Response 201 trả thông tin tài khoản, không trả mật khẩu. Tài khoản mới có `mustChangePassword = true`. Lỗi: 400, 403, 409.

Quy tắc:
- `roleCode` là một trong 5 mã vai trò: `WAREHOUSE_ACCOUNTANT`, `GENERAL_ACCOUNTANT`, `DIRECTOR`, `SALES`, `SUPPLIER`.
- `partnerId` bắt buộc khi `roleCode = SUPPLIER`, phải để trống với vai trò khác, và mỗi `partnerId` chỉ có một tài khoản.
- Không tự khóa chính mình, không hạ vai trò của Kế toán tổng hợp cuối cùng.

## 4. Yêu cầu cấp lại mật khẩu (cần `user:manage`)

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/users/password-reset-requests?status=PENDING` | Danh sách yêu cầu |
| POST | `/users/password-reset-requests/:id/approve` | Duyệt, hệ thống sinh mật khẩu tạm |
| POST | `/users/password-reset-requests/:id/reject` | Từ chối, có thể kèm lý do |

Duyệt, response 200:
```json
{
  "temporaryPassword": "Xk9-...",
  "note": "Chỉ hiển thị một lần. Người dùng phải đổi mật khẩu khi đăng nhập"
}
```

Khi duyệt, hệ thống đặt mật khẩu tạm (chỉ lưu bản băm), bắt buộc đổi mật khẩu ở lần đăng nhập sau, thu hồi mọi phiên của tài khoản, và ghi sự kiện. Từ chối: request `{ "reason": "..." }` (không bắt buộc). Lỗi: 403, 404, 409 `REQUEST_ALREADY_DECIDED`.

BA yêu cầu "mật khẩu mới được lưu trong mục thông báo". Nhóm đề xuất chỉ hiển thị mật khẩu một lần cho Kế toán tổng hợp thay vì lưu dạng đọc được. Chờ BA xác nhận (câu hỏi 28). Khi module thông báo sẵn sàng, danh sách yêu cầu `PENDING` được đưa vào mục thông báo của Kế toán tổng hợp.

## 5. Vai trò và quyền (chỉ đọc, cần `user:manage`)

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/roles` | Danh sách vai trò kèm quyền |
| GET | `/permissions` | Danh sách quyền |

Vai trò và ma trận quyền được thay đổi bằng seed và migration, không có API sửa.

## 6. Quy tắc dữ liệu

| Trường | Quy tắc |
|---|---|
| `username` | 4 đến 50 ký tự, chữ thường, số, `.`, `_`, `-` |
| `password` | Độ dài tối thiểu theo cấu hình (mặc định 10 ký tự), không trùng tên đăng nhập |
| `fullName` | 1 đến 100 ký tự |
| `roleCode` | Một trong 5 mã vai trò |
| Mọi trường | Cắt khoảng trắng đầu cuối, từ chối trường lạ |

## 7. Cấu hình qua biến môi trường

Các giá trị dưới đây do IT quyết định (câu hỏi 23, 30), nên để cấu hình được và không viết cứng trong code.

| Biến | Mặc định đề xuất | Ý nghĩa |
|---|---|---|
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | Thời hạn access token |
| `SESSION_TTL_HOURS` | `8` | Thời hạn phiên làm việc (refresh token) |
| `PASSWORD_MIN_LENGTH` | `10` | Độ dài tối thiểu của mật khẩu |
| `LOGIN_MAX_ATTEMPTS` | `5` | Số lần đăng nhập sai cho phép trong cửa sổ thời gian |
| `LOGIN_WINDOW_MINUTES` | `15` | Cửa sổ thời gian tính số lần sai |
| `FORGOT_PASSWORD_MAX_PER_HOUR` | `5` | Số yêu cầu quên mật khẩu tối đa cho mỗi địa chỉ IP |

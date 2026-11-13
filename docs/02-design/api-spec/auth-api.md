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
| 403 | `CANNOT_CHANGE_OWN_ROLE` | Tự đổi vai trò, tự khóa hoặc tự ngừng sử dụng chính mình |
| 403 | `STEP_UP_FAILED` | Mật khẩu xác nhận của người thao tác không đúng (không dùng 401 để frontend không nhầm với token hết hạn) |
| 403 | `PASSWORD_EXPIRED` | Mật khẩu tạm đã hết hạn, phải gửi yêu cầu cấp lại |
| 404 | `NOT_FOUND` | Không tìm thấy, hoặc tài nguyên không thuộc về nhà cung cấp đang đăng nhập |
| 409 | `USERNAME_EXISTS` | Tên đăng nhập đã tồn tại |
| 409 | `PARTNER_ALREADY_HAS_ACCOUNT` | Đối tượng nhập này đã có tài khoản |
| 409 | `REQUEST_ALREADY_DECIDED` | Yêu cầu cấp lại mật khẩu đã được xử lý |
| 409 | `ROLE_CHANGE_NOT_ALLOWED` | Đổi giữa vai trò Nhà cung cấp và vai trò nội bộ, hoặc đổi `partnerId` |
| 409 | `LAST_GENERAL_ACCOUNTANT` | Thao tác làm hệ thống không còn Kế toán tổng hợp đang hoạt động |
| 409 | `INVALID_STATUS_TRANSITION` | Chuyển trạng thái tài khoản không hợp lệ |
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
Lỗi: 400, 401, 403 (`ACCOUNT_LOCKED`, `PASSWORD_EXPIRED`), 429.

Mọi phản hồi chứa token hoặc mật khẩu tạm có header `Cache-Control: no-store`.

### POST /auth/refresh (cookie refresh token)

Trả access token mới và thay refresh token mới trong cookie (xoay vòng). Dùng lại refresh token cũ bị coi là bị đánh cắp và thu hồi cả nhóm phiên.

Hai yêu cầu làm mới đến gần nhau (trong `REFRESH_REUSE_GRACE_SECONDS`, ví dụ hai tab cùng làm mới) không bị coi là dùng lại. Ngoài khoảng đó, dùng lại token cũ ghi sự kiện `REFRESH_REUSE_DETECTED`.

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
| POST | `/users/:id/unlock` | Mở khóa, chỉ áp dụng cho tài khoản `LOCKED` |
| POST | `/users/:id/disable` | Ngừng sử dụng (thay cho xóa), thu hồi mọi phiên |
| POST | `/users/:id/enable` | Kích hoạt lại tài khoản `DISABLED` |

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
- Không có endpoint xóa người dùng. Tài liệu yêu cầu lưu vết người thực hiện (câu hỏi 13), nên tài khoản không bị xóa cứng. Ngừng sử dụng bằng `disable`.

### Đổi vai trò (PATCH /users/:id)

Request, các trường đều không bắt buộc:
```json
{
  "fullName": "Nguyen Van A",
  "roleCode": "GENERAL_ACCOUNTANT",
  "reason": "Chuyen cong tac sang ke toan tong hop",
  "currentPassword": "********"
}
```

| Quy tắc | Chi tiết |
|---|---|
| Lý do | Bắt buộc khi đổi `roleCode`, tối thiểu 5 ký tự |
| Xác nhận mật khẩu | Bắt buộc `currentPassword` (mật khẩu của người đang thao tác) khi vai trò cũ hoặc vai trò mới thuộc nhóm nhạy cảm `SENSITIVE_ROLES` (mặc định `GENERAL_ACCOUNTANT`, `DIRECTOR`). Sai mật khẩu trả 403 `STEP_UP_FAILED`, có giới hạn số lần thử |
| Tự đổi vai trò | Không được, 403 `CANNOT_CHANGE_OWN_ROLE` |
| Nhà cung cấp | Không đổi giữa `SUPPLIER` và vai trò nội bộ, không đổi `partnerId`. Cần đổi thì ngừng sử dụng tài khoản cũ và tạo tài khoản mới. 409 `ROLE_CHANGE_NOT_ALLOWED` |
| Kế toán tổng hợp cuối cùng | Không được hạ vai trò khi đó là Kế toán tổng hợp đang hoạt động duy nhất, 409 `LAST_GENERAL_ACCOUNTANT` |
| Hiệu lực | Thu hồi mọi phiên của tài khoản bị đổi, quyền mới có hiệu lực ngay ở request kế tiếp |
| Nhật ký | Ghi `ROLE_CHANGED` với vai trò cũ, vai trò mới, lý do, người thao tác |

### Chuyển trạng thái tài khoản

| Từ | Sang | Thao tác |
|---|---|---|
| `ACTIVE` | `LOCKED` | `lock` |
| `LOCKED` | `ACTIVE` | `unlock` |
| `ACTIVE`, `LOCKED` | `DISABLED` | `disable`, bắt buộc `reason`, cần `currentPassword` nếu tài khoản bị ngừng thuộc nhóm nhạy cảm |
| `DISABLED` | `ACTIVE` | `enable` |

Các chuyển trạng thái khác trả 409 `INVALID_STATUS_TRANSITION`. Không được tự khóa hoặc tự ngừng sử dụng chính mình, không được khóa hoặc ngừng sử dụng Kế toán tổng hợp đang hoạt động cuối cùng. Mọi thao tác thu hồi phiên và ghi `ACCOUNT_LOCKED`, `ACCOUNT_UNLOCKED`, `ACCOUNT_DISABLED`, `ACCOUNT_ENABLED`.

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
  "expiresAt": "2026-11-05T09:00:00Z",
  "note": "Chỉ hiển thị một lần. Người dùng phải đổi mật khẩu khi đăng nhập"
}
```

Khi duyệt, hệ thống đặt mật khẩu tạm (chỉ lưu bản băm, có hạn dùng `TEMP_PASSWORD_TTL_HOURS`), bắt buộc đổi mật khẩu ở lần đăng nhập sau, thu hồi mọi phiên của tài khoản, và ghi sự kiện. Từ chối: request `{ "reason": "..." }` (không bắt buộc). Lỗi: 403, 404, 409 `REQUEST_ALREADY_DECIDED`.

BA yêu cầu "mật khẩu mới được lưu trong mục thông báo". Nhóm đề xuất chỉ hiển thị mật khẩu một lần cho Kế toán tổng hợp thay vì lưu dạng đọc được. Chờ BA xác nhận (câu hỏi 28).

Chuông thông báo ở header (frontend `features/notifications/NotificationBell.tsx`) dùng chính API danh sách `PENDING` cho người có `user:manage`. Badge đếm số yêu cầu chưa xem theo `id`, bền theo từng username trong `localStorage` (`wms_seen_reset_<username>`, giữ tối đa 200 id). Hook `useResetNotifications` poll mỗi 10 giây và refetch khi `window focus` / `visibilitychange` để gần realtime mà không cần F5 hay websocket. Mở dropdown gọi `markAllSeen()` để tắt badge, bấm vào item hoặc nút "Xem và duyệt yêu cầu" điều hướng tới `${ROUTES.userPermissions}?tab=reset-requests`. Frontend test: `notification.test.ts` (badge chưa xem, gộp id, định dạng giờ vi-VN).

## 5. Vai trò và quyền (chỉ đọc, cần `user:manage`)

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/roles` | Danh sách vai trò kèm quyền |
| GET | `/permissions` | Danh sách quyền |

Vai trò và ma trận quyền được thay đổi bằng seed và migration, không có API sửa.

## 6. Quy tắc dữ liệu

| Trường | Quy tắc |
|---|---|
| `username` | 4 đến 50 ký tự, chữ thường, số, `.`, `_`, `-` (riêng đăng nhập chấp nhận chữ HOA và tự chuẩn hóa `trim().toLowerCase()` trước khi kiểm tra) |
| `password` | Độ dài tối thiểu theo cấu hình (mặc định 10 ký tự), tối đa `PASSWORD_MAX_LENGTH` (mặc định 128), không trùng tên đăng nhập |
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
| `LOGIN_USER_MAX_ATTEMPTS` | `20` | Số lần đăng nhập sai tối đa cho một tên đăng nhập, tính trên mọi IP |
| `LOGIN_USER_WINDOW_MINUTES` | `15` | Cửa sổ thời gian của giới hạn theo tên đăng nhập |
| `STEP_UP_MAX_ATTEMPTS` | `5` | Số lần nhập sai mật khẩu xác nhận cho thao tác nhạy cảm, trong cửa sổ 15 phút |
| `PASSWORD_MAX_LENGTH` | `128` | Độ dài tối đa của mật khẩu |
| `TEMP_PASSWORD_TTL_HOURS` | `24` | Hạn dùng của mật khẩu tạm |
| `REFRESH_REUSE_GRACE_SECONDS` | `10` | Khoảng ân hạn khi hai yêu cầu làm mới đến cùng lúc |
| `SENSITIVE_ROLES` | `GENERAL_ACCOUNTANT,DIRECTOR` | Vai trò cần xác nhận mật khẩu khi gán hoặc gỡ |
| `TRUST_PROXY_HOPS` | `1` | Số tầng proxy đứng trước backend |
| `COOKIE_SECURE` | `false` (mặc định `true` ở production) | Cờ `Secure` của cookie refresh |
| `SESSION_CLEANUP_RETENTION_DAYS` | `30` | Giữ vết phiên cũ trước khi dọn |
| `SESSION_CLEANUP_INTERVAL_MINUTES` | `60` | Chu kỳ dọn phiên cũ |
| `SWAGGER_ENABLED` | `false` | Chỉ bật khi đồng thời `NODE_ENV=development` VÀ `SWAGGER_ENABLED=true` |
| `SEED_DEV_ACCOUNTS` | `false` | Cho phép seed tài khoản thử ngoài môi trường `development` và `test` |
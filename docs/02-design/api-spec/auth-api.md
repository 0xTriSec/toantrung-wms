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
| GET | `/users/login-history?q=&status=&from=&to=&page=&pageSize=` | Lịch sử đăng nhập (chỉ Kế toán tổng hợp, nguồn `auth_events`) |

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
| GET | `/users/password-reset-requests?status=` | Danh sách yêu cầu. `status` rỗng hoặc `ALL` = **toàn bộ** lịch sử; `PENDING` / `APPROVED` / `REJECTED` = lọc |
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

Danh sách, response 200 (mỗi phần tử):
```json
{
  "id": "d728e0dd-1391-420c-935a-5041121d3e3f",
  "username": "giamdoc01",
  "accountId": "98dd3602-101e-4ace-be4a-13406043abd4",
  "status": "REJECTED",
  "requestedAt": "2026-11-30T16:07:48.054Z",
  "requestIp": "172.20.0.1",
  "decidedAt": "2026-11-30T16:08:23.977Z",
  "decidedBy": "ketoantonghop01",
  "decidedByName": "Kế toán tổng hợp 01",
  "rejectReason": "admin test log"
}
```

| Trường | Ý nghĩa |
|---|---|
| `status` | `PENDING` (chờ duyệt) / `APPROVED` (đã duyệt) / `REJECTED` (đã từ chối) |
| `decidedAt` | Thời điểm quyết định, `null` nếu còn chờ duyệt |
| `decidedBy` / `decidedByName` | Tài khoản và họ tên người quyết định (quan hệ `decidedBy` → `accounts`) |
| `rejectReason` | **Lý do từ chối** do Kế toán tổng hợp nhập; `null` nếu không nhập lý do |

Khi duyệt, hệ thống đặt mật khẩu tạm (chỉ lưu bản băm, có hạn dùng `TEMP_PASSWORD_TTL_HOURS`), bắt buộc đổi mật khẩu ở lần đăng nhập sau, thu hồi mọi phiên của tài khoản, và ghi sự kiện. Từ chối: request `{ "reason": "..." }` (không bắt buộc), lưu vào `password_reset_requests.reject_reason`. Lỗi: 400 `VALIDATION_ERROR` (khi `status` lọc không hợp lệ), 403, 404, 409 `REQUEST_ALREADY_DECIDED`.

### 4.1 Lịch sử yêu cầu cấp lại mật khẩu (bổ sung 2026-11-30)

**Vấn đề gốc:** bảng "Yêu cầu cấp lại mật khẩu" chỉ tải `status=PENDING` và API **không trả** `rejectReason` / `decidedBy`. Kết quả: sau khi Kế toán tổng hợp từ chối, yêu cầu **biến mất khỏi bảng** và lý do từ chối **không tra được ở bất kỳ đâu** (bảng `auth_events` có sự kiện `PASSWORD_RESET_REJECTED` nhưng trang "Lịch sử đăng nhập" chỉ đọc `LOGIN_SUCCESS` / `LOGIN_FAILED`; trang Nhật ký hoạt động `/audit-log` đọc bảng `audit_logs` — hai nguồn tách biệt).

**Quyết định thiết kế:** nguồn sự thật của luồng này là bảng `password_reset_requests`; **không** ghi thêm vào `audit_logs` để tránh log trùng và tránh ảnh hưởng lịch sử các chứng từ khác.

| Nơi | Thay đổi |
|---|---|
| BE `listResetRequests(status?)` | Mặc định (`status` rỗng / `ALL`) trả **toàn bộ** lịch sử thay vì chỉ `PENDING`; validate `status` ∈ {ALL, PENDING, APPROVED, REJECTED}, sai → 400 `VALIDATION_ERROR`; trả thêm `decidedAt`, `decidedBy`, `decidedByName`, `rejectReason` (**additive**, không đổi contract) |
| BE schema | Thêm quan hệ `PasswordResetRequest.decidedBy` → `accounts` (FK `decided_by_id`, `ON DELETE SET NULL` để giữ dòng lịch sử khi xoá tài khoản) + migration `20261130162319_add_reset_request_decided_by_fk` |
| FE `ResetRequestsPage.tsx` | Bộ lọc trạng thái (mặc định **Tất cả trạng thái**); cột **Người xử lý**, **Thời gian xử lý**, **Lý do từ chối**; badge màu theo trạng thái; yêu cầu `PENDING` xếp lên trên; yêu cầu đã xử lý chỉ hiện "Đã xử lý" (không còn nút Duyệt/Từ chối) |

**Không đổi:** endpoint, phương thức HTTP, tên route, tên bảng/cột DB, logic duyệt/từ chối, tab "Lịch sử đăng nhập", trang Nhật ký hoạt động `/audit-log`, ma trận quyền.

### 4.2 Tắt ETag của API (bổ sung 2026-11-30)

Express mặc định sinh header `ETag` cho mọi response. Khi shape response thay đổi (thêm/bớt field — ví dụ thêm `rejectReason`), browser gửi `If-None-Match` và nhận `304 Not Modified` → axios đọc `res.data` **rỗng** mà **không có lỗi rõ ràng** → bảng hiển thị trống dù API trả 200 với dữ liệu.

Đây là lỗi **chung của toàn hệ thống**, không riêng tính năng này: bất kỳ API nào đổi shape response đều có nguy cơ client đọc cache cũ. `main.ts` đã đặt `app.getHttpAdapter().getInstance().set('etag', false)` để API trả dữ liệu mới mỗi lần. Tài nguyên tĩnh (JS/CSS) vẫn được cache bởi nginx với `Cache-Control: public, immutable` — không ảnh hưởng.

Test hồi quy: `backend/src/modules/user-role/reset-request-history.spec.ts` (8 case), `frontend/src/features/user-role/resetRequestsPage.test.tsx` (7 case).


BA yêu cầu "mật khẩu mới được lưu trong mục thông báo". Nhóm đề xuất chỉ hiển thị mật khẩu một lần cho Kế toán tổng hợp thay vì lưu dạng đọc được. Chờ BA xác nhận (câu hỏi 28).

Chuông thông báo ở header (frontend `features/notifications/NotificationBell.tsx`) dùng chính API danh sách `PENDING` cho người có `user:manage`. Badge đếm số yêu cầu chưa xem theo `id`, bền theo từng username trong `localStorage` (`wms_seen_reset_<username>`, giữ tối đa 200 id). Hook `useResetNotifications` poll mỗi 10 giây và refetch khi `window focus` / `visibilitychange` để gần realtime mà không cần F5 hay websocket. Mở dropdown gọi `markAllSeen()` để tắt badge, bấm vào item hoặc nút "Xem và duyệt yêu cầu" điều hướng tới `${ROUTES.userPermissions}?tab=reset-requests`. Frontend test: `notification.test.ts` (badge chưa xem, gộp id, định dạng giờ vi-VN).

## 5. Vai trò và quyền (chỉ đọc, cần `user:manage`)

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/roles` | Danh sách vai trò kèm quyền |
| GET | `/permissions` | Danh sách quyền |

Vai trò và ma trận quyền được thay đổi bằng seed và migration, không có API sửa.

### Lịch sử đăng nhập (cần `user:manage`, chỉ Kế toán tổng hợp)

`GET /users/login-history?q=&status=&from=&to=&page=&pageSize=` đọc từ bảng `auth_events`
sẵn có (`type` = `LOGIN_SUCCESS` / `LOGIN_FAILED`), mới nhất lên đầu. Không tạo bảng mới,
không migration.

| Tham số | Ý nghĩa |
|---|---|
| `q` | Tìm theo tài khoản / họ tên (khớp `username_attempted`, `account.username`, `account.fullName`) |
| `status` | `SUCCESS` (ánh xạ `LOGIN_SUCCESS`) hoặc `FAILED` (ánh xạ `LOGIN_FAILED`) |
| `from` / `to` | Khoảng thời gian ISO (lọc `createdAt`) |
| `page`, `pageSize` | Phân trang (`pageSize` tối đa 100) |

Mỗi dòng trả: `username`, `fullName`, `createdAt`, `ip`, `ipKind`, `browser`, `browserVersion`, `os`,
`status` (`SUCCESS` / `FAILED`), `failReason` (`INVALID_CREDENTIALS` / `ACCOUNT_LOCKED` /
`ACCOUNT_DISABLED` / `PASSWORD_EXPIRED`, `null` khi thành công, `"Không xác định"` ở UI khi
bản ghi cũ thiếu `detail.reason`). Trình duyệt/HĐH được tách
thuần từ `User-Agent` ở backend (Edge/Chrome/Firefox/Safari/IE + Windows/macOS/iOS/Android/Linux),
không thêm dependency mới. UA không nhận dạng được (vd. PowerShell, script) thì `browser = null`,
UI hiện "Không xác định", không tự điền giá trị giả.

Bảo mật & IP (xác minh bằng thí nghiệm, không suy đoán): luồng thật là
Browser → Nginx (`frontend:5173`) → Backend (`backend:3000`).
`docker network inspect` cho subnet `172.20.0.0/16`, gateway `172.20.0.1`;
Docker Desktop NAT che IP thật của máy client nên Nginx chỉ thấy
`$remote_addr = 172.20.0.1` và Backend chỉ nhận được gateway này — đó KHÔNG phải
IP máy người dùng. Backend dùng `resolveClientIp()` (`backend/src/common/ip.util.ts`):
chuẩn hoá `::ffff:x.x.x.x` → `x.x.x.x`, chỉ tin `req.ip` đã qua `trust proxy = 1` hop
Nginx đáng tin (header giả qua Nginx bị loại — thí nghiệm C), và fail-closed khi gọi
thẳng `backend:3000` (socket gateway được ưu tiên, thí nghiệm B/F1 chứng minh header giả
`9.9.9.9` bị loại). `GET /users/login-history` trả thêm `ipKind` để UI minh bạch:
`DOCKER_GATEWAY` (ghi chú "Gateway Docker (IP thật bị NAT che)"),
`LOOPBACK` (`::1`/`127.0.0.1` khi bypass Nginx),
`PRIVATE_LAN` (IP LAN thật, chỉ thấy khi backend chạy ngoài Docker),
`PUBLIC`, `UNKNOWN` (hiện "Không xác định", không bịa IP).
Lịch sử cũ giữ nguyên bản gốc trong DB, chỉ phân loại lúc đọc. Không ghi mật khẩu, JWT hay
refresh token — `auth_events` chỉ lưu `ip` / `userAgent` / `usernameAttempted`.

Phân quyền: route nằm trong `UserRoleController` phủ `@RequirePermissions('user:manage')`
ở cấp class nên mọi vai trò thiếu `user:manage` (Kế toán kho, Giám đốc, Kinh doanh, NCC)
gọi trực tiếp đều 403. Frontend khóa lớp thứ hai ở cấp tab trong `AuditLog.tsx`
(`canViewLoginHistory = permissions.includes('user:manage')`). Tab hiển thị tại
`/audit-log/permissions` ở vị trí thứ 2 (Người dùng → Lịch sử đăng nhập → Vai trò & phân quyền
→ Yêu cầu cấp lại mật khẩu). Test: `backend/src/modules/user-role/login-history.spec.ts`
(8 cases: tách UA, map trạng thái, không lộ secret, lọc `FAILED`, 400 khi sai `status`/thời gian).

### Cảnh báo an ninh đăng nhập thất bại theo IP (cần `user:manage`, chỉ Kế toán tổng hợp)

Chốt BA 22/11/2026: cùng một IP thất bại ≥ 5 lần trong 15 phút (`LOGIN_MAX_ATTEMPTS` /
`LOGIN_WINDOW_MINUTES` tái dùng từ throttle) thì hệ thống tạo cảnh báo (không chặn luồng đăng nhập).

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/security-alerts?status=&page=&pageSize=` | Danh sách cảnh báo, `unreadCount` do BE đếm (không dùng localStorage) |
| PATCH | `/security-alerts/:id/read` | Đánh dấu đã đọc 1 cảnh báo |
| PATCH | `/security-alerts/read-all` | Đánh dấu đã đọc toàn bộ |

Nguồn đếm: bảng `auth_events` sẵn có (`LOGIN_FAILED` / `LOGIN_SUCCESS`, reset khi có
`LOGIN_SUCCESS` cùng IP — cùng ngữ nghĩa với `LoginThrottleService` nên không lệch ngưỡng chặn).
Lưu trữ: bảng mới `security_alerts` (`ip`, `ipKind`, `failureCount`, `windowMinutes`,
`firstSeenAt`, `lastSeenAt`, `usernames[]`, `status UNREAD/READ`, `readAt/readById`) +
migration `20261122000000_security_alerts`. Hook `AuthService.login()` gọi
`SecurityAlertService.evaluateAfterFailure(ip, username)` sau mỗi `LOGIN_FAILED` (4 nhánh:
sai tài khoản, sai mật khẩu, khóa/ngừng, mật khẩu tạm hết hạn); lỗi cảnh báo không chặn đăng nhập.

Chống spam: unique từng phần `security_alerts_one_unread_per_ip` — mỗi IP tối đa 1 `UNREAD`;
lần 6+ `UPDATE` cảnh báo đó (số lần, mốc mới, gộp username tối đa 20), không `INSERT` mới;
đua đồng thời `P2002` thì gộp vào bản thắng. `LOGIN_SUCCESS` reset đếm nên văn phòng chung IP
không bị cảnh báo oan. Bỏ qua IP null (không tạo cảnh báo); IP gateway Docker `172.20.0.1`
vẫn đếm/gộp nhưng ghi rõ `ipKind=DOCKER_GATEWAY` để KTT không nhầm là IP attacker.
Không lưu mật khẩu/JWT/token — chỉ IP, số lần, cửa sổ, mốc thời gian, danh sách username.

Phân quyền: controller phủ `@RequirePermissions('user:manage')` — chỉ GENERAL_ACCOUNTANT có
quyền này (DIRECTOR không có nên tự 403, không cần quyền mới). BOLA: `id` là uuid nội bộ,
không chứa accountId nên không lộ dữ liệu chéo; người nhận cố định, client không tự đổi được.
Frontend: chuông `NotificationBell.tsx` gộp badge `unseenCount (reset) + unreadCount (alert)`;
mở chuông chỉ refresh, KHÔNG tự mark-read — bấm từng cảnh báo (đánh dấu đã đọc + sang tab
Lịch sử đăng nhập) hoặc "Đánh dấu đã đọc toàn bộ cảnh báo". Chỉ `canManageUser` mới fetch/hiển thị.
Test: `security-alert.service.spec.ts` (7 cases: 1–4 không tạo, lần 5 tạo + gộp username,
6+ update không insert, IP null bỏ qua, success reset đếm, IP khác tạo riêng, P2002 gộp)
+ `securityAlert.service.test.ts` (3 cases FE).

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
# Hướng dẫn tích hợp Authentication

Dành cho Backend và Frontend các module khác. Chi tiết API xem `docs/02-design/api-spec/auth-api.md`.

## 1. Backend dùng guard thế nào

Mặc định mọi endpoint đều phải đăng nhập (`JwtAuthGuard` toàn cục).

```ts
// Endpoint công khai duy nhất mới thêm @Public()
@Public()
@Get('public-stuff')
findPublic() { ... }

// Endpoint cần quyền: thêm @RequirePermissions
@RequirePermissions('journal:cancel')
@Delete('journal/:id')
cancelJournal(@CurrentUser() user: AuthUser) { ... }

// Lấy người dùng hiện tại
@Get('me-stuff')
myStuff(@CurrentUser() user: AuthUser) {
  // user = { id, username, fullName, role, partnerId, permissions, mustChangePassword }
}
```

Quy tắc:
- Kiểm tra quyền luôn ở backend, không tin frontend.
- Tài khoản bị khóa (`LOCKED`/`DISABLED`) mất quyền ngay ở lần request tiếp theo (kiểm tra trong `JwtStrategy.validate`).
- Đổi vai trò có hiệu lực ngay (quyền đọc trực tiếp từ DB trong `JwtStrategy.validate`, không cache; đổi vai trò đồng thời thu hồi mọi phiên trong `UserRoleService.updateUser`).
- Tài khoản có `mustChangePassword = true` chỉ được gọi `/auth/me`, `/auth/change-password`, `/auth/logout`, `/auth/refresh` (do `MustChangePasswordGuard` chặn, trả `403 PASSWORD_CHANGE_REQUIRED`).

### Quy tắc từ chối mặc định (Giai đoạn 1.1)

Mọi endpoint phải có đúng một trong ba dấu hiệu, thiếu hoặc thừa đều trả `403 FORBIDDEN` và ghi log cảnh báo (`PermissionsGuard`):

- `@Public()` — chỉ dùng cho `POST /auth/login`, `POST /auth/forgot-password`.
- `@AuthenticatedOnly()` — chỉ dùng cho `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password` (decorator mới, không thay `JwtAuthGuard`).
- `@RequirePermissions('...')` — mọi endpoint còn lại (ví dụ `user:manage` cho `/users`, `journal:cancel` cho hủy nhật ký).

Khi thêm module mới, backend bắt buộc khai báo một trong ba dấu hiệu ngay từ đầu. Kiểm thử `permissions-guard.spec.ts` tự duyệt toàn bộ route và khẳng định mỗi route có đúng một dấu hiệu — thêm endpoint quên khai báo sẽ rớt test này.

### Đổi vai trò và ngừng sử dụng tài khoản (Giai đoạn 2B)

Chỉ tài khoản có `user:manage` (Kế toán tổng hợp) được gọi. Quy tắc đầy đủ xem `auth-api.md` mục 3, tóm tắt để tích hợp:

- `PATCH /users/:id` đổi vai trò bắt buộc `reason` tối thiểu 5 ký tự. Vai trò cũ hoặc mới thuộc nhóm nhạy cảm (`SENSITIVE_ROLES`, mặc định `GENERAL_ACCOUNTANT,DIRECTOR`, đổi được bằng cấu hình) thì bắt buộc `currentPassword` của người thao tác; sai trả `403 STEP_UP_FAILED` (không dùng 401 để frontend không nhầm với token hết hạn và tự refresh).
- Chặn: tự đổi vai trò chính mình (`403 CANNOT_CHANGE_OWN_ROLE`), đổi giữa `SUPPLIER` và vai trò nội bộ hoặc đổi `partnerId` (`409 ROLE_CHANGE_NOT_ALLOWED`), hạ vai trò / khóa / ngừng sử dụng Kế toán tổng hợp đang hoạt động cuối cùng (`409 LAST_GENERAL_ACCOUNTANT`), tự khóa hoặc tự ngừng sử dụng chính mình (`403 CANNOT_CHANGE_OWN_ROLE`), chuyển trạng thái ngoài bảng (`409 INVALID_STATUS_TRANSITION`).
- Trạng thái: `ACTIVE → LOCKED` (`lock`), `LOCKED → ACTIVE` (`unlock`, chỉ đúng `LOCKED`), `ACTIVE/LOCKED → DISABLED` (`disable`, bắt buộc `reason`), `DISABLED → ACTIVE` (`enable`). Không có `DELETE /users/:id` — xóa cứng bị cấm để giữ vết người thực hiện (trả 404).
- Mọi thao tác đổi vai trò / khóa / ngừng sử dụng đều thu hồi toàn bộ phiên của tài khoản bị tác động; `JwtStrategy.validate` đọc vai trò và trạng thái từ DB mỗi request nên quyền mới có hiệu lực ngay ở request kế tiếp, không cần đăng nhập lại.
- Sự kiện ghi vào `auth_events`: `ROLE_CHANGED` (vai trò cũ, mới, lý do, người thao tác), `ACCOUNT_DISABLED`, `ACCOUNT_ENABLED`, `ACCOUNT_LOCKED`, `ACCOUNT_UNLOCKED`. Không ghi mật khẩu.
- Frontend (`UserListPage`): hiển thị tên vai trò/trạng thái tiếng Việt qua file dùng chung `roleLabels.ts`; cột Thao tác chỉ có Sửa, Khóa/Mở khóa, Ngừng sử dụng/Kích hoạt lại (không nút Xóa); vô hiệu hóa kèm giải thích ngắn trên dòng của chính mình; ô Lý do chỉ hiện khi đổi vai trò, ô mật khẩu xác nhận chỉ hiện khi vai trò cũ/mới nhạy cảm; ánh xạ mã lỗi mới trong `authErrors.ts` (`CANNOT_CHANGE_OWN_ROLE`, `ROLE_CHANGE_NOT_ALLOWED`, `LAST_GENERAL_ACCOUNTANT`, `STEP_UP_FAILED`, `INVALID_STATUS_TRANSITION`, `PASSWORD_EXPIRED`) — riêng `STEP_UP_FAILED` không kích hoạt refresh hay chuyển về trang đăng nhập.

### Cách sinh JWT_SECRET

Khóa phải tối thiểu 32 byte, không dùng giá trị mẫu trong `.env.example` (bắt đầu bằng `replace-with`). Ứng dụng từ chối khởi động ở mọi môi trường trừ `NODE_ENV=test` nếu vi phạm. Sinh khóa trên máy cá nhân rồi điền vào `.env` (file này đã gitignore, không commit):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

`JwtStrategy` ghim `algorithms: ['HS256']` kèm `issuer: toantrung-wms-auth`, `audience: toantrung-wms-fe` (đọc từ `JWT_ISSUER`/`JWT_AUDIENCE`).

### Cách đặt trust proxy (Giai đoạn 1.4)

Backend đứng sau 1 tầng nginx nên `main.ts` cấu hình `trust proxy` đúng số tầng (`TRUST_PROXY_HOPS`, mặc định `1`), không tin mù quáng `X-Forwarded-For`. Nginx phải gửi `X-Forwarded-For` sang backend. Nhờ đó `req.ip` mới là IP thật của client để giới hạn tốc độ đếm riêng từng IP — hai IP khác nhau qua cùng proxy có bộ đếm riêng (đã có kiểm thử xác nhận). Kiểm tra `docker-compose.yml` không nạp giá trị mẫu thành khóa thật.

### Quy trình duyệt cấp lại mật khẩu

1. Người quên mật khẩu gửi `POST /auth/forgot-password` (luôn trả 202 cùng nội dung để chống dò tài khoản).
2. Kế toán tổng hợp thấy chuông đỏ ở header mà không cần F5: `NotificationBell` chỉ render khi có `user:manage`, poll `GET /users/password-reset-requests?status=PENDING` mỗi 10 giây và refetch khi `window focus` / tab `visible` trở lại.
3. Mở dropdown chuông tự đánh dấu đã xem (lưu `wms_seen_reset_<username>` trong `localStorage`, tối đa 200 id) để tắt badge; bấm vào từng dòng hoặc nút "Xem và duyệt yêu cầu" sang `${ROUTES.userPermissions}?tab=reset-requests` để duyệt.
3. Kế toán tổng hợp **xác minh danh tính người yêu cầu** (gọi điện / gặp trực tiếp theo quy trình nội bộ) trước khi chuyển mật khẩu tạm — mật khẩu tạm chỉ hiển thị một lần trong response duyệt (`Cache-Control: no-store`), không lưu dạng đọc được, không ghi vào log.
4. Duyệt (`approve`) sinh mật khẩu tạm có hạn dùng (`TEMP_PASSWORD_TTL_HOURS`, mặc định 24 giờ), bắt buộc đổi ở lần đăng nhập sau; quá hạn thì đăng nhập trả `403 PASSWORD_EXPIRED` và phải gửi yêu cầu mới. Từ chối (`reject`) có thể kèm lý do. Yêu cầu đã xử lý mà duyệt/từ chối tiếp thì trả `409 REQUEST_ALREADY_DECIDED`.

## 2. Bộ lọc nhà cung cấp (bắt buộc)

Module nào truy vấn dữ liệu của nhà cung cấp phải dùng helper `partnerScope(user)`:

```ts
import { partnerScope } from 'src/common/partner-scope';

const scope = partnerScope(user); // SUPPLIER -> { partnerId }, vai trò khác -> {}
// Dùng scope.partnerId để lọc WHERE, không lấy partnerId từ query/body client
```

Ví dụ kiểm thử đã chứng minh nhà cung cấp A (`KH0012`) không đọc được dữ liệu của B (`KH0034`): xem `src/common/partner-scope.spec.ts`.

## 3. Frontend dùng quyền thế nào

```tsx
import { useAuth, usePermission } from '@/features/auth/AuthContext';
import { RequirePermission } from '@/features/auth/guards';

function Menu() {
  const { user } = useAuth();
  const canManageUser = usePermission('user:manage');
  // Menu chỉ hiện mục user:manage khi có quyền
}

<RequirePermission code="user:manage">
  <UserListPage />
</RequirePermission>
```

- Access token chỉ giữ trong bộ nhớ (`services/api.ts`), không lưu `localStorage`.
- Khi tải lại trang, gọi `refreshMe()` (refresh rồi `GET /auth/me`) để dựng lại user và menu.
- Khi gặp 401, lớp `api` tự gọi `/auth/refresh` đúng 1 lần, nhiều request đồng thời dùng chung 1 lần refresh; thất bại thì về `/login`.
- Liên kết "Quên mật khẩu" ở trang đăng nhập luôn hiện thông báo chung, không lộ tài khoản có tồn tại hay không.

## 4. Tài khoản thử (môi trường phát triển)

Seed ở `backend/prisma/seed.ts` (mật khẩu dev `Password123`, không dùng ở production):

| Tên đăng nhập | Vai trò | Ghi chú |
|---|---|---|
| `ketoankho01` | WAREHOUSE_ACCOUNTANT | Kế toán kho |
| `ketoantonghop01` | GENERAL_ACCOUNTANT | Kế toán tổng hợp, có `user:manage` |
| `giamdoc01` | DIRECTOR | Duyệt lệnh xuất |
| `kinhdoanh01` | SALES | Chỉ xem đơn xuất |
| `ncc-abc01` | SUPPLIER | Mã KH `KH0012` |
| `ncc-xyz01` | SUPPLIER | Mã KH `KH0034`, dùng để kiểm tra cách ly dữ liệu |

Tài khoản Kế toán tổng hợp đầu tiên ở production đọc từ `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD`, bắt buộc đổi mật khẩu ở lần đăng nhập đầu. Quy trình chi tiết xem mục 4.1 dưới đây.

### 4.1. Đăng nhập lần đầu bằng tài khoản Kế toán tổng hợp (production)

Áp dụng cho môi trường thật (`NODE_ENV` rỗng, `staging`, `production`, hoặc bất kỳ giá trị nào khác `development`/`test` mà không bật `SEED_DEV_ACCOUNTS=true`). Logic thật nằm ở `backend/prisma/seed.ts`, `backend/src/common/must-change-password.guard.ts` và `backend/src/modules/auth/auth.service.ts`.

**Bước 1 — Đặt tài khoản admin trong `backend/.env` (không commit file này).**

```env
SEED_ADMIN_USERNAME=ketoantonghop_admin
SEED_ADMIN_PASSWORD=<mat-khau-manh-toi-thieu-10-ky-tu>
```

Quy tắc seed kiểm tra (môi trường thật):
- Thiếu một trong hai biến thì seed dừng với lỗi `thiếu SEED_ADMIN_USERNAME/SEED_ADMIN_PASSWORD`.
- Mật khẩu thuộc danh sách yếu (`replace-with-strong-password`, `Password123`, `password`, `123456`, chuỗi rỗng) hoặc ngắn hơn 10 ký tự thì seed dừng với lỗi `quá yếu hoặc là giá trị mặc định`.
- Tên đăng nhập được chuẩn hóa `trim().toLowerCase()` trước khi lưu, khi đăng nhập cũng chuẩn hóa tương tự.
- Tài khoản admin luôn tạo với vai trò `GENERAL_ACCOUNTANT`, `mustChangePassword = true`.

**Bước 2 — Chạy migration rồi chạy seed từ thư mục `backend`.**

```powershell
cd backend
npx prisma migrate deploy
npm run prisma:seed
```

Kết quả đúng:
- Log `Seed OK: 5 roles, 21 permissions...` và dòng `Seed môi trường thật: chỉ tạo vai trò, quyền và tài khoản Kế toán tổng hợp đầu tiên, không tạo tài khoản thử`.
- Không có 6 tài khoản thử `ketoankho01`, `ketoantonghop01`, `giamdoc01`, `kinhdoanh01`, `ncc-abc01`, `ncc-xyz01` trong môi trường thật.

Lưu ý chạy lại seed: `upsert` với `update: {}` nên nếu tài khoản admin đã tồn tại thì seed không đặt lại mật khẩu và không bật lại `mustChangePassword`. Muốn đặt lại phải dùng chức năng quản lý người dùng hoặc xử lý trực tiếp trên DB theo quy trình nội bộ.

**Bước 3 — Đăng nhập lần đầu.**

```http
POST /api/v1/auth/login
Content-Type: application/json

{ "username": "ketoantonghop_admin", "password": "<mat-khau-seed>" }
```

Response 200 có dạng (refresh token nằm trong cookie `HttpOnly`, không nằm trong body):

```json
{
  "accessToken": "eyJ...",
  "expiresIn": 900,
  "user": {
    "username": "ketoantonghop_admin",
    "role": "GENERAL_ACCOUNTANT",
    "mustChangePassword": true
  }
}
```

Thấy `user.mustChangePassword = true` là đúng. Tài khoản lúc này vẫn bị `MustChangePasswordGuard` giới hạn: chỉ được gọi `GET /api/v1/auth/me`, `POST /api/v1/auth/change-password`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/refresh`. Gọi bất kỳ API nghiệp vụ nào khác (ví dụ `GET /api/v1/users`) đều trả:

```json
{ "statusCode": 403, "code": "PASSWORD_CHANGE_REQUIRED", "message": "Bạn phải đổi mật khẩu trước khi tiếp tục" }
```

**Bước 4 — Đổi mật khẩu ngay, dùng chính access token vừa đăng nhập.**

```http
POST /api/v1/auth/change-password
Authorization: Bearer <accessToken>
Content-Type: application/json

{ "currentPassword": "<mat-khau-seed>", "newPassword": "<mat-khau-moi>" }
```

Quy tắc `auth.service.ts` và `auth.dto.ts`:
- `currentPassword`: 1 đến 128 ký tự, phải đúng mật khẩu seed.
- `newPassword`: tối thiểu `PASSWORD_MIN_LENGTH` (mặc định 10 ký tự), tối đa 128 ký tự, không được trùng tên đăng nhập (so sánh không phân biệt hoa thường).
- Thành công trả 204, không có body. Hệ thống đặt `mustChangePassword = false`, xóa `tempPasswordExpiresAt`, thu hồi mọi phiên khác và ghi sự kiện `PASSWORD_CHANGED`.

**Bước 5 — Đăng nhập lại và kiểm tra.**

1. Trên giao diện, `LoginPage` kiểm tra `user.mustChangePassword`: nếu `true` thì chuyển sang `/doi-mat-khau`, nếu `false` thì vào `/`. `RequireAuth` cũng chặn: đang có `mustChangePassword = true` mà ở trang khác `/doi-mat-khau` thì bị chuyển về `/doi-mat-khau`.
2. `ChangePasswordPage` gọi `POST /api/v1/auth/change-password`, thành công thì gọi `logout()` rồi về `/login`. Vì vậy sau khi đổi mật khẩu phải đăng nhập lại bằng mật khẩu mới, xác nhận `user.mustChangePassword = false`.
3. Dùng token mới gọi `GET /api/v1/auth/me` và `GET /api/v1/users`, phải trả 200 thay vì 403.

**Xử lý lỗi thường gặp.**

| Hiện tượng | Nguyên nhân đúng theo code | Cách làm đúng |
|---|---|---|
| `npm run prisma:seed` báo thiếu `SEED_ADMIN_*` | Đang ở môi trường thật nhưng chưa đặt biến | Đặt đủ hai biến trong `backend/.env` rồi chạy lại |
| Seed báo mật khẩu quá yếu hoặc giá trị mặc định | Dùng `replace-with-strong-password`, `Password123`, `password`, `123456` hoặc dưới 10 ký tự | Đặt mật khẩu mạnh tối thiểu 10 ký tự, không dùng giá trị mẫu |
| Login 401 `INVALID_CREDENTIALS` | Sai tên đăng nhập hoặc mật khẩu, không phân biệt ô nào sai | Tên đăng nhập tự chuẩn hóa `trim().toLowerCase()` nên hoa/thường đều được, kiểm tra mật khẩu phân biệt hoa/thường và ký tự đặc biệt cần escape trong JSON |
| Gọi API khác bị 403 `PASSWORD_CHANGE_REQUIRED` | Chưa đổi mật khẩu lần đầu, guard đang chặn đúng | Gọi `POST /api/v1/auth/change-password` như bước 4 rồi thử lại |
| Đổi mật khẩu 400 `VALIDATION_ERROR` | Mật khẩu mới ngắn hơn `PASSWORD_MIN_LENGTH`, dài hơn 128, hoặc trùng tên đăng nhập | Đặt mật khẩu mới 10 đến 128 ký tự, không trùng username |

## 5. Biến môi trường

Xem `.env.example`. Các ngưỡng do IT quyết định, mặc định: access token 900 giây (`ACCESS_TOKEN_TTL_SECONDS`), phiên 8 giờ (`SESSION_TTL_HOURS`), mật khẩu tối thiểu 10 ký tự (`PASSWORD_MIN_LENGTH`), tối đa 128 ký tự (`PASSWORD_MAX_LENGTH`), mật khẩu tạm hạn 24 giờ (`TEMP_PASSWORD_TTL_HOURS`), ân hạn refresh 10 giây (`REFRESH_REUSE_GRACE_SECONDS`), vai trò nhạy cảm (`SENSITIVE_ROLES=GENERAL_ACCOUNTANT,DIRECTOR`), số tầng proxy (`TRUST_PROXY_HOPS=1`), cờ Secure cookie (`COOKIE_SECURE`, mặc định `true` ở production), dọn phiên (`SESSION_CLEANUP_RETENTION_DAYS=30`, `SESSION_CLEANUP_INTERVAL_MINUTES=60`), Swagger (`SWAGGER_ENABLED=false`, chỉ bật khi đồng thời `NODE_ENV=development`), seed tài khoản thử (`SEED_DEV_ACCOUNTS=false`).

Giới hạn đăng nhập đếm theo SỐ LẦN SAI (không đếm lần thành công để văn phòng chung IP NAT không bị khóa oan), thực thi trong `LoginThrottleService` (đọc `auth_events`): `LOGIN_MAX_ATTEMPTS` + `LOGIN_WINDOW_MINUTES` theo IP, `LOGIN_USER_MAX_ATTEMPTS` + `LOGIN_USER_WINDOW_MINUTES` theo tên đăng nhập trên mọi IP. Giới hạn xác nhận mật khẩu nhạy cảm (`STEP_UP_MAX_ATTEMPTS`) dùng cùng cơ chế. `AuthThrottlerGuard` ở tầng HTTP chỉ là lưới an toàn ngưỡng cao chống flood, không thay ngưỡng nghiệp vụ trên.

## 6. Xử lý lỗi chuẩn ở Frontend

Dùng helper chung `src/features/auth/authErrors.ts`:
`toApiError`, `authErrorMessage`, `isNetworkError`.
`LoginPage`, `ForgotPasswordPage`, `ChangePasswordPage` đều dùng chung:
429/`TOO_MANY_ATTEMPTS` → `Thử quá nhiều lần. Vui lòng đợi rồi thử lại.`,
`ACCOUNT_LOCKED` → tài khoản bị khóa,
`PASSWORD_CHANGE_REQUIRED` → phải đổi mật khẩu,
mất mạng → `Không kết nối được máy chủ...`.
`ChangePasswordPage` không tự xóa token/logout thủ công, chỉ gọi API rồi dùng `logout()` chung.

## 7. Trạng thái tài khoản và mật khẩu tạm

`AccountStatus` gồm `ACTIVE | LOCKED | DISABLED`.
`DISABLED` giữ lại để ngừng sử dụng hẳn, không xóa cứng để giữ lịch sử.
Cả `LOCKED` và `DISABLED` đều bị chặn ngay ở `JwtStrategy.validate` và khi đăng nhập trả `403 ACCOUNT_LOCKED`.
`GET /users?status=` chỉ nhận 3 giá trị trên, sai trả `400 VALIDATION_ERROR`.
Mật khẩu tạm khi duyệt reset dài tối thiểu 16 ký tự (`Tmp-` + 9 byte ngẫu nhiên, khoảng 72 bit entropy), chỉ hiển thị một lần.

## 8. Kiểm thử đã có

Backend unit: `password.util.spec`, `partner-scope.spec`, `auth.service.spec` (đổi mật khẩu), `jwt.strategy.spec` (đổi vai trò hiệu lực ngay, LOCKED/DISABLED bị từ chối), `auth-phase2.spec.ts` (mật khẩu tạm hết hạn, ân hạn refresh, `REFRESH_REUSE_DETECTED`), `csrf.util.spec.ts` (Origin/Referer), `permissions-guard.spec.ts` (duyệt toàn bộ route, đúng một dấu hiệu), `user-role.service.spec.ts` (đổi vai trò, ma trận trạng thái).
Backend E2E: `backend/test/auth.e2e-spec.ts` (login sai 401, login đúng + me, refresh xoay vòng + chống dùng lại, forgot-password 202 chung, status sai 400, đổi vai trò hiệu lực ngay, ma trận lock/unlock/disable/enable).
Nghiệm thu Giai đoạn 3 `backend/test/auth-acceptance.e2e-spec.ts` (chạy bắt buộc trên DB test riêng `toantrung_wms_test`, dọn dữ liệu tiền tố `g3_`, giữ nguyên seed): 7 nhóm — login (LOCKED/DISABLED, cùng phản hồi, thiếu trường, `PASSWORD_CHANGE_REQUIRED`), refresh (hết hạn, khóa, thu hồi cả họ, ân hạn 2 tab), ma trận 5 vai trò x 21 quyền (controller chỉ phục vụ test `matrix-test.controller.ts`), giới hạn tốc độ 429 + cách ly theo IP, quên mật khẩu (duyệt/từ chối, duyệt 2 lần 409, mật khẩu tạm hết hạn, bắt buộc đổi), quản lý người dùng (thiếu/trùng `partnerId`, GA cuối cùng, tự khóa, disable/enable, không có `DELETE`), hiệu lực ngay ở request kế tiếp.
CI `.github/workflows/ci.yml`: khi có Pull Request vào `develop` chạy cài đặt, lint, build, unit và E2E (PostgreSQL service), không đặt bí mật thật.
Frontend Vitest: `permissions.test.ts`, `authErrors.test.ts` (ánh xạ lỗi, lỗi mạng), `roleLabels.test.ts` (nhãn tiếng Việt, hiện ô lý do/mật khẩu, ánh xạ mã lỗi 2B).

## 9. Bảng phân quyền chuẩn (5 vai trò x 21 quyền)

Nguồn sự thật: `docs/02-design/authorization-matrix.md` và `backend/prisma/seed.ts` (biến `MATRIX`).
Ký hiệu: `Có` = được phép, `—` = không được phép.

| # | Chức năng | Permission | Kế toán kho | Kế toán tổng hợp | Giám đốc | Kinh doanh | Nhà cung cấp |
|---|---|---|---|---|---|---|---|
| 1 | Xem danh mục vật tư, lô, thành phẩm | `catalog:view` | Có | Có | — | — | — |
| 2 | Thêm, sửa, xóa danh mục | `catalog:manage` | Có | Có | — | — | — |
| 3 | Tạo đơn nhập, ghi nhập, cập nhật trạng thái | `inbound:manage` | Có | Có | — | — | — |
| 4 | Xem đơn và phiếu xuất | `outbound:view` | Có | Có | Có | Có | — |
| 5 | Tạo phiếu xuất (tự tạo) | `outbound:create` | Có | Có | — | — | — |
| 6 | Xác nhận xuất kho | `outbound:confirm` | Có | Có | — | — | — |
| 7 | Duyệt lệnh xuất | `outbound:approve` | — | Có | Có | — | — |
| 8 | Xem và tra cứu nhật ký | `journal:view` | Có | Có | — | — | — |
| 9 | Sửa dòng nhật ký | `journal:update` | — | Có | — | — | — |
| 10 | Hủy dòng nhật ký | `journal:cancel` | — | Có | — | — | — |
| 11 | Xem lịch sử thay đổi | `history:view` | — | Có | — | — | — |
| 12 | Xem tồn kho, thẻ kho | `stock:view` | Có | Có | Có | — | — |
| 13 | Nhập thực kiểm, xác nhận chênh lệch | `stocktake:manage` | Có | Có | — | — | — |
| 14 | Duyệt chênh lệch kiểm kê | `stocktake:approve` | — | Có | — | — | — |
| 15 | Quản lý vật tư thu hồi | `recovery:manage` | Có | Có | — | — | — |
| 16 | Quản lý công cụ dụng cụ | `ccdc:manage` | Có | Có | — | — | — |
| 17 | Điều chỉnh giá | `costing:adjust` | — | Có | — | — | — |
| 18 | Xem đơn nhập của chính mình | `supplier-order:view-own` | — | — | — | — | Có |
| 19 | Xuất báo cáo Excel | `report:export` | Có | Có | Có | — | — |
| 20 | Quản lý tài khoản | `user:manage` | — | Có | — | — | — |
| 21 | Hỏi đáp AI | `ai:use` | Có | Có | — | — | — |

Ghi chú:
- Kế toán tổng hợp có toàn bộ quyền của Kế toán kho, cộng thêm `outbound:approve`, `journal:update`, `journal:cancel`, `history:view`, `stocktake:approve`, `costing:adjust`, `user:manage`.
- Giám đốc có 4 quyền: `outbound:view`, `outbound:approve`, `stock:view`, `report:export`. Mọi endpoint ghi, sửa, hủy khác ngoài duyệt đều trả 403.
- Kinh doanh chỉ có `outbound:view`. Nhà cung cấp chỉ có `supplier-order:view-own` và bị lọc bắt buộc theo `partnerId` qua `partnerScope(user)`.

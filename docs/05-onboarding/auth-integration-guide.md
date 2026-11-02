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

Tài khoản Kế toán tổng hợp đầu tiên ở production đọc từ `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD`, bắt buộc đổi mật khẩu ở lần đăng nhập đầu.

## 5. Biến môi trường

Xem `.env.example`. Các ngưỡng do IT quyết định, mặc định: access token 900 giây, phiên 8 giờ, mật khẩu tối thiểu 10 ký tự, đăng nhập sai 5 lần/15 phút, quên mật khẩu 5 lần/giờ/IP.

Giới hạn đăng nhập gắn trực tiếp vào cấu hình qua `@Throttle` trong `auth.controller.ts`:
`LOGIN_MAX_ATTEMPTS` + `LOGIN_WINDOW_MINUTES` cho `/auth/login`,
`FORGOT_PASSWORD_MAX_PER_HOUR` cho `/auth/forgot-password`.
`AuthThrottlerGuard` theo dõi theo `IP + username` ở login để tránh khóa chéo, các API khác theo IP.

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

Backend unit: `password.util.spec`, `partner-scope.spec`, `auth.service.spec` (đổi mật khẩu), `jwt.strategy.spec` (đổi vai trò hiệu lực ngay, LOCKED/DISABLED bị từ chối).
Backend E2E: `backend/test/auth.e2e-spec.ts` (login sai 401, login đúng + me, refresh xoay vòng + chống dùng lại, forgot-password 202 chung, status sai 400, đổi vai trò hiệu lực ngay).
Frontend Vitest: `permissions.test.ts`, `authErrors.test.ts` (ánh xạ lỗi, lỗi mạng).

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
| 7 | Duyệt lệnh xuất | `outbound:approve` | — | — | Có | — | — |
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
- Kế toán tổng hợp có toàn bộ quyền của Kế toán kho, cộng thêm `journal:update`, `journal:cancel`, `history:view`, `stocktake:approve`, `costing:adjust`, `user:manage`.
- Giám đốc chỉ có 4 quyền: `outbound:view`, `outbound:approve`, `stock:view`, `report:export`. Mọi endpoint ghi, sửa, hủy khác đều trả 403.
- Kinh doanh chỉ có `outbound:view`. Nhà cung cấp chỉ có `supplier-order:view-own` và bị lọc bắt buộc theo `partnerId` qua `partnerScope(user)`.

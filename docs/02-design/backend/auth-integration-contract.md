# Contract tích hợp Authentication với Backend nghiệp vụ

**Trạng thái: đề xuất đã được đối chiếu với code hiện tại; chờ nhóm Authentication xác nhận.** Tài liệu này không tự ghi nhận sự đồng ý của nhóm.

## User context

Sau khi `JwtAuthGuard` xác minh access token, `request.user` có dạng:

```ts
interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: string;
  partnerId: string | null;
  permissions: string[];
  mustChangePassword: boolean;
}
```

Nguồn hiện tại: `backend/src/common/current-user.decorator.ts` và `JwtStrategy`. Business controller lấy context qua `@CurrentUser()`; không đọc danh tính từ body/query.

## Route metadata và guards

- `@Public()` dành cho login/forgot-password và endpoint không cần đăng nhập.
- `@AuthenticatedOnly()` yêu cầu danh tính nhưng không gắn permission nghiệp vụ. `me` và `change-password` vẫn yêu cầu Bearer access token. `refresh` và `logout` dùng refresh cookie `HttpOnly`, CSRF origin check và không yêu cầu Bearer token.
- `@RequirePermissions('resource:action')` kiểm tra quyền từ `request.user.permissions`.
- Mỗi route phải có đúng một trong ba khai báo trên. `PermissionsGuard` từ chối route thiếu hoặc khai báo chồng.
- Route của nhà cung cấp phải lọc `partnerId` trong truy vấn ở backend; không dùng mã đối tác do client gửi làm quyền truy cập.
- Tài khoản `mustChangePassword` chỉ được gọi allowlist đổi/xem thông tin, refresh và logout theo guard hiện hành.

## Token và lỗi

- Access token gửi bằng `Authorization: Bearer <token>`; user response chứa `id`, `username`, `fullName`, `role`, `permissions`, `mustChangePassword`.
- Refresh token chỉ nằm trong cookie `HttpOnly`, `SameSite=Strict`; frontend không lưu token trong localStorage.
- Response lỗi dùng `{ statusCode, code, message }`. Các mã Auth được liệt kê tại `docs/02-design/api-spec/auth-api.md`.
- Module nghiệp vụ không tự xác minh JWT hoặc tự diễn giải claims; dùng guards/decorators và context chung.

## Checklist xác nhận liên nhóm

- [ ] Nhóm Authentication xác nhận `AuthUser` và tên decorator/permission.
- [ ] Backend Lead xác nhận contract và cách import module.
- [ ] Hai nhóm xác nhận quy tắc `partnerId` ở truy vấn và các route cookie-only.

Sau khi hai nhóm xác nhận, cập nhật trạng thái tài liệu và bổ sung ngày/người xác nhận trong pull request.

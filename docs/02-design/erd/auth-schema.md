# Cơ sở dữ liệu Authentication

Trạng thái: Bản nháp, đã cập nhật theo câu trả lời của BA. Tên model và cột dùng tiếng Anh, `snake_case` trong cơ sở dữ liệu. `partner_id` là Mã KH của đối tượng nhập (nhà cung cấp).

## 1. Ai làm phần dữ liệu

| Việc | Người phụ trách | Ghi chú |
|---|---|---|
| File `backend/prisma/schema.prisma` duy nhất, vị trí, cấu hình Prisma, quy ước migration | Backend Lead | Chỉ một file tại `backend/prisma/`, migration tại `backend/prisma/migrations/`, không để nhiều nơi cùng quản lý |
| Các model Authentication (mục 2) và migration của chúng | Authentication | Đưa vào `schema.prisma` bằng Pull Request, Backend Lead duyệt |
| Seed vai trò, quyền, tài khoản | Authentication | Chạy được lặp lại nhiều lần |
| Bảng nghiệp vụ: danh mục vật tư, nhà cung cấp, công trình, lô, phiếu nhập, phiếu xuất, nhật ký | Backend (từng dev theo module) | Authentication không tạo bảng nghiệp vụ |
| Bảng đối tượng nhập (nhà cung cấp, Mã KH) | Backend, module `supplier` | Authentication chỉ lưu `partner_id` tham chiếu tới bảng này |
| Dữ liệu mẫu nghiệp vụ | Backend | Authentication không seed dữ liệu nghiệp vụ |

## 2. Quan hệ

```mermaid
erDiagram
  ROLE ||--o{ ACCOUNT : "gan cho"
  ROLE ||--o{ ROLE_PERMISSION : "co"
  PERMISSION ||--o{ ROLE_PERMISSION : "thuoc"
  ACCOUNT ||--o{ SESSION : "co phien"
  ACCOUNT ||--o{ PASSWORD_RESET_REQUEST : "gui yeu cau"
  ACCOUNT ||--o{ AUTH_EVENT : "phat sinh"
```

Mỗi tài khoản có một vai trò (nhiều tài khoản, một vai trò).

## 3. Prisma

```prisma
// Trạng thái tài khoản: ACTIVE đang hoạt động, LOCKED bị khóa, DISABLED ngừng sử dụng
enum AccountStatus {
  ACTIVE
  LOCKED
  DISABLED
}

// Trạng thái yêu cầu cấp lại mật khẩu
enum ResetRequestStatus {
  PENDING   // chờ Kế toán tổng hợp xử lý
  APPROVED  // đã duyệt và cấp mật khẩu tạm
  REJECTED  // bị từ chối
}

// Vai trò, chỉ có 5 vai trò cố định, nạp bằng seed
model Role {
  id          String           @id @default(uuid())
  code        String           @unique // ví dụ GENERAL_ACCOUNTANT
  name        String
  accounts    Account[]
  permissions RolePermission[]

  @@map("roles")
}

// Quyền, mã theo dạng resource:action, ví dụ journal:cancel
model Permission {
  id          String           @id @default(uuid())
  code        String           @unique
  resource    String
  action      String
  description String?
  roles       RolePermission[]

  @@map("permissions")
}

// Gán quyền cho vai trò
model RolePermission {
  roleId       String
  permissionId String
  role         Role       @relation(fields: [roleId], references: [id])
  permission   Permission @relation(fields: [permissionId], references: [id])

  @@id([roleId, permissionId])
  @@map("role_permissions")
}

// Tài khoản đăng nhập
model Account {
  id                 String               @id @default(uuid())
  username           String               @unique // lưu chữ thường
  passwordHash       String               @map("password_hash") // băm Argon2id
  fullName           String               @map("full_name")
  roleId             String               @map("role_id")
  role               Role                 @relation(fields: [roleId], references: [id])
  partnerId          String?              @unique @map("partner_id") // Mã KH, chỉ vai trò SUPPLIER, mỗi đối tượng một tài khoản
  status             AccountStatus        @default(ACTIVE)
  mustChangePassword Boolean              @default(true) @map("must_change_password")
  tempPasswordExpiresAt DateTime?        @map("temp_password_expires_at") // hạn dùng của mật khẩu tạm, trống nếu là mật khẩu thường
  lastLoginAt        DateTime?            @map("last_login_at")
  createdById        String?              @map("created_by_id")
  createdAt          DateTime             @default(now()) @map("created_at")
  updatedAt          DateTime             @updatedAt @map("updated_at")
  sessions           Session[]
  resetRequests      PasswordResetRequest[]
  decidedResetRequests PasswordResetRequest[] @relation("ResetDecidedBy")

  @@index([roleId])
  @@map("accounts")
}

// Phiên đăng nhập, mỗi dòng ứng với một refresh token
model Session {
  id               String    @id @default(uuid())
  accountId        String    @map("account_id")
  account          Account   @relation(fields: [accountId], references: [id])
  refreshTokenHash String    @unique @map("refresh_token_hash") // chỉ lưu bản băm
  familyId         String    @map("family_id") // nhóm token xoay vòng, dùng để phát hiện dùng lại
  userAgent        String?   @map("user_agent")
  ip               String?
  createdAt        DateTime  @default(now()) @map("created_at") // thời điểm đăng nhập
  expiresAt        DateTime  @map("expires_at")
  revokedAt        DateTime? @map("revoked_at")
  rotatedAt        DateTime? @map("rotated_at") // thời điểm token này được thay bằng token mới, dùng cho khoảng ân hạn

  @@index([accountId])
  @@index([familyId])
  @@map("sessions")
}

// Yêu cầu cấp lại mật khẩu, do người quên mật khẩu gửi, Kế toán tổng hợp xử lý
model PasswordResetRequest {
  id           String             @id @default(uuid())
  accountId    String             @map("account_id")
  account      Account            @relation(fields: [accountId], references: [id])
  status       ResetRequestStatus @default(PENDING)
  requestedAt  DateTime           @default(now()) @map("requested_at")
  requestIp    String?            @map("request_ip")
  decidedById  String?            @map("decided_by_id")
  // Người quyết định (duyệt / từ chối). ON DELETE SET NULL: xoá tài khoản người xử lý
  // vẫn giữ dòng lịch sử yêu cầu cấp lại mật khẩu.
  decidedBy    Account?           @relation("ResetDecidedBy", fields: [decidedById], references: [id])
  decidedAt    DateTime?          @map("decided_at")
  rejectReason String?            @map("reject_reason")
  // Không lưu mật khẩu tạm. Mật khẩu tạm chỉ được băm vào accounts.password_hash

  @@index([accountId, status])
  @@index([status, requestedAt])
  @@map("password_reset_requests")
}

// Sự kiện xác thực và quản lý tài khoản, bảng tạm cho đến khi module audit-log sẵn sàng
model AuthEvent {
  id                String   @id @default(uuid())
  type              String   // LOGIN_SUCCESS, LOGIN_FAILED, LOGOUT, ACCOUNT_CREATED...
  accountId         String?  @map("account_id")
  usernameAttempted String?  @map("username_attempted")
  ip                String?
  userAgent         String?  @map("user_agent")
  detail            Json?
  createdAt         DateTime @default(now()) @map("created_at")

  @@index([accountId, createdAt])
  @@index([type, createdAt])
  @@map("auth_events")
}
```

Các loại sự kiện: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`, `PASSWORD_CHANGED`, `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET_APPROVED`, `PASSWORD_RESET_REJECTED`, `ACCOUNT_CREATED`, `ACCOUNT_LOCKED`, `ACCOUNT_UNLOCKED`, `ACCOUNT_DISABLED`, `ACCOUNT_ENABLED`, `ROLE_CHANGED`. Với `ROLE_CHANGED`, `detail` lưu vai trò cũ, vai trò mới, lý do và người thao tác.

// Cảnh báo an ninh đăng nhập thất bại theo IP (chốt BA 22/11/2026: ≥5 lần/15 phút).
// Bảng mới `security_alerts`, migration `20261122000000_security_alerts`, chỉ Kế toán tổng hợp
// (`user:manage`) được đọc qua `GET /security-alerts`. Mỗi IP tối đa 1 `UNREAD`
// (unique từng phần `security_alerts_one_unread_per_ip`) để chống spam.
model SecurityAlert {
  id           String   @id @default(uuid())
  type         String   @default("LOGIN_FAILURE_BURST")
  ip           String
  ipKind       String   @map("ip_kind") // UNKNOWN | LOOPBACK | DOCKER_GATEWAY | PRIVATE_LAN | PUBLIC
  failureCount Int      @map("failure_count")
  windowMinutes Int     @map("window_minutes")
  firstSeenAt  DateTime @map("first_seen_at")
  lastSeenAt   DateTime @map("last_seen_at")
  usernames    String[] @default([])
  status       String   @default("UNREAD") // UNREAD | READ
  readAt       DateTime? @map("read_at")
  readById     String?  @map("read_by_id")
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")

  @@index([status, createdAt])
  @@index([ip, createdAt])
  @@map("security_alerts")
}

Khi module `audit-log` sẵn sàng, Backend Lead quyết định gộp `auth_events` vào đó hay giữ riêng, tránh hai nơi cùng ghi một loại sự kiện.

## 4. Ràng buộc

| Ràng buộc | Cách thực thi |
|---|---|
| Tên đăng nhập duy nhất, không phân biệt hoa thường | Chuẩn hóa về chữ thường trước khi lưu, ràng buộc `UNIQUE` |
| Mỗi nhà cung cấp một tài khoản | `partner_id` có ràng buộc `UNIQUE` (PostgreSQL cho phép nhiều giá trị rỗng, nên tài khoản không phải nhà cung cấp không bị ảnh hưởng) |
| Vai trò `SUPPLIER` bắt buộc có `partner_id`, vai trò khác phải để trống | Kiểm tra ở service và thêm `CHECK` constraint bằng SQL trong migration |
| Mỗi tài khoản chỉ có một yêu cầu cấp lại mật khẩu đang `PENDING` | Kiểm tra ở service. Có thể thêm chỉ mục duy nhất một phần bằng SQL trong migration |
| Không xóa cứng tài khoản | Dùng `status = DISABLED`, giữ lịch sử |
| Không khóa, ngừng sử dụng hoặc hạ vai trò Kế toán tổng hợp đang hoạt động cuối cùng | Kiểm tra ở service |
| Mật khẩu tạm có hạn dùng | `temp_password_expires_at`, quá hạn thì chặn đăng nhập (403 `PASSWORD_EXPIRED`) |
| Refresh token chỉ lưu bản băm | Lưu `refresh_token_hash`, không lưu token gốc |
| Mật khẩu tạm không được lưu dạng đọc được | Chỉ băm vào `password_hash`, hiển thị một lần khi duyệt (xem câu hỏi 28) |
| `partner_id` tham chiếu bảng đối tượng nhập | Thêm khóa ngoại khi module `supplier` có bảng, hiện để cột không ràng buộc |

### 4.1 Bảng nghiệp vụ sinh ra từ module phiếu xuất (Giai đoạn 2 — P0.1, 2026-11-28)

Hai thay đổi lưu trữ phát sinh từ luồng "Giám đốc từ chối & xác nhận phiếu xuất". Chi tiết nghiệp vụ tại [authorization-matrix.md](../authorization-matrix.md) và [outbound-notification-api.md](../api-spec/outbound-notification-api.md).

#### Cột bổ sung trên `goods_issue_notes`

```prisma
// Giai đoạn 2 (P0.1): Giám đốc TỪ CHỐI phiếu xuất -> REJECTED + lý do.
// Cột nullable để các phiếu tạo trước tính năng này không bị ảnh hưởng.
rejectedReason  String?  @map("rejected_reason") @db.Text
```

#### Bảng `internal_notifications`

```prisma
// Thông báo nội bộ (chuông realtime) — Giai đoạn 2 (P0.1).
// Dùng để báo "Giám đốc từ chối phiếu xuất" cho Kế toán tổng hợp và Kế toán kho.
// recipient_id = NULL + recipient_role != NULL nghĩa là gửi tới nhóm tài khoản theo vai trò.
model InternalNotification {
  id            String   @id @default(uuid())
  type          String   @default("OUTBOUND_REJECTED") @db.VarChar(50)
  title         String   @db.VarChar(200)
  body          String?  @db.Text
  entity        String?  @db.VarChar(50)
  entityId      String?  @map("entity_id") @db.VarChar(100)
  reason        String?  @db.Text
  actorId       String?  @map("actor_id")
  recipientId   String?  @map("recipient_id")
  recipientRole String?  @map("recipient_role") @db.VarChar(50)
  status        String   @default("UNREAD") @db.VarChar(20)
  readAt        DateTime? @map("read_at") @db.Timestamp
  createdAt     DateTime @default(now()) @map("created_at")

  @@index([recipientId, createdAt], map: "idx_internal_notifications_recipient_created")
  @@index([recipientRole, createdAt], map: "idx_internal_notifications_role_created")
  @@index([status, createdAt], map: "idx_internal_notifications_status_created")
  @@map("internal_notifications")
}
```

| Cột | Ý nghĩa | Ràng buộc |
|---|---|---|
| `id` | Khóa chính UUID | `@id @default(uuid())` |
| `type` | Loại thông báo | `OUTBOUND_REJECTED` (mở rộng được) |
| `title` | Tiêu đề hiển thị trên chuông | ≤ 200 ký tự |
| `body` / `reason` | Nội dung, lý do từ chối | `Text`, nullable |
| `entity` / `entity_id` | Loại + định danh đối tượng nghiệp vụ | `outbound-voucher` + id phiếu |
| `actor_id` | Người **gây ra** thông báo (Giám đốc từ chối) | Nullable; **không** thuộc điều kiện nhận |
| `recipient_id` | Gửi riêng cho một tài khoản | Nullable; dùng cho thông báo cá nhân |
| `recipient_role` | Gửi cho **nhóm** tài khoản theo vai trò | `GENERAL_ACCOUNTANT` / `WAREHOUSE_ACCOUNTANT` |
| `status` | `UNREAD` / `READ` | Mặc định `UNREAD` |
| `read_at` | Thời điểm đánh dấu đã đọc | Nullable |

**Ràng buộc nghiệp vụ (thực thi ở tầng service, không chỉ ở giao diện):**

| Ràng buộc | Cách thực thi |
|---|---|
| Mỗi thông báo phải có **một** đích nhận: `recipient_id` hoặc `recipient_role` | Service luôn tạo theo vai trò; truy vấn lọc theo `recipient_id = tôi HOẶC recipient_role = vai trò của tôi` |
| Người gây ra thông báo không tự nhận được thông báo của mình | `actor_id` **không** nằm trong điều kiện nhận → Giám đốc không thấy thông báo do chính mình tạo |
| Không lộ thông báo của người khác | Mọi truy vấn đều gắn điều kiện nhận; `markOneRead` trả `updated = 0` cho thông báo không thuộc về mình (không phân biệt "không tồn tại" với "không thuộc về tôi") |
| Ghi thông báo không được làm hỏng nghiệp vụ từ chối | Lỗi ghi thông báo được **nuốt** (fail-safe) — phiếu đã chuyển `REJECTED` vẫn giữ nguyên; người dùng xem lý do ở Nhật ký hoạt động |
| Thông báo và chuyển trạng thái phiếu cùng nhất quán | Ghi bằng client `tx` của **cùng transaction** với việc chuyển trạng thái → không có tình trạng "phiếu đã từ chối nhưng chuông im" |
| Không xóa cứng thông báo | Giữ lịch sử; chỉ đổi `status` sang `READ` |

**Migration:** `backend/prisma/migrations/20261128000000_outbound_reject_and_internal_notifications/` — tạo bảng `internal_notifications` với 3 chỉ mục nêu trên và thêm cột `goods_issue_notes.rejected_reason`. Migration `20261128010000_director_outbound_confirm/` chỉ thêm **1** dòng vào `role_permissions` (cấp `outbound:confirm` cho `DIRECTOR`), idempotent, không đổi schema.

**Quyền đọc:** `outbound:view` — người nhận thông báo là Kế toán tổng hợp + Kế toán kho (đều có quyền này). Endpoint dùng `@AuthenticatedOnly()` (không gắn quyền cứng ở controller) vì phạm vi nhận phải do service quyết định theo người đang gọi.

## 5. Dữ liệu khởi tạo (seed)

| Dữ liệu | Nội dung |
|---|---|
| Role | 5 vai trò ở `authorization-matrix.md` |
| Permission | 22 quyền ở `authorization-matrix.md` (21 quyền gốc + `outbound:reject` cấp riêng cho Giám đốc, thêm 2026-11-28) |
| RolePermission | Gán theo ma trận. Xóa và tạo lại trong một transaction. Chạy lại seed sẽ đặt lại toàn bộ ma trận theo `seed.ts` |
| Tài khoản đầu tiên | Một tài khoản Kế toán tổng hợp, tên đăng nhập và mật khẩu đọc từ biến môi trường, `must_change_password = true`. Seed từ chối chạy ở môi trường production nếu thiếu biến này |
| Tài khoản thử (chỉ khi `NODE_ENV` là `development` hoặc `test`, hoặc `SEED_DEV_ACCOUNTS=true`) | Mỗi vai trò một tài khoản. Riêng Nhà cung cấp có hai tài khoản thuộc hai `partner_id` khác nhau để kiểm thử việc cách ly dữ liệu |
# Thiết kế Authentication và Authorization

Trạng thái: Bản nháp, đã cập nhật theo câu trả lời của BA (xem `docs/01-business/open-questions.md` và `confirmed-business-rules.md`). Cần Backend Lead và Frontend Lead xem trước khi viết code.

Căn cứ: Chương 5 (tổng quan, danh sách Use Case, sơ đồ hoạt động và tuần tự Đăng nhập), BPMN AS-IS và TO-BE nhập kho, BPMN xuất kho và thu hồi, `enterprise-requirements.md`, `README.md`.

Tài liệu liên quan: [authorization-matrix.md](authorization-matrix.md), [api-spec/auth-api.md](api-spec/auth-api.md), [erd/auth-schema.md](erd/auth-schema.md).

## 1. Phạm vi và phân công

Module Authentication phụ trách cả backend và frontend của các chức năng sau. Hiện một người đảm nhiệm cả hai phần.

| Thuộc Authentication | Thuộc module khác |
|---|---|
| Đăng nhập, đăng xuất, làm mới phiên, đổi mật khẩu, yêu cầu cấp lại mật khẩu | Nghiệp vụ nhập, xuất, kiểm kê, thu hồi |
| Tài khoản, vai trò, quyền, đổi vai trò, khóa, mở khóa, ngừng sử dụng tài khoản (UC13) | Lọc dữ liệu của nhà cung cấp (do module Supplier Portal thực hiện bằng bộ lọc Authentication cung cấp) |
| Guard xác thực và phân quyền dùng chung | Lịch sử sửa và hủy dòng nhật ký (module `audit-log`) |
| Menu theo vai trò, bảo vệ trang, trang không đủ quyền | Giao diện của từng nghiệp vụ |
| Ghi sự kiện đăng nhập và quản lý tài khoản | |

Authentication nằm trên đường găng của cả dự án, vì mọi module cần guard và tài khoản thử. Vì vậy phải bàn giao phần dùng chung trước (mục 9).

## 2. Người dùng và vai trò

Hệ thống có 5 vai trò, mỗi tài khoản đúng một vai trò: Kế toán kho, Kế toán tổng hợp, Giám đốc, Bộ phận kinh doanh, Nhà cung cấp. Chi tiết và ma trận quyền ở `authorization-matrix.md`.

| Câu hỏi | Quyết định | Căn cứ |
|---|---|---|
| Có đăng ký tự do không | Không. Tài khoản do Kế toán tổng hợp tạo | Chương 5 |
| Nhà cung cấp có đăng nhập không | Có, vai trò `SUPPLIER`, chỉ xem đơn của chính mình, mỗi nhà cung cấp một tài khoản | Chương 5, câu 17, 22 |
| Bộ phận kinh doanh có đăng nhập không | Có, vai trò `SALES`, chỉ xem đơn xuất | Câu 18 |
| Có vai trò Quản trị viên không | Không. Kế toán tổng hợp quản lý tài khoản | Chương 5 |
| Có cần quyền chi tiết theo CRUD không | Có, ở mức `resource:action` theo từng Use Case, vì Kế toán kho và Kế toán tổng hợp khác nhau ở quyền sửa, hủy, duyệt | Chương 5, câu 6, 11 |
| Có tạo thêm vai trò từ giao diện không | Không. Vai trò cố định, thay đổi bằng seed và migration | Đề xuất |
| Quên mật khẩu | Người dùng gửi yêu cầu, Kế toán tổng hợp duyệt và cấp lại mật khẩu tạm | Câu 20 |
| Giám đốc xuất Excel | Có | Câu 19 |
| Xuất dữ liệu sang Asia | Không có quyền này | Câu 21 |
| Đổi vai trò của tài khoản | Được phép, có kiểm soát: lý do, xác nhận mật khẩu với vai trò nhạy cảm, không tự đổi, không đổi giữa Nhà cung cấp và vai trò nội bộ | UC13 "phân quyền", câu 34, 35 |
| Xóa tài khoản | Không xóa cứng, dùng trạng thái `DISABLED` (ngừng sử dụng) để giữ lưu vết | Câu 13, 36 |
| Sửa quyền từng vai trò từ giao diện | Không. Vai trò cố định bằng seed | Chương 5, mục 5.1.3 |

## 3. Kiến trúc

| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| Xác thực | Access token JWT sống ngắn (15 phút) | Mang `sub`, `role`, `partnerId` |
| Duy trì phiên | Refresh token ngẫu nhiên, lưu băm trong bảng `sessions`, sống 8 giờ, xoay vòng mỗi lần làm mới | Bảng `sessions` chính là "phiên đăng nhập" trong sơ đồ tuần tự |
| Băm mật khẩu | Argon2id | Không dùng thuật toán băm nhanh |
| Kiểm soát truy cập | `JwtAuthGuard` toàn cục, mặc định từ chối, và `PermissionsGuard` | Mọi endpoint phải đăng nhập, trừ endpoint đánh dấu công khai |
| Quyền | Đọc vai trò, trạng thái và quyền từ cơ sở dữ liệu ở mỗi request, không lưu đệm | Đổi vai trò, khóa, ngừng sử dụng có hiệu lực ngay ở request kế tiếp |
| Trạng thái tài khoản | Kiểm tra ở mỗi request | Khóa tài khoản có hiệu lực ngay, không đợi token hết hạn |
| Frontend | Access token giữ trong bộ nhớ, refresh token trong cookie `HttpOnly` | Không dùng `localStorage` cho token |

Frontend chỉ ẩn menu và chặn trang để thuận tiện cho người dùng. Mọi kiểm tra quyền thật được thực hiện ở backend.

## 4. Luồng đăng nhập

Khớp sơ đồ hoạt động và sơ đồ tuần tự Đăng nhập trong Chương 5: kiểm tra nhập đủ, xác thực, kiểm tra trạng thái, phân quyền, hiển thị màn hình chính, ghi nhận phiên.

```mermaid
sequenceDiagram
  actor U as Nguoi dung
  participant FE as Giao dien dang nhap
  participant C as AuthController
  participant S as AuthService
  participant DB as PostgreSQL
  U->>FE: Nhap ten dang nhap va mat khau
  FE->>FE: Kiem tra da nhap du
  FE->>C: POST /auth/login
  C->>S: login
  S->>DB: Tim tai khoan theo ten dang nhap
  S->>S: So khop mat khau
  alt Sai ten dang nhap hoac mat khau
    S->>DB: Ghi su kien LOGIN_FAILED
    C-->>FE: 401 thong bao chung
  else Dung thong tin
    S->>S: Kiem tra trang thai tai khoan
    alt Tai khoan bi khoa
      C-->>FE: 403 ACCOUNT_LOCKED
    else Dang hoat dong
      S->>DB: Lay vai tro va quyen
      S->>DB: Tao phien va ghi su kien LOGIN_SUCCESS
      C-->>FE: 200 access token, cookie refresh, danh sach quyen
      FE->>U: Hien man hinh chinh theo vai tro
    end
  end
```

Kiểm tra mật khẩu trước, kiểm tra trạng thái sau, để người ngoài không dò được tài khoản nào tồn tại hay đang bị khóa.

Luồng làm mới phiên: khi access token hết hạn (401), frontend gọi `/auth/refresh` một lần, rồi gửi lại request ban đầu. Nhiều request đồng thời cùng chờ một lần làm mới. Làm mới thất bại thì xóa phiên phía frontend và về trang đăng nhập.

## 5. Bảo mật

| Hạng mục | Biện pháp |
|---|---|
| Mật khẩu | Argon2id, tối thiểu 10 ký tự, không ghi vào nhật ký |
| Thông báo lỗi | Thông báo chung khi sai thông tin, so khớp thời gian đồng đều khi tên đăng nhập không tồn tại |
| Brute-force | Giới hạn số lần thử theo cặp (địa chỉ IP, tên đăng nhập), vượt ngưỡng trả 429 tạm thời. Endpoint quên mật khẩu luôn trả cùng một phản hồi và có giới hạn riêng. Khóa tài khoản vĩnh viễn chỉ do Kế toán tổng hợp thao tác, tránh bị người khác cố ý làm khóa tài khoản |
| JWT | Khóa ký tối thiểu 32 byte từ biến môi trường, thời hạn ngắn, kiểm tra thuật toán cố định |
| Refresh token | Ngẫu nhiên 256 bit, chỉ lưu bản băm, xoay vòng, phát hiện dùng lại thì thu hồi cả nhóm phiên |
| Thu hồi phiên | Khi đăng xuất, khóa hoặc ngừng sử dụng tài khoản, đổi hoặc đặt lại mật khẩu, đổi vai trò |
| CORS | Chỉ cho phép đúng địa chỉ frontend, bật gửi cookie |
| CSRF | Cookie refresh dùng `SameSite=Strict`, giới hạn đường dẫn `/api/v1/auth`, kiểm tra `Origin`. Nếu frontend và backend khác site thì phải bổ sung CSRF token |
| XSS | Không lưu token trong `localStorage`, không dùng `dangerouslySetInnerHTML`, bật Helmet |
| Dữ liệu vào | DTO có kiểm tra, loại bỏ trường lạ, từ chối trường thừa |
| Nhà cung cấp | Bộ lọc theo `partnerId` bắt buộc ở tầng truy vấn, không dựa vào tham số từ client |
| Nhật ký | Ghi `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`, `ACCOUNT_CREATED`, `ACCOUNT_LOCKED`, `ACCOUNT_UNLOCKED`, `ACCOUNT_DISABLED`, `ACCOUNT_ENABLED`, `ROLE_CHANGED`, `REFRESH_REUSE_DETECTED`, `PASSWORD_CHANGED`, `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET_APPROVED`, `PASSWORD_RESET_REJECTED` |
| Bí mật | Biến môi trường, `.env.example` chỉ chứa giá trị giả, tài khoản khởi tạo bắt buộc đổi mật khẩu |
| Khóa JWT | Từ chối khóa ngắn hơn 32 byte và các giá trị mẫu (bắt đầu bằng `replace-with`), ứng dụng không khởi động |
| Địa chỉ IP phía sau proxy | Cấu hình `trust proxy` đúng số tầng proxy, proxy gửi `X-Forwarded-For`. Nếu không, giới hạn tốc độ gom mọi người về một IP |
| Giới hạn đầu vào | Mật khẩu tối đa 128 ký tự, giới hạn số lần băm chạy đồng thời để tránh cạn tài nguyên |
| Mật khẩu tạm | Có hạn dùng (mặc định 24 giờ). Phản hồi chứa token hoặc mật khẩu tạm đặt `Cache-Control: no-store` |
| Làm mới phiên | Có khoảng ân hạn ngắn khi hai tab làm mới cùng lúc, ghi `REFRESH_REUSE_DETECTED` khi phát hiện dùng lại, dọn phiên hết hạn định kỳ |
| Dữ liệu thử | Tài khoản thử chỉ tạo khi `NODE_ENV` là `development` hoặc `test`, hoặc `SEED_DEV_ACCOUNTS=true`. Giá trị lạ hoặc để trống coi như môi trường thật |
| Swagger | Chỉ bật ở môi trường phát triển |
| Thao tác tài khoản nhạy cảm | Đổi vai trò từ hoặc sang Giám đốc, Kế toán tổng hợp cần lý do và xác nhận lại mật khẩu của người thao tác |

Các ngưỡng cụ thể (số lần thử, thời gian khóa tạm, thời hạn phiên, độ dài mật khẩu) do IT quyết định (câu hỏi 23, 30). Tài liệu đưa giá trị mặc định đề xuất và để cấu hình bằng biến môi trường, xem `api-spec/auth-api.md` mục 7.

## 6. Cách các module khác tích hợp

Backend:

| Cần | Cách dùng |
|---|---|
| Bắt buộc đăng nhập | Mặc định cho mọi endpoint. Chỉ endpoint công khai mới thêm `@Public()` |
| Kiểm tra quyền | `@RequirePermissions('journal:cancel')` trên endpoint |
| Từ chối mặc định | Endpoint không khai báo `@Public()`, `@RequirePermissions(...)` hoặc `@AuthenticatedOnly()` bị từ chối 403, có test duyệt toàn bộ route |
| Lấy người dùng hiện tại | `@CurrentUser()` trả `id`, `role`, `partnerId` |
| Lọc dữ liệu nhà cung cấp | Helper `partnerScope(user)` do Authentication cung cấp, module Supplier Portal bắt buộc dùng |
| Ghi sự kiện | `AuditService.record(...)` |

Frontend:

| Cần | Cách dùng |
|---|---|
| Thông tin và quyền người dùng | `useAuth()` |
| Ẩn hoặc hiện theo quyền | `usePermission('stock:view')`, `<RequirePermission>` |
| Bảo vệ trang | Route guard theo quyền, trang 403 khi không đủ quyền |
| Gọi API | Lớp gọi API chung tự gắn token và tự làm mới phiên |

## 7. Mâu thuẫn và điểm cần xử lý

| STT | Phát hiện | Nguồn | Xử lý |
|---|---|---|---|
| 1 | Chương 5 (sơ đồ hoạt động Đăng nhập) ghi 4 vai trò, nay BA xác nhận thêm Bộ phận kinh doanh; quyết định song duyệt: Kế toán tổng hợp và Giám đốc đều duyệt được lệnh xuất, trong khi Chương 5 ghi Giám đốc chỉ xem báo cáo và duyệt lệnh xuất nằm ngoài phạm vi | Chương 5 và câu 8, 18 | Nhờ BA cập nhật Chương 5. Tài liệu thiết kế này đã theo quyết định song duyệt |
| 2 | Sơ đồ Đăng nhập ghi Kế toán kho xuất dữ liệu sang Asia | Chương 5 và câu 21 | BA bỏ quyền này khỏi Chương 5. Ma trận đã loại quyền này |
| 3 | BPMN TO-BE nhập kho có bước Kế toán tổng hợp phê duyệt yêu cầu nhập bổ sung | BPMN TO-BE và câu 24 | BA chỉnh lại BPMN. Ma trận không có quyền này |
| 4 | Danh sách Use Case không có Đăng nhập, Đăng xuất, Yêu cầu cấp lại mật khẩu. Sơ đồ Đăng nhập ghi mã UC01 trùng với Quản lý danh mục. Mã UC cũng trùng ở ghi nhập kho và ghi xuất kho (cùng UC03) | Chương 5 | Bổ sung các Use Case còn thiếu, đánh lại mã UC cho thống nhất |
| 5 | Câu 6 trường hợp 1 ghi "Import phiếu nhập" trong câu hỏi về phiếu xuất, chưa rõ Giám đốc duyệt trong hệ thống hay ngoài hệ thống | Câu 6, 8 | Câu hỏi 25. Quyền `outbound:approve` cấu hình bằng seed |
| 6 | Mật khẩu mới "lưu trong mục thông báo" nghĩa là lưu dạng đọc được. Điều này làm giảm an toàn nếu ai đó xem được thông báo | Câu 20 | Đề xuất chỉ hiển thị một lần và bắt đổi mật khẩu. Câu hỏi 28 |
| 7 | Chương 5 gọi các module Inventory Journal, Costing, Finished Goods, Stocktake, Recovery và CCDC, Supplier Portal, Administration, AI Assistant, trong khi thư mục `backend/src/modules` đang theo 16 module chia từ BPMN nhập kho. Chưa có module thông báo | Chương 5 và cấu trúc repository | Không ảnh hưởng quyền của Authentication. Cần Trưởng nhóm và hai Lead thống nhất lại danh sách module |
| 8 | Chưa có ERD chung | Chương 5, mục 5.7 | Schema Authentication là bản đề xuất, đối chiếu lại khi có ERD |
| 9 | Repository mới có khung thư mục, chưa có project backend và frontend | Repository | Authentication không thể chạy trước khi hai Lead dựng khung, xem mục 9 |
| 10 | Tài liệu BA ghi "quản lý người dùng và phân quyền" nhưng không mô tả đổi vai trò hay xóa người dùng, các sơ đồ BPMN cũng không có luồng này | Chương 5, BPMN | Câu hỏi 34 đến 36, tạm theo mặc định ở mục 2 |

## 8. Câu hỏi còn mở

| STT | Nội dung | Giả định trong tài liệu này | Câu hỏi |
|---|---|---|---|
| 1 | Ai duyệt lệnh xuất | Song duyệt trong hệ thống (`outbound:approve`): Kế toán tổng hợp hoặc Giám đốc đều duyệt được | Đã chốt |
| 2 | Lệnh xuất tự tạo có cần duyệt không | Có, kể cả phiếu tự tạo của Kế toán kho / Kế toán tổng hợp; người duyệt không được là người tạo phiếu | Đã chốt |
| 3 | Phạm vi Bộ phận kinh doanh xem đơn xuất, có thấy giá không | Xem tất cả đơn xuất, ẩn đơn giá và thành tiền, cấu hình được | 27 |
| 4 | Cách hiển thị mật khẩu mới khi cấp lại | Hiển thị một lần cho Kế toán tổng hợp | 28 |
| 5 | Công cụ Fast và quyền điều chỉnh giá | Giữ quyền `costing:adjust` cho Kế toán tổng hợp | 29 |
| 6 | Thời hạn phiên và chính sách mật khẩu | Access token 15 phút, phiên 8 giờ, mật khẩu tối thiểu 10 ký tự, cấu hình bằng biến môi trường | 30 |
| 7 | "Phân quyền" trong UC13 là gì | Chỉ gán vai trò cho tài khoản, vai trò cố định bằng seed | 34 |
| 8 | Kế toán tổng hợp gán vai trò Giám đốc, Kế toán tổng hợp | Được phép, có lý do và xác nhận mật khẩu | 35 |
| 9 | Xóa người dùng | Không xóa cứng, dùng ngừng sử dụng để giữ lưu vết | 36 |
| 10 | Nhà cung cấp đổi tên hoặc Mã KH, định dạng Mã KH | Tạo tài khoản mới, không đổi Mã KH | 38, 39 |

## 9. Kế hoạch bàn giao

Người phụ trách: Trưởng nhóm, đảm nhận cả backend và frontend Authentication.

| Giai đoạn | Thời gian đề xuất | Việc | Bàn giao |
|---|---|---|---|
| 0. Chuẩn bị | Đến 13/11 | Hai Lead dựng khung backend và frontend. Chốt vị trí `schema.prisma`, định dạng lỗi chung | Backend và frontend chạy được trên nhánh `develop` |
| 1. Phần dùng chung | 16/11 đến 20/11 | Schema, seed vai trò và quyền, đăng nhập, làm mới, đăng xuất, `/auth/me`, guard, `@RequirePermissions`, trang đăng nhập, route guard, tài khoản thử mỗi vai trò | Các nhóm khác bắt đầu dùng được guard và tài khoản thử |
| 2. Quản lý tài khoản | 23/11 đến 4/12 | API và giao diện người dùng (UC13), đổi mật khẩu, đổi vai trò, khóa, mở khóa, ngừng sử dụng, quên mật khẩu và duyệt cấp lại mật khẩu, sự kiện kiểm soát, bộ lọc theo `partnerId` | Kế toán tổng hợp tạo được tài khoản cho cả 5 vai trò |
| 3. Hoàn thiện | 7/12 đến 11/12 | Kiểm thử đầy đủ, rà soát bảo mật, tài liệu Swagger, hướng dẫn tích hợp | Qua nghiệm thu bên dưới |

Tiêu chí nghiệm thu:

- Đăng nhập, đăng xuất, làm mới phiên đúng như đặc tả API, có kiểm thử tự động.
- Mỗi vai trò chỉ gọi được các endpoint trong ma trận quyền, các endpoint khác trả 403. Có kiểm thử cho từng vai trò.
- Nhà cung cấp không đọc được dữ liệu của nhà cung cấp khác, kể cả khi đoán mã.
- Tài khoản bị khóa mất quyền truy cập ngay lập tức.
- Đổi vai trò và ngừng sử dụng tài khoản có hiệu lực ngay, chặn đúng các trường hợp nguy hiểm: tự đổi vai trò, hạ Kế toán tổng hợp cuối cùng, đổi giữa Nhà cung cấp và vai trò nội bộ.
- Endpoint mới không khai báo quyền thì bị từ chối, có test duyệt toàn bộ route.
- Không có token hoặc mật khẩu trong nhật ký, trong `localStorage`, hoặc trong repository.
- Swagger mô tả đủ endpoint. `.env.example` đủ biến cần thiết. Chạy được bằng Docker Compose.
- Mọi thay đổi đi qua Pull Request vào `develop` theo `CONTRIBUTING.md`.

Rủi ro: một người làm cả hai phần Authentication kiêm Trưởng nhóm sẽ quá tải ở giai đoạn 1 và 2. Giảm rủi ro bằng cách ưu tiên giai đoạn 1 trước, hoãn UC13 nếu cần, và nhờ một Lead review nhanh phần guard.

## 10. Phân công dữ liệu giữa Authentication và Backend

Câu hỏi "phần dữ liệu do Backend hay Authentication làm" được trả lời theo nguyên tắc: ai sở hữu nghiệp vụ thì sở hữu bảng và dữ liệu của nghiệp vụ đó.

| Thành phần | Backend | Authentication |
|---|---|---|
| File `schema.prisma`, cấu hình Prisma, quy ước migration | Sở hữu (Backend Lead) | Đóng góp qua Pull Request |
| Bảng tài khoản, vai trò, quyền, phiên, yêu cầu cấp lại mật khẩu, sự kiện xác thực | Duyệt | Sở hữu |
| Bảng nghiệp vụ: danh mục, nhà cung cấp, công trình, lô, phiếu nhập, phiếu xuất, nhật ký, kiểm kê | Sở hữu | Không tạo |
| Seed vai trò, quyền, tài khoản | Duyệt | Sở hữu |
| Seed dữ liệu nghiệp vụ mẫu | Sở hữu | Không tạo |
| Bộ lọc dữ liệu của nhà cung cấp | Áp dụng trong truy vấn của module mình | Cung cấp `partnerScope(user)` |
| Cột `partner_id` (Mã KH) | Sở hữu bảng đối tượng nhập | Lưu tham chiếu |

Quy tắc phối hợp: mọi thay đổi `schema.prisma` đi qua Pull Request, Backend Lead duyệt, và chỉ có một file schema. Hai bên thống nhất thứ tự chạy migration để tránh xung đột.
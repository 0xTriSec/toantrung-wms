# Quy ước kiến trúc Backend

Trạng thái: quy ước dùng cho các module Backend mới và khi sửa code hiện có.

## Ranh giới module

- Mỗi nghiệp vụ nằm trong `backend/src/modules/<module>/` và sở hữu controller, DTO, service, module cùng truy vấn nghiệp vụ của mình.
- Module khác chỉ tích hợp qua service export hoặc interface/port được công khai. Không gọi trực tiếp Prisma model của module khác.
- `backend/src/common/` chỉ chứa mã được nhiều module dùng: guard, decorator, filter, pipe, DTO dùng chung và Prisma module.
- `backend/src/config/` đọc và xác thực cấu hình môi trường; không đặt bí mật trong mã nguồn.
- Chỉ `AppModule` ghép các module nghiệp vụ. Một module chưa được import hoặc chưa có adapter thật thì chưa được coi là API production.

## Luồng HTTP

`Controller -> DTO/ValidationPipe -> Service -> repository hoặc port -> database/module khác`

- Controller khai báo route, Swagger, mã HTTP và chuyển DTO cho service; không chứa truy vấn hoặc quy tắc nghiệp vụ.
- DTO khai báo rõ trường nhận vào/đầu ra và validation. Từ chối trường lạ; danh tính, quyền và trạng thái giao dịch lấy từ server, không tin body của client.
- Service thực thi quy tắc nghiệp vụ và kiểm soát transaction. Giao dịch nhập/xuất phải nhận transaction do module chứng từ sở hữu; service dùng chung không tự commit.
- Module công khai những provider/interface mà module khác cần dùng; không dùng import đường dẫn sâu vào implementation nội bộ.
- Module có ghi thông báo cho người khác dùng chung `transaction client` của module chứng từ sở hữu, để trạng thái chứng từ và thông báo luôn nhất quán (ví dụ `InternalNotificationService.notifyOutboundRejected()` nhận `client?: Prisma.TransactionClient`).
- Module chỉ-đọc không ghi thông báo "vì tiện" — thông báo là một dòng dữ liệu có chủ thể, phải sinh từ hành động nghiệp vụ cụ thể.

## Response và lỗi

- Response thành công dùng mã HTTP phù hợp; danh sách phân trang trả `{ items, total, page, pageSize }`.
- Lỗi API theo dạng `{ statusCode, code, message }`. `code` ổn định để frontend xử lý; message dành cho người dùng, không chứa SQL, token, mật khẩu hoặc stack trace.
- Dùng Nest `HttpException` phù hợp (`BadRequestException`, `NotFoundException`, `ConflictException`) hoặc ném payload có `code` để filter chung giữ mã lỗi nghiệp vụ.
- Không bắt lỗi rồi bỏ qua. Chuyển lỗi DB đã biết sang mã HTTP có nghĩa; lỗi không dự kiến đi qua `GlobalHttpExceptionFilter` và trả thông báo 500 chung.
- Thao tác nhiều bảng phải dùng một transaction. Ghi chứng từ, movement, balance và audit liên quan phải cùng commit hoặc cùng rollback.

## Xác thực và quyền

- Global guards từ chối mặc định. Route phải khai báo đúng một trong `@Public()`, `@AuthenticatedOnly()` hoặc `@RequirePermissions(...)`.
- Lấy danh tính qua `@CurrentUser()`; không nhận `userId`, role hoặc permissions từ request body.
- Module có dữ liệu theo đối tác phải giới hạn ở tầng truy vấn theo `partnerId`, không dựa vào lọc giao diện.
- Dữ liệu thuộc về "tôi" (thông báo nội bộ, thông báo cá nhân) phải lọc theo người đang gọi **ở tầng truy vấn** (`recipientId = tôi HOẶC recipientRole = vai trò của tôi`), không gắn quyền cứng ở controller rồi trả về toàn bộ.
- Thao tác trạng thái phải **idempotent** khi nghiệp vụ cho phép gọi lặp: gọi lại trên trạng thái đã đạt trả về nguyên trạng thái hiện tại thay vì lỗi `409`, và **không** ghi thêm vết kiểm toán.
- Contract liên module được ghi trong `docs/02-design/backend/auth-integration-contract.md`; thay đổi contract cần nhóm Auth xác nhận trước khi tích hợp.

## Cấu hình và giao dịch tồn kho

- Mọi biến môi trường được xác thực khi ứng dụng khởi động. `.env.example` chỉ chứa giá trị mẫu không dùng được như bí mật thật.
- Số lượng tồn dùng decimal; không chuyển qua JavaScript `Number`.
- Inbound, outbound và return gọi `InventoryPostingPort` với transaction context hiện tại. Mỗi dòng có khóa nguồn ổn định để chống ghi trùng.
- Không sửa hoặc xóa movement đã ghi nhận. Điều chỉnh phải là movement mới có nguồn và actor rõ ràng.

## Nguồn sự thật duy nhất

- Mọi dữ liệu nghiệp vụ đọc và ghi qua API Backend. Frontend không giữ bản sao trong `localStorage` hay `sessionStorage`, và không dựng dữ liệu mô phỏng cho luồng nghiệp vụ đã có nguồn thật.
- Màn hình chỉ giữ trạng thái hiển thị (bộ lọc, trang, tiến trình tải). Mọi số liệu nghiệp vụ — tồn kho, số chứng từ, trạng thái — lấy từ phản hồi API.
- Client dùng chung cho một nhóm danh mục (`catalogApi.ts`, `outboundVoucherApi.ts`, `stockReportApi.ts`). Backend giới hạn `pageSize ≤ 100`, nên client tự phân trang lấy hết thay vì cắt ngẫu nhiên.
- Chỉ hiển thị trường có cột thật trong database. Trường hiển thị không ánh xạ được về cột là trường ảo và phải bỏ.
- Dữ liệu mẫu chỉ dùng cho chức năng chưa có nguồn thật, và phải ghi rõ trên giao diện là dữ liệu mẫu.
- Khi API lỗi, giao diện báo lỗi và cho phép thao tác tiếp khi an toàn; không được thay số liệu thật bằng số liệu giả.

## Hoàn thành task

Task chỉ được coi là hoàn thành sau khi thay đổi nằm trên nhánh tích hợp qua PR được review, CI xanh, tài liệu liên quan được cập nhật và trạng thái GitHub Project được chuyển sang Done.

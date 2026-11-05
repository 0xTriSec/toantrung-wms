# TV3 - Inbound Voucher (NestJS / Node.js)

Module nhập kho IN-001/IN-002, dùng NestJS 11 và TypeScript trên Node.js >=22. Chỉ triển khai phạm vi TV3. Backend chung chưa khởi tạo; cấu hình package và TypeScript cục bộ giúp kiểm thử độc lập. Leader có thể hợp nhất dependencies và cấu hình khi dựng ứng dụng chung.

## Cài đặt và kiểm thử

Chạy trong thư mục module:

~~~powershell
npm ci
npm run typecheck
npm test
~~~

Lệnh test biên dịch TypeScript rồi chạy kiểm thử nghiệp vụ và HTTP trên ứng dụng NestJS thật, sử dụng adapter giả. Các kiểm thử này chưa xác nhận database, Authentication hoặc Inventory Core production.

Thư mục dist và node_modules đã được bỏ qua bởi Git từ cấu hình gốc. Đưa package-lock.json vào commit để tái lập dependencies.

## Cấu trúc

- inbound-voucher.controller.ts: REST API, Swagger và ValidationPipe.
- inbound-voucher.service.ts: service NestJS, chuyển lỗi nghiệp vụ sang HttpException.
- inbound-voucher.dto.ts: DTO, kiểm tra đầu vào và schema phản hồi Swagger.
- inbound-voucher.guard.ts: gọi Authentication adapter, gắn người dùng đã xác minh.
- inbound-voucher.module.ts: đăng ký adapter trực tiếp hoặc thông qua DI factory.
- inbound-voucher.ports.ts: contract TypeScript với các module khác.
- inbound-service.ts và validation.ts: logic nghiệp vụ độc lập framework được tái sử dụng.
- inbound.test.ts: kiểm thử nghiệp vụ, HTTP NestJS và Swagger.
- index.ts: xuất module, service, DTO và contract để tích hợp.

Không còn HTTP server Node.js thuần; ứng dụng NestJS chung chịu trách nhiệm khởi động server.

## Đăng ký trong backend chung

Dùng InboundVoucherModule.registerAsync với các thuộc tính:

- imports: các module cung cấp adapter.
- inject: các token adapter cần lấy từ DI.
- useFactory: trả về object gồm repository, catalog, inventory, access và authenticate; có thể là hàm async.

Provider được inject phải được export từ module tương ứng. Có thể dùng InboundVoucherModule.register(adapters) khi đã có các instance.

Controller dùng đường dẫn inbound-vouchers. Ứng dụng cha gọi app.setGlobalPrefix('api/v1') đúng một lần. Module không có bootstrap riêng. Chưa có adapter thật thì chưa thể chạy nghiệp vụ production.

Ứng dụng cha có thể tạo Swagger bằng SwaggerModule.createDocument và DocumentBuilder từ @nestjs/swagger, sau đó công bố bằng SwaggerModule.setup. Gọi addBearerAuth() khi cấu hình tài liệu để hiển thị xác thực Bearer token.

## API

Base path sau global prefix: /api/v1/inbound-vouchers.

| Method | Path | Quyền | Kết quả |
|---|---|---|---|
| GET | / | inbound:read | 200: {items,total}; page mặc định 1, pageSize mặc định 20, tối đa 100 |
| GET | /:id | inbound:read | 200: phiếu; trả 404 nếu không tìm thấy |
| POST | / | inbound:create | 201: phiếu DRAFT |
| PUT | /:id | inbound:update | 200: thay toàn bộ phiếu nháp, yêu cầu version |
| POST | /:id/confirm | inbound:confirm | 200: xác nhận phiếu, body {"version":1} |

Ví dụ body tạo phiếu, sử dụng dữ liệu giả:

~~~json
{
  "receivedDate": "2026-11-02",
  "warehouseId": "warehouse-demo",
  "supplierId": "supplier-demo",
  "lines": [
    {
      "materialId": "material-demo",
      "lotId": "lot-demo",
      "quantity": "100"
    }
  ]
}
~~~

projectId, note và lotId có thể bỏ qua, không nhận null. Vật tư theo dõi lô cần lotId; catalog adapter kiểm tra điều kiện này. Tối đa 200 dòng. quantity là chuỗi thập phân dương, tối đa 12 chữ số nguyên và 6 chữ số lẻ. PUT thêm version nguyên dương.

Trường ngoài DTO bị từ chối. Không lấy người thao tác, trạng thái hoặc quyền từ body.

Mã lỗi: 400 đầu vào sai; 401 chưa xác thực; 403 thiếu quyền; 404 không tìm thấy; 409 xung đột trạng thái hoặc version; 500 lỗi nội bộ. NestJS/Express xử lý JSON. Ứng dụng cha cấu hình giới hạn payload và logging theo quy ước chung.

Adapter có thể ném ApiError được xuất từ index.ts hoặc HttpException của NestJS. Không trả SQL, thông tin bí mật hoặc chi tiết nội bộ cho client.

## Contract tích hợp với các thành viên khác

Factory cung cấp đầy đủ các adapter sau:

- authenticate(req): xác minh token hoặc session thật; trả {userId} hoặc null. Không tin danh tính hoặc quyền do client tự khai báo.
- access.can(actor, permission): trả boolean theo quyền hiện hành; chỉ trả true khi được phép. Tên quyền hiện là đề xuất, cần ánh xạ với nhóm Authentication. Nếu phân quyền theo kho, cần bổ sung điều kiện vào truy vấn và posting trước khi sử dụng.
- repository.transaction(work): tạo transaction database và gọi work(tx). Mọi thao tác ghi, catalog và Inventory Core dùng cùng tx. Lỗi bất kỳ phải hoàn tác toàn bộ.
- repository.create(tx,data,actor): tạo phiếu DRAFT version 1 và các dòng, không ghi tăng tồn. Database sinh ID và mã phiếu duy nhất.
- repository.get(id): trả snapshot phiếu hoặc null.
- repository.list({page,pageSize}): truy vấn có thứ tự ổn định, phân trang và tổng số.
- repository.lock(tx,id): khóa dòng phiếu đến khi commit; trả snapshot độc lập hoặc null. Cả cập nhật và xác nhận đều dùng khóa này.
- repository.replace(tx,id,version,data): cập nhật phiếu và các dòng khi trạng thái vẫn là DRAFT và đúng version; tăng version. Sai điều kiện trả ApiError(409,...).
- repository.markConfirmed(tx,id,version,actor): chuyển DRAFT thành CONFIRMED, tăng version, lưu người và thời điểm xác nhận. Kiểm tra trạng thái/version bằng cập nhật có điều kiện.
- repository.audit(tx,{action,actor,before,after}): ghi nhật ký trong cùng transaction; không thay đổi snapshot before.
- catalog.validate(tx,data): kiểm tra vật tư, nhà cung cấp và công trình tồn tại, hoạt động; lô thuộc đúng vật tư và đáp ứng chính sách nhà cung cấp. Bổ sung điều kiện tiếp nhận/chất lượng sau khi BA chốt. Dữ liệu không hợp lệ trả ApiError 400 hoặc 409.
- inventory.postInbound(tx,input): gọi Inventory Core của Leader, ghi biến động dương và số dư nhất quán trong cùng transaction; không commit riêng. Dùng chung contract trong `../inventory-core/interfaces/inventory-posting.interface.ts`; kho, vật tư, lô và người thao tác được ánh xạ từ ID hoặc mã. Core chống ghi trùng theo `sourceType/sourceId/sourceLineKey`. Không chuyển chuỗi Decimal thành Number.

## Nghiệp vụ và giới hạn

BPMN AS-IS: kỹ thuật kiểm tra chất lượng; kế toán tiếp nhận, ghi mã lô, đếm hàng, kiểm tra mã vật tư rồi lập phiếu. Trả hàng cho nhà cung cấp, tạo mã vật tư mới hoặc hậu tố thuộc module khác.

DRAFT -> CONFIRMED và điểm ghi tăng tồn lúc xác nhận là thiết kế đề xuất theo demo, cần Leader/BA xác nhận. Phiếu nháp chưa tăng tồn. Chưa triển khai giá theo phạm vi của tài liệu gốc; chưa hỗ trợ sửa, hủy hoặc đảo phiếu đã xác nhận.

Nhà cung cấp bắt buộc là giả định cần chốt nếu có đối tượng nhập khác. Độ chính xác số lượng cần thống nhất với DB Owner. Module không tự tạo schema hoặc Inventory Core.

## Các bước còn lại trước khi hoàn thành TV3

- Thống nhất trạng thái phiếu, điều kiện ghi nhận và quyền với Leader/BA.
- Tích hợp schema/database, danh mục, Authentication và Inventory Core thật.
- Kiểm thử PostgreSQL với hai kết nối cùng xác nhận, cập nhật đồng thời với xác nhận, hoàn tác khi lỗi posting hoặc audit.
- Kiểm thử token, quyền thật và luồng nhập 100, xuất 20, tồn 80; đối chiếu nhật ký, thẻ kho và báo cáo.
- Review, CI và merge PR theo quy định chung.

Test transaction giả chỉ chứng minh luồng gọi và validation; chưa chứng minh khóa và transaction thật trên PostgreSQL. IN-002 còn chờ LEAD-007 và DB-005. Chưa đánh dấu hoàn tất tích hợp trước khi chạy các kiểm thử trên.

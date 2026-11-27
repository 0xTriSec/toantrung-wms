# Inbound Voucher — Phiếu nhập kho (Backend chung)

Module nhập kho theo BA UC02 + UC04/UC05: `DRAFT -> CONFIRMED`, chỉ khi CONFIRM mới gọi
`InventoryCoreService.postInbound` để ghi tăng tồn và tự lên nhật ký nhập – xuất.
Hủy ở mọi trạng thái (DESIGN DECISION 2026-11-18): KTT (`journal:cancel`) hủy cả
CONFIRMED đã ghi sổ — backend tự đảo tồn bằng bút toán `REVERSE_IN` trong cùng
transaction rồi chuyển sang `CANCELLED`; KHO chỉ tự hủy DRAFT do mình tạo.
Chạy trong ứng dụng NestJS chung (`backend/`), prefix toàn cục `api/v1`.

## Cài đặt và kiểm thử (chạy ở thư mục `backend/`)

~~~powershell
npm ci
npx tsc --noEmit
npm test
~~~

## Cấu trúc (Backend chung — đúng thư mục logic)

- `inbound-voucher.controller.ts`: REST API, Swagger, guard quyền (`journal:view` cho GET, `inbound:manage` cho POST/PUT/confirm). Không chứa query hay nghiệp vụ.
- `inbound-voucher.service.ts`: service NestJS — kiểm quyền, validate DTO, điều phối transaction `DRAFT -> CONFIRMED`.
- `inbound-voucher.dto.ts`: DTO + validation (`Decimal(18,3)`: 15 nguyên + 3 lẻ, > 0).
- `inbound-voucher.module.ts`: module production duy nhất, import `PrismaModule` + `InventoryCoreModule`.
- `inbound-voucher.ports.ts`: contract `InboundAdapters` (permission chuẩn `journal:view | inbound:manage`).
- `prisma-catalog.adapter.ts` + `prisma-inbound-repository.adapter.ts`: adapter Prisma thật, chạy trong đúng transaction chứng từ, `FOR UPDATE`/`FOR SHARE`.
- `index.ts`: export module/service/ports/dto cho AppModule.
- Validation dùng chung: `backend/src/common/validation.ts` (`authorize/validated/quantity/write`). Không còn `validation.ts`, `inbound-service.ts`, `guard`, `*.test.ts` standalone trong module.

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
| GET | / | journal:view | 200: {items,total,page,pageSize}; page mặc định 1, pageSize mặc định 20, tối đa 100 |
| GET | /:id | journal:view | 200: phiếu; trả 404 nếu không tìm thấy |
| POST | / | inbound:manage | 201: phiếu DRAFT (chưa tăng tồn) |
| PUT | /:id | inbound:manage | 200: thay toàn bộ phiếu nháp, yêu cầu version |
| POST | /:id/confirm | inbound:manage | 200: xác nhận phiếu, ghi tăng tồn + tự lên nhật ký, body {"version":1} |
| POST | /:id/cancel | inbound:manage (mở endpoint) + kiểm tra sở hữu/quyền trong service: `journal:cancel` (KTT) hủy mọi trạng thái — DRAFT hủy trực tiếp, CONFIRMED đã ghi sổ tự đảo tồn bằng `REVERSE_IN` rồi chuyển `CANCELLED`; `inbound:manage` (KHO) chỉ hủy DRAFT do chính mình tạo (`createdBy === actor.id`) và chưa ghi sổ; 403 khi hủy phiếu người khác | 200: hủy phiếu, body {"version":1,"cancelReason":"..."}; DRAFT đã có bút toán lệch trả 409; CONFIRMED hết tồn để đảo trả 409 `INSUFFICIENT_STOCK`; gọi lặp khi đã CANCELLED idempotent trả 200 |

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

projectId, note và lotId có thể bỏ qua, không nhận null. Vật tư theo dõi lô cần lotId; catalog adapter kiểm tra điều kiện này. Tối đa 200 dòng. quantity là chuỗi thập phân dương `Decimal(18,3)`: tối đa 15 chữ số nguyên và 3 chữ số lẻ, > 0, không qua Number. PUT thêm version nguyên dương.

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


## Sửa dữ liệu nguồn loại nhập (BE-RPT-06, mục 6 — 27/11/2026)

API tạo và sửa phiếu nhận thêm trường tùy chọn `receiptType`:

| Giá trị | Loại nhập |
|---|---|
| `purchase` | Nhập mua |
| `production` | Nhập thành phẩm |
| `return` | Nhập vật tư dư trả lại |
| `recovered` | Nhập vật tư thu hồi |
| `warranty` | Nhập hàng bảo hành thay thế |
| `other` | Nhập khác |

Trường này được lưu trong `goods_receipt_notes.receipt_type` và trả lại ở API tạo, sửa, danh sách, chi tiết và các thao tác đổi trạng thái. Giá trị ngoài danh sách hoặc `null` bị từ chối. Client cũ có thể bỏ qua trường này; khi sửa, việc bỏ qua không xóa loại nhập đã lưu. Phiếu cũ chưa có loại nhập giữ `NULL` trong database và response không tự gán `purchase`.

Trước khi chạy bản backend mới:

~~~powershell
npx prisma generate
npx prisma migrate deploy
npm run build
~~~

### Phần frontend cần nối để hoàn tất mục 6

- Gửi `receiptType` từ form trong payload tạo/sửa phiếu.
- Khi tải danh sách, chi tiết hoặc nhấn Tiếp tục, đọc `receiptType` từ API và ánh xạ nhãn tương ứng; bỏ giá trị cố định `Mua hàng`.
- Với phiếu cũ thiếu loại nhập, hiển thị chưa xác định để người dùng cập nhật theo chứng từ gốc.

Kiểm tra mã hiện tại cho thấy kho được gửi bằng mã và resolve sang ID ở backend; chưa có bằng chứng kho bị lưu sai. Không suy loại nhập từ kho.

Mục 7: giao diện đang gán `projectCode = projectId` khi tải lại phiếu. `projectId` là ID cơ sở dữ liệu hợp lệ; frontend cần tra mã công trình tương ứng. Phần sửa này không đổi ý nghĩa `projectId`.

Phạm vi bản sửa: dữ liệu nguồn loại nhập ở backend. Các mục đã ghi “đã fix”, công thức báo cáo, module xuất và kiểm kê giữ nguyên.

### Kiểm thử bản sửa

Đã chạy đạt 22 ca DTO/repository và 10 ca tích hợp PostgreSQL trên database riêng: đủ 6 loại nhập, tạo/đọc/danh sách/sửa phiếu, giữ loại nhập khi client cũ bỏ trường, giữ NULL với phiếu chưa xác định loại nhập, kiểm tra ràng buộc database. Các ca PostgreSQL gọi service/repository thật; không phải kiểm thử giao diện.

Chạy ở thư mục backend:

~~~powershell
npm test -- --runInBand --runTestsByPath src/modules/inbound-voucher/inbound-voucher.dto.spec.ts src/modules/inbound-voucher/prisma-inbound-repository.adapter.spec.ts
~~~

Để chạy tích hợp, đặt NODE_ENV=test và INBOUND_TEST_DATABASE_URL trỏ tới database kiểm thử đã áp dụng migration, tên kết thúc bằng _test. Suite cũng nhận INVENTORY_QUERY_TEST_DATABASE_URL để tương thích workflow CI hiện có.

~~~powershell
npm run test:e2e -- --runInBand --runTestsByPath test/inbound-voucher.e2e-spec.ts
~~~

Lint các file TypeScript nguồn đã thay đổi và build backend đã đạt. Kiểm tra web cục bộ xác nhận Swagger có receiptType; phần hiển thị frontend vẫn cần nối như mô tả bên trên.

## BE-RPT-06: Ghi sổ và reversal (27/11/2026)

Phạm vi: Phiếu nhập -> Inventory Core -> movement -> nguồn InventoryQueryService.report. Giữ nguyên công thức và mã của inventory-query, stock-report, ai-report.

### Lỗi đã tái hiện và cách sửa

| Trường hợp thử | Trước khi sửa | Sau khi sửa |
|---|---|---|
| SQL audit lỗi lúc xác nhận | Service vẫn trả snapshot CONFIRMED do nuốt lỗi | Lỗi truyền ra ngoài; transaction rollback, phiếu còn DRAFT, không có movement/tăng tồn |
| Phiếu nhiều dòng đã có một reversal hợp lệ | Dừng đảo cả phiếu, còn dòng chưa đảo nhưng vẫn CANCELLED | Kiểm tra và đảo từng dòng còn thiếu, không đảo lại dòng đã xử lý |
| Reversal cũ sai số lượng hoặc không có dòng nhập tương ứng | Có thể chấp nhận hủy và tiếp tục trừ tồn | 409 INBOUND_REVERSAL_MISMATCH, không tự sửa bút toán cũ |
| Phiếu DRAFT legacy đã có movement nhưng bị sửa ngày/lô/số lượng | Chứng từ thay đổi trong khi movement giữ nội dung cũ | 409 INBOUND_ALREADY_POSTED, giữ nguyên cả chứng từ và sổ |
| Hai yêu cầu xác nhận cùng lúc | Một yêu cầu có thể nhận lỗi raw PostgreSQL 40001 | 409 TRANSACTION_CONFLICT; thử lại không tạo movement trùng |

Bộ test dùng dữ liệu giả trên database riêng. Chưa có mã chứng từ thực tế bị sai báo cáo được cung cấp để đối chiếu trực tiếp; các kết luận trên là lỗi tái hiện bằng fixture kiểm thử, không phải kết luận về dữ liệu production.

### Kết quả kiểm tra

- Trước sửa: 5/16 ca lỗi (audit, partial reversal, reversal sai số lượng, sửa DRAFT đã ghi sổ, serialization). Sau đó bổ sung ca HTTP và reversal không có dòng gốc; ca reversal không có dòng gốc cũng tái hiện lỗi trước khi thêm guard.
- Sau sửa: 18/18 ca PostgreSQL/HTTP đạt; bao gồm nhiều kho/lô, Decimal lớn, ngày đầu/cuối kỳ, tồn đầu trước kỳ, xác nhận lại/đồng thời, hủy lại, hủy khác kỳ và rollback khi không đủ tồn.
- HTTP test đi qua controller/validation/service/Core/PostgreSQL và GET /stock-reports; actor được cấp bằng middleware thử. JWT/permission guard không nằm trong ca kiểm thử HTTP này.
- ESLint phần Inbound và file kiểm thử mới đạt; npm run build đạt.

Chạy tại thư mục backend. Đặt NODE_ENV=test và INBOUND_TEST_DATABASE_URL hoặc INVENTORY_QUERY_TEST_DATABASE_URL trỏ đến database thử riêng có tên kết thúc _test, đã áp dụng migration:

~~~powershell
npm run test:e2e -- --runInBand --runTestsByPath test/inbound-posting.e2e-spec.ts
npx eslint src/modules/inbound-voucher/inbound-voucher.service.ts src/modules/inbound-voucher/prisma-inbound-repository.adapter.ts
npm run build
~~~

Mỗi dòng chứng từ đã ghi sổ có đúng một IN theo sourceType/sourceId/sourceLineKey. Báo cáo có thể gộp nhiều movement thành một dòng kho/vật tư/lô; số dòng báo cáo không phải số movement.

### Bằng chứng chuyển cho owner inventory-query/ai-report

Lần kiểm tra web cục bộ trước sửa: GET /api/v1/stock-reports và GET /api/v1/inventory-journals trả 503 INVENTORY_SOURCE_UNAVAILABLE; backend/.env chưa có INVENTORY_QUERY_POLICY. Đây là vấn đề cấu hình nguồn đọc, không chứng minh movement nhập bị sai. Bộ test xác nhận cùng movement nguồn được đọc đúng một lần khi dùng policy đã khai báo cho fixture. Cần owner nguồn xác nhận policy cho môi trường web; không tự suy mapping kho hoặc số dư khởi tạo.

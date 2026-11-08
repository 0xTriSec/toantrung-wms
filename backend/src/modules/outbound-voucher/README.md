> Cập nhật: đã đăng ký trong AppModule bằng `.unconfigured()` theo yêu cầu mới của người dùng. Không có adapter giả. API đọc được khai báo với guard hiện có; thao tác ghi trả 503 cho tới khi nối adapter thật. Chưa chạy ứng dụng chính với PostgreSQL. Các ghi chú chưa đăng ký bên dưới là lịch sử kế hoạch và được thay thế bởi cập nhật này.

# Outbound Voucher (chưa đăng ký vào AppModule)

Module chỉ sửa các file trong phạm vi được giao. Không có migration, seed, thao tác DB hoặc đăng ký route vào ứng dụng chính.

## API đã triển khai

Prefix của ứng dụng: `/api/v1`.

| Method | Path | Quyền |
|---|---|---|
| POST | `/outbound-vouchers` | `outbound:create` |
| GET | `/outbound-vouchers?page=1&pageSize=20` | `outbound:view` |
| GET | `/outbound-vouchers/:id` | `outbound:view` |
| POST | `/outbound-vouchers/:id/confirm` | `outbound:confirm` |

POST nhận `{ warehouseId, projectId?, lines: [{ materialCode, batchId?, quantity }] }`.
`quantity` là chuỗi Decimal(18,3), lớn hơn 0. UUID là database ID, mã vật tư là mã canonical. Trường lạ bị từ chối, kể cả trạng thái, danh tính, thông tin phê duyệt hoặc trường chưa có trong schema.

Tạo phiếu `DRAFT` không giữ/trừ tồn; ID do DB sinh, số phiếu để null vì chưa có quy tắc sinh số. Xác nhận yêu cầu `APPROVED`, approvedById/approvedAt và xác minh độc lập qua policy adapter. Không có endpoint phê duyệt hoặc import bằng chứng từ client khi quy trình chưa được BA xác nhận. Không nhận hoặc ghi đè ngày chứng từ bằng ngày tùy chọn.

Danh sách trả `{ items, total, page, pageSize }`. Chi tiết và tạo/xác nhận trả `{ id, issueNumber, createdAt, warehouseId, projectId, status, createdById, approvedById, approvedAt, lines: [{ id, materialCode, batchId, quantity }] }`. Không trả giá. Các trạng thái DRAFT/APPROVED/CONFIRMED là contract triển khai của module, cần Lead xác nhận trước tích hợp với module khác. Không tự đổi trạng thái phiếu từ bên ngoài thành trạng thái này.

## Tích hợp cần Lead thực hiện (patch đề xuất, chưa áp dụng)

Trong `backend/src/app.module.ts`, thêm import `OutboundVoucherModule` và một module cung cấp catalog/policy adapter; thêm vào `imports`:

```ts
OutboundVoucherModule.registerAsync({
  imports: [ApprovedBusinessAdaptersModule],
  inject: [WarehouseCatalogAdapter, OutboundPolicyAdapter],
  useFactory: (catalog, policy) => ({ catalog, policy }),
}),
```

Tên adapter ở ví dụ là placeholder; **chưa tồn tại trong repository**. Không copy nguyên patch khi chưa có implementation và review owner. Contract thực tế ở `outbound-voucher.ports.ts`:

- Catalog owner cung cấp kiểm tra kho, vật tư đang hoạt động, batch thuộc vật tư và công trình đang hoạt động, trong transaction được truyền vào. Không thay bằng validation DTO thuần túy. Module này không đọc trực tiếp Prisma model của danh mục khác.
- Policy owner xác minh bằng chứng phê duyệt do server quản lý gắn với đúng phiên bản/nội dung từng dòng, người duyệt được ủy quyền, hợp đồng, đối tượng nhận Mã KH và ngày giao dịch; trả false nếu thiếu. Giữ consistency/lock bằng chứng trong transaction. Không dùng mỗi status/approvedById/approvedAt để kết luận đã duyệt.
- `createdAt` là ngày duy nhất lưu được trên GoodsIssueNote. Confirmation dùng ngày này để ghi movement. Policy chỉ được cho phép nếu ngày đó đúng ngày giao dịch đã được phê duyệt; nếu cần ngày chứng từ độc lập, DB Owner phải thiết kế trước. Schema thiếu nơi lưu người nhận, tham chiếu lệnh/hợp đồng và bằng chứng bất biến; chưa có nguồn server tin cậy thì **không thể xác nhận phiếu mới**. Không nhét dữ liệu vào trường không liên quan.
- SALES bị từ chối đọc mặc định. Chỉ mở khi BA chốt phạm vi và adapter `salesReadScope` cung cấp bộ lọc DB tin cậy cho cả danh sách và chi tiết.

Xác nhận khóa hàng phiếu bằng `FOR UPDATE`, gọi `InventoryCoreService.postOutbound({ context: tx }, ...)`, rồi đổi trạng thái trong **cùng transaction**. Inventory Core chịu trách nhiệm atomic check tồn và movement/balance, không có truy vấn trừ tồn trực tiếp ở module này. Request xác nhận lại sau khi CONFIRMED trả phiếu hiện có mà không ghi movement mới. Stable source = OUTBOUND_VOUCHER + ID phiếu + ID dòng. Hai phiếu khác nhau dùng cơ chế khóa/kiểm tra tồn của Core. Không retry tự động giao dịch lỗi; lỗi conflict trả 409 để client tải lại/thử lại.

Chính sách không xuất âm đang được Core bắt buộc; tài liệu BA vẫn ghi là đề xuất. Lead/BA cần xác nhận trước production. Không mở đường bypass Core. Schema thiếu actor/time xác nhận riêng và bảng audit nghiệp vụ; movement lưu actor, nhưng audit đầy đủ cho sửa/hủy/duyệt là phần cần owner cung cấp. Chưa triển khai sửa/hủy.

## Kiểm thử

Unit tests nằm trong module, dùng Prisma/Core/catalog/policy mocks và dữ liệu giả. Test đồng thời dùng transaction mock tuần tự; **không chứng minh khóa/rollback PostgreSQL thật**. Cần DB test được cho phép để kiểm tra hai connection, thiếu tồn giữa hai phiếu khác nhau, lỗi sau khi Core đã ghi và rollback movement/balance, constraint và endpoint qua global JWT guards. Không chạy integration trên DB dùng chung.

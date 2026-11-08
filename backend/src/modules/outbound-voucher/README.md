# Outbound Voucher API

## Trạng thái thực tế

Module đã có source và unit/contract/DI tests. Nhánh PR #41 chưa đăng ký module trong AppModule và chưa có catalog/policy adapter production. Không tuyên bố API đã hoạt động end-to-end. Commit AppModule 3029a28 nằm riêng trên nhánh cũ, chỉ dùng unconfigured(), không thuộc PR này.

`unconfigured()` đăng ký controller/service nhưng không cung cấp adapter: đọc cần Prisma/DB hợp lệ, tạo/xác nhận trả 503 OUTBOUND_ADAPTERS_UNAVAILABLE. Đây là trạng thái chưa cấu hình được thông báo rõ, không phải adapter giả.

## HTTP contract

Ứng dụng dùng prefix `/api/v1`.

| Method | Path | Permission |
|---|---|---|
| POST | /outbound-vouchers | outbound:create |
| GET | /outbound-vouchers | outbound:view |
| GET | /outbound-vouchers/:id | outbound:view |
| POST | /outbound-vouchers/:id/confirm | outbound:confirm |

Tạo nháp nhận `{ warehouseId, projectId?, lines: [{ materialCode, batchId?, quantity }] }`. Số lượng là chuỗi Decimal(18,3) dương. ID kho/lô/công trình là UUID; materialCode là mã canonical. Từ chối trường lạ, kể cả userId/status/approvedById. Danh tính lấy từ CurrentUser qua hệ thống guard chung.

Tạo DRAFT không giữ/trừ tồn. issueNumber để null vì chưa chốt quy tắc sinh số. Danh sách phân trang `{ items, total, page, pageSize }`; chi tiết trả header và lines với quantity chuỗi 3 số lẻ, không trả giá.

Xác nhận yêu cầu APPROVED, approvedById/approvedAt và policy.canConfirm trả đúng boolean true từ nguồn server tin cậy. Không có endpoint cho client tự khai báo đã duyệt. Kho/công trình/vật tư/lô được kiểm tra lại trong transaction. Row lock của phiếu giữ đến cuối transaction; gọi Core.postOutbound cùng Prisma transaction rồi cập nhật CONFIRMED. SourceType/sourceId/lineKey ổn định; replay phiếu CONFIRMED không ghi thêm movement. Core kiểm tra tồn nguyên tử, module không trực tiếp sửa Inventory/InventoryTransaction.

SALES bị từ chối xem mặc định; chỉ mở khi có salesReadScope theo quyết định BA. Adapter trả scope null/undefined/sai kiểu bị từ chối; không mặc định thành truy vấn toàn bộ.

## registerAsync và dependency cần owner cung cấp

- PrismaModule cung cấp PrismaService; InventoryCoreModule export InventoryCoreService.
- WarehouseCatalogPort: validateWarehouse, validateLine (vật tư active/lô đúng vật tư), validateProject, dùng transaction được truyền vào.
- OutboundPolicyPort: canConfirm xác minh người nhận Ma KH, hợp đồng, ngày giao dịch, người duyệt và đúng nội dung phiếu; tùy chọn salesReadScope.
- registerAsync kiểm tra các phương thức adapter khi khởi tạo; cấu hình policy sai bị từ chối trước khi chạy nghiệp vụ.

MaterialCatalogService.findOne/ProjectSiteService.findOne hiện không nhận transaction chung; không có public contract độc lập đầy đủ cho kho/lô. Không gọi Prisma model nội bộ của owner để lách contract.

Sau khi owner có adapter thật, AppModule chỉ thêm import/đăng ký Outbound trong PR này. Mẫu dưới đây CHƯA áp dụng; OwnerAdaptersModule/OwnerCatalogAdapter/OwnerOutboundPolicyAdapter là placeholder, chưa tồn tại:

```ts
OutboundVoucherModule.registerAsync({
  imports: [OwnerAdaptersModule],
  inject: [OwnerCatalogAdapter, OwnerOutboundPolicyAdapter],
  useFactory: (catalog, policy) => ({ catalog, policy }),
})
```

Không copy placeholder vào runtime hoặc thay adapter bằng noop. Sau PR đầu merge, PR còn lại phải cập nhật develop và chỉ thêm đăng ký của module còn lại.

## Các điểm chưa chốt

- Trạng thái schema mặc định PENDING, module dùng DRAFT/APPROVED/CONFIRMED: cần BA/Leader thống nhất.
- Schema thiếu người nhận và ngày chứng từ riêng. Movement hiện dùng createdAt; policy chỉ được cho phép nếu ngày này đúng ngày đã được duyệt. Nếu cần ngày độc lập, DB Owner phải thiết kế trước.
- Thiếu nguồn bằng chứng duyệt bất biến, không thể mở xác nhận thật chỉ dựa vào ba cột approval.
- Core chưa điền issueId, truy vết qua sourceType/sourceId; owner cần thống nhất quan hệ query.
- Inventory Query policy phải ánh xạ mã OUT của Core. Chính sách không xuất âm cần được nhóm xác nhận, không bypass Core.
- Chưa có contract audit đầy đủ cho sửa/hủy; chưa mở sửa/hủy.

## Chạy kiểm tra

Từ repository có Node/npm, backend dependencies và Prisma Client đã sẵn sàng:

```sh
cd backend
npm run build
npx tsc --noEmit --incremental false
npx eslint 'src/modules/outbound-voucher/**/*.ts'
npm test -- --runInBand --runTestsByPath src/modules/outbound-voucher/outbound-voucher.service.spec.ts src/modules/outbound-voucher/http-contract.spec.ts src/modules/outbound-voucher/module-composition.spec.ts
npm test -- --runInBand
```

Các test này dùng Prisma/Core/catalog/policy test doubles. DI compile và HTTP metadata test không chứng minh PostgreSQL/JWT end-to-end. Khi được cấp DB test và đủ adapter/AppModule, cần E2E tạo/đọc/xác nhận, movement/balance, thiếu tồn, replay, hai connection cạnh tranh và rollback sau Core/cập nhật phiếu. Không chạy migration/seed trên DB chung hoặc production.

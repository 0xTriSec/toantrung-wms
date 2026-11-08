# Stocktaking API

## Trạng thái thực tế

Module đã có source và unit/contract/DI tests. Nhánh PR #42 chưa đăng ký vào AppModule và chưa có catalog adapter production. Commit AppModule 3029a28 ở nhánh cũ chỉ dùng unconfigured(), không thuộc PR này. Chưa kiểm chứng luồng nghiệp vụ PostgreSQL/JWT thật.

unconfigured() không cung cấp adapter giả; các endpoint ghi trả 503 STOCKTAKE_ADAPTERS_UNAVAILABLE. Chỉ dùng registerAsync khi có adapter thật phù hợp contract.

## HTTP contract

Prefix `/api/v1`.

| Method | Path | Permission |
|---|---|---|
| POST | /stocktakes | stocktake:manage |
| GET | /stocktakes | stocktake:manage |
| GET | /stocktakes/:id | stocktake:manage |
| PATCH | /stocktakes/:id/counts | stocktake:manage |

Tạo nhận `{ warehouseId, stockTakeNumber, stockTakePeriod, stockTakeDate: 'YYYY-MM-DD', note?, lines: [{ materialCode, batchId? }] }`. Không trùng cặp vật tư/lô. Số phiếu unique; actor lấy từ CurrentUser, trạng thái IN_PROGRESS do server đặt.

Snapshot tồn hiện tại được đọc qua Core.getBalance trong một transaction RepeatableRead tại lúc tạo đợt. stockTakeDate chỉ là ngày nghiệp vụ, không phải historical lookup; thiếu timestamp snapshot riêng nếu nghiệp vụ cần lưu thời điểm chính xác.

Nhập đếm nhận `{ lines: [{ detailId, actualQuantity, discrepancyReason? }] }`. Số lượng là chuỗi Decimal(18,3) không âm; detail phải thuộc đợt, chưa đếm, trạng thái IN_PROGRESS. Validate toàn bộ batch trước khi ghi và khóa hàng đợt trong transaction. Chặn recount khi chưa có contract audit sửa dữ liệu.

Danh sách trả `{ items, total, page, pageSize }`; chi tiết trả header và lines. Chưa đếm: isCounted=false, response actualQuantity/discrepancyQuantity=null (DB actualQuantity phải lưu placeholder 0). Đếm bằng 0: isCounted=true và actualQuantity='0.000'. Chênh lệch response = actualQuantity - systemQuantity bằng Prisma.Decimal.

## discrepancyQuantity — cần DB Owner quyết định

Schema khai báo optional Decimal(18,3), @default(dbgenerated()) và chú thích GENERATED ALWAYS AS. Migration 20261103040000 tạo ordinary nullable DECIMAL(18,3), không có công thức hoặc trigger; chưa có migration sau đó giải quyết.

Code hiện không ghi/không tin cột DB này; response tự tính. Vì vậy báo cáo đọc trực tiếp discrepancy_quantity có thể nhận null/giá trị cũ. Không được coi persistence của chênh lệch đã hoàn thiện.

Hai phương án cần owner phê duyệt MỘT:

1. **DB generated STORED:** CASE WHEN is_counted THEN actual_quantity - system_quantity ELSE NULL END. Ứng dụng không ghi cột này. DB Owner thiết kế migration phù hợp PostgreSQL 16 để đổi cột thường, kiểm tra phụ thuộc view/index, khóa bảng, dữ liệu cũ và dải Decimal. Test trên bản sao được phép trước khi triển khai.
2. **Ứng dụng quản lý cột thường:** bỏ dbgenerated/chú thích generated trong schema; service ghi actualQuantity/isCounted/discrepancyQuantity cùng transaction và NULL khi chưa đếm. Owner chốt backfill giá trị cũ và trách nhiệm mọi writer.

Chưa tự chọn phương án, chưa sửa schema/migration và chưa chạy backfill. Cả hai phương án không được điều chỉnh Inventory.

## Adapter và AppModule

StocktakeCatalogPort thuộc module này, gồm validateWarehouse và validateLine trong transaction được truyền vào. Cần owner cung cấp public contract kiểm tra kho, vật tư active, lô đúng vật tư. Module không import Outbound và không dùng Prisma model nội bộ của owner.

Mẫu đăng ký CHƯA áp dụng; OwnerAdaptersModule/OwnerCatalogAdapter chỉ là placeholder chưa tồn tại:

```ts
StocktakeModule.registerAsync({
  imports: [OwnerAdaptersModule],
  inject: [OwnerCatalogAdapter],
  useFactory: (catalog) => ({ catalog }),
})
```

AppModule của PR này chỉ thêm Stocktake. Sau PR kia merge, fetch/rebase develop trước khi thêm hunk tích hợp để không ghi đè module đã được merge.

## Audit, trạng thái và tồn kho

stockTakerId hiện lưu người tạo đợt, không thay thế audit actor/time của từng lần nhập đếm. Chưa có workflow chuyển trạng thái/gửi duyệt/duyệt được xác nhận; chưa mở endpoint stocktake:approve. Chưa triển khai sửa kết quả đã đếm.

Không có thao tác cập nhật Inventory hoặc ghi InventoryTransaction ở tạo đợt/nhập đếm/tính chênh lệch. Không tự điều chỉnh tồn kể cả khi bổ sung duyệt sau này mà chưa có contract.

## Chạy kiểm tra

Với Node/npm, backend dependencies và Prisma Client đã chuẩn bị:

```sh
cd backend
npm run build
npx tsc --noEmit --incremental false
npx eslint 'src/modules/stocktake/**/*.ts'
npm test -- --runInBand --runTestsByPath src/modules/stocktake/stocktake.service.spec.ts src/modules/stocktake/http-contract.spec.ts src/modules/stocktake/module-composition.spec.ts
npm test -- --runInBand
```

Test hiện dùng Prisma/Core/catalog doubles, không thay thế E2E. Khi có DB test được cấp quyền và đủ AppModule/adapter/schema decision, cần kiểm thử HTTP/JWT thật, lưu snapshot/actual/difference, zero/uncounted, audit/state và xác minh Inventory không thay đổi. Chưa có DB test được xác nhận thì báo BLOCKED, không chạy seed/migration tùy ý.

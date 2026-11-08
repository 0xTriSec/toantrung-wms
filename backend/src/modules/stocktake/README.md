> Cập nhật: đã đăng ký trong AppModule bằng `.unconfigured()` theo yêu cầu mới của người dùng. Không có adapter giả. API đọc được khai báo với guard hiện có; thao tác ghi trả 503 cho tới khi nối adapter thật. Chưa chạy ứng dụng chính với PostgreSQL. Các ghi chú chưa đăng ký bên dưới là lịch sử kế hoạch và được thay thế bởi cập nhật này.

# Stocktaking (chưa đăng ký vào AppModule)

| Method | Path (sau `/api/v1`) | Quyền |
|---|---|---|
| POST | `/stocktakes` | `stocktake:manage` |
| GET | `/stocktakes?page=1&pageSize=20` | `stocktake:manage` |
| GET | `/stocktakes/:id` | `stocktake:manage` |
| PATCH | `/stocktakes/:id/counts` | `stocktake:manage` |

Tạo: `{ warehouseId, stockTakeNumber, stockTakePeriod, stockTakeDate: 'YYYY-MM-DD', note?, lines: [{ materialCode, batchId? }] }`. Mỗi cặp vật tư/lô chỉ xuất hiện một lần. Người tạo lấy từ AuthUser; số phiếu do người dùng nhập, DB unique bảo vệ cạnh tranh. Kho, vật tư và lô kiểm tra qua adapter của catalog owner.

Snapshot là tồn hiện tại **tại transaction tạo đợt**, với RepeatableRead và `InventoryCoreService.getBalance`, không phải tồn lịch sử tại stockTakeDate. Không nhận systemQuantity từ client và không chụp lại tồn khi nhập thực kiểm. stockTakeDate chỉ là ngày nghiệp vụ; thiếu snapshot timestamp riêng, cần DB Owner xác nhận nếu cần lưu thời điểm chính xác.

Nhập thực kiểm: `{ lines: [{ detailId, actualQuantity: '0.000', discrepancyReason? }] }`. Mỗi detail phải thuộc đợt hiện tại, chưa đếm và đợt phải ở IN_PROGRESS. Toàn bộ batch được validate trước khi ghi; transaction giữ khóa hàng đợt. Lần đếm đầu tiên được ghi; recount bị chặn để tránh sửa giao dịch khi chưa có contract audit. Cần owner cung cấp audit actor/time cho từng lần kiểm đếm trước khi mở chỉnh sửa. Chưa có workflow chuyển trạng thái/submit/approve đã chốt nên chỉ tạo và giữ IN_PROGRESS.

Response chi tiết gồm header và `lines: [{ id, materialCode, batchId, systemQuantity, isCounted, actualQuantity, discrepancyQuantity, discrepancyReason }]`; danh sách bọc `{ items, total, page, pageSize }`. Số lượng trả chuỗi 3 chữ số lẻ. Chưa đếm: actualQuantity/discrepancyQuantity là null dù cột actual_quantity phải lưu placeholder 0; đã đếm 0: isCounted=true và actualQuantity='0.000'. Không được dùng tổng actual_quantity thô mà bỏ qua is_counted.

## Bất nhất DB cần owner xác nhận

`schema.prisma` gắn `@default(dbgenerated())` và chú thích GENERATED ALWAYS AS cho discrepancyQuantity, nhưng migration `20261103040000_stocktake_and_inventory` tạo cột DECIMAL(18,3) thường, nullable, không công thức/trigger. Không có migration sau đó giải quyết. Code **không ghi/không tin cột này**, tính bằng Prisma.Decimal `actualQuantity - systemQuantity` khi serialize, và trả null khi chưa đếm. Vì vậy cột DB có thể vẫn null/stale nếu báo cáo khác đọc trực tiếp; DB Owner cần thống nhất thiết kế và tạo migration riêng nếu muốn persisted/generated. Chưa áp dụng thay đổi DB nào; phần ghi nhận/đối chiếu qua API không cần đổi schema.

## Tích hợp cần Lead thực hiện (chưa áp dụng)

Trong `backend/src/app.module.ts`, import StocktakeModule và module cung cấp catalog adapter, rồi thêm:

```ts
StocktakeModule.registerAsync({
  imports: [ApprovedBusinessAdaptersModule],
  inject: [WarehouseCatalogAdapter],
  useFactory: (catalog) => ({ catalog }),
}),
```

Tên adapter minh họa chưa tồn tại. Contract dùng các hàm transaction-aware validateWarehouse/validateLine trong stocktake.ports.ts, không truy vấn Prisma model danh mục trực tiếp. Stocktake sở hữu validation.ts, stocktake-query.dto.ts và StocktakeCatalogPort riêng; không import Outbound Voucher và có thể build/test độc lập.

**Không có bất kỳ thao tác điều chỉnh Inventory hay ghi InventoryTransaction nào.** `stocktake:approve` chưa gắn endpoint vì thiếu workflow, audit, và contract điều chỉnh đã được xác nhận. Quyền approve riêng không thay thế manage. Việc owner có phê duyệt chênh lệch sau này cũng không được tự động biến thành điều chỉnh tồn nếu chưa có contract.

Tests dùng mock, không kết nối DB. Cần integration test được cho phép để xác minh snapshot nhiều dòng và transaction/constraint PostgreSQL thật. Không chạy migration, db push, integration test hoặc ghi DB dùng chung.

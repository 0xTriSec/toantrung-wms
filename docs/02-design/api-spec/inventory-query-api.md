# Inventory Query API

Phạm vi: chỉ đọc nhật ký, thẻ kho và báo cáo số lượng. Không tạo phiếu, ghi tồn, điều chỉnh, hủy giao dịch, tính giá hoặc xuất Excel. Nguồn duy nhất là ledger đã ghi sổ của Inventory Core; không tổng hợp riêng từ bảng phiếu nhập/xuất.

## Endpoint

| GET (sau prefix `/api/v1`) | Quyền | Kết quả |
|---|---|---|
| `/inventory-journals` | `journal:view` | Nhật ký theo thứ tự ngày chứng từ, sequence ghi sổ, ID |
| `/stock-cards/:materialCode` | `stock:view` | Thẻ kho vật tư, tồn sau mỗi biến động |
| `/stock-reports` | `stock:view` | Nhập xuất tồn nhóm theo loại tồn + kho + mã vật tư + lô |

Tất cả dùng guard JWT, bắt đổi mật khẩu và PermissionsGuard toàn cục của ứng dụng cha. Không dùng `@Public()`. Nhà cung cấp và kinh doanh không có quyền đọc ba API này. Giám đốc chỉ đọc thẻ kho/báo cáo theo ma trận hiện hành.

Query: `from`, `to` dạng ngày thật `YYYY-MM-DD`, bao gồm cả hai đầu theo ngày nghiệp vụ Việt Nam; bỏ `from` nghĩa là từ đầu lịch sử; bỏ `to` mặc định hôm nay ở Việt Nam. `from > to` trả 400. Lọc chính xác `materialCode`, `lotCode`, `warehouseCode`, `projectCode`, `stockType` (`MATERIAL`, `TOOL`, `RECOVERED`). Nhật ký hỗ trợ thêm `operationType` theo mã nghiệp vụ của Core. Không nhận operationType ở thẻ kho/báo cáo vì lọc bỏ một loại biến động sẽ làm sai số tồn. Mã vật tư trên path thẻ kho ưu tiên hơn query.

`page` mặc định 1, tối đa 1000000; `pageSize` mặc định 20, tối đa 100. Mỗi response có `items,total,page,pageSize,from,to,asOf`. `asOf` là mốc snapshot dữ liệu do adapter trả về, không phải ngày cuối kỳ.

Thẻ kho có thêm `materialCode,opening,inbound,outbound,closing,scope`; từng dòng có `balance`. Báo cáo trả bốn số này trên từng nhóm. Tất cả số lượng là chuỗi Decimal, không ép sang JavaScript Number. Không cộng chung các vật tư khác đơn vị.

`opening = tổng biến động trước from`; `inbound/outbound = tổng tăng/giảm trong kỳ`; `closing = opening + inbound - outbound`. Tồn sau mỗi dòng và tổng kỳ được tính trước phân trang. Nhóm chỉ có tồn đầu kỳ vẫn xuất hiện. Vật tư chưa có lịch sử trả thẻ rỗng, bốn số bằng `"0"`; API không khẳng định mã đó có trong danh mục. Báo cáo chỉ có nhóm đã phát sinh lịch sử, không liệt kê toàn bộ danh mục số không.

Nếu lọc công trình, các số là lũy kế biến động liên quan công trình (`scope=PROJECT_MOVEMENTS`), không phải tồn vật lý của kho; không được dùng thay số tồn khả dụng để duyệt xuất. Khi không lọc công trình, `scope=STOCK`.

Ví dụ: `/stock-cards/VT001?from=2026-11-01&to=2026-11-30&warehouseCode=K1`. Tồn trước kỳ 10, nhập 100, xuất 20 trả `opening="10", inbound="100", outbound="20", closing="90"`.

## Tích hợp với Lead / Inventory Core

Hiện schema Prisma chỉ có Auth và Master Data, chưa có ledger, lô, số dư hoặc Inventory Core thật. Không tạo bảng riêng trong task này. Contract nằm ở `backend/src/modules/inventory-journal/inventory-query.ports.ts`. Các mã stockType, sequence và cách ánh xạ nghiệp vụ là contract đề xuất cần thống nhất với Lead/DB Owner.

AppModule đã đăng ký ba module và chia sẻ cùng nguồn đọc. Khi Core sẵn sàng, thay biến `inventoryQueryModule` bằng:

```ts
const inventoryQueryModule = InventoryJournalModule.registerAsync({
  imports: [InventoryCoreModule],
  inject: [InventoryCoreReadAdapter],
  useFactory: (source: InventoryCoreReadAdapter) => source,
});
// Trong imports của AppModule:
// inventoryQueryModule,
// StockCardModule.register(inventoryQueryModule),
// StockReportModule.register(inventoryQueryModule),
```

Hiện AppModule dùng `InventoryJournalModule.unconfigured()`; API trả 503 `INVENTORY_SOURCE_UNAVAILABLE` khi có quyền nhưng chưa có adapter thật. InventoryJournalModule export service cho hai module còn lại, không đăng ký trùng controller.

Adapter `read(scope, through)` phải:

- Truy vấn nguồn ledger chung trong một snapshot nhất quán (ví dụ PostgreSQL REPEATABLE READ), áp dụng scope trong DB, lấy toàn bộ lịch sử đến hết ngày through; không cắt từ from hoặc phân trang trước khi tính tồn.
- Trả đúng một dòng cho mỗi biến động, gồm số dư khởi tạo/migration và các bút toán đảo đã ghi sổ; không trả nháp, hàng không đạt, phiếu chưa posting hoặc nhân bản dòng do JOIN. Không bỏ giao dịch cũ nếu Core dùng bút toán đảo để hủy.
- Ánh xạ mọi tăng tồn thành IN, giảm tồn thành OUT với quantity dương. sequence là chuỗi số nguyên xác định thứ tự posting ổn định và duy nhất khi cùng ngày. Không dùng timestamp không duy nhất để thay thế.
- Giữ Decimal dưới dạng chuỗi, mã vật tư/lô/kho/công trình và thông tin chứng từ đúng nguồn. Dùng tên/đơn vị theo chính sách snapshot của Core. Không loại vật tư ngừng hoạt động nếu vẫn có lịch sử/tồn.
- Trả cả ba loại tồn khi không lọc stockType. Tồn vật tư, công cụ và thu hồi phải được Core phân loại, không đoán từ tên danh mục.
- Giới hạn khối lượng scan theo khả năng vận hành; nếu vượt ngưỡng trả lỗi rõ ràng (503), tuyệt đối không cắt dữ liệu gây sai tồn. Bản hiện tại tính trong bộ nhớ trên snapshot; dữ liệu lớn cần chuyển tính tổng/window sang DB sau khi chốt schema, giữ nguyên semantics và kiểm thử đối chiếu.

Không có provider bộ nhớ hoặc dữ liệu demo trong đường chạy production. Hoàn tất kết nối production cần Lead cung cấp adapter thật, kiểm thử PostgreSQL dưới posting đồng thời và đối chiếu nhập 100, xuất 20, tồn 80 giữa cả ba API. Đăng ký module và build thành công chưa đồng nghĩa hoàn tất tích hợp dữ liệu thật.

## Kiểm thử

Trong backend: `npm test -- --runInBand inventory-query`. Có kiểm thử Decimal, thứ tự posting, phân trang sau tính tồn, tồn đầu kỳ, nhóm chỉ có tồn đầu kỳ, bộ lọc, kỳ sai, nguồn lỗi, HTTP validation và PermissionsGuard thật. HTTP test gắn danh tính giả, không thay kiểm thử JWT với DB thật của ứng dụng chung.

# Inventory Query

Ba controller chỉ đọc: `inventory-journals`, `stock-cards/:materialCode`, `stock-reports`.

Đặc tả, công thức, giới hạn và hướng dẫn tích hợp: [inventory-query-api.md](../../../../docs/02-design/api-spec/inventory-query-api.md).

AppModule đã đăng ký InventoryJournalModule, StockCardModule và StockReportModule dùng chung service đọc. Hiện dùng `unconfigured()` trả 503 vì Inventory Core/schema ledger chung chưa có trong repo. Thay bằng `InventoryJournalModule.registerAsync` với adapter thật khi Core sẵn sàng; truyền cùng dynamic module vào `StockCardModule.register(...)` và `StockReportModule.register(...)`. Không dùng adapter giả làm nguồn production. Không tạo migration hoặc ghi số dư trong module này.

Kiểm thử từ thư mục backend: `npm test -- --runInBand inventory-query`.

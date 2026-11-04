# feat(inventory-query): API nhật ký, thẻ kho và báo cáo tồn

## Nội dung thay đổi

- Thêm API nhật ký nhập–xuất, thẻ kho và báo cáo tồn đầu kỳ, nhập, xuất, tồn cuối kỳ.
- Hỗ trợ lọc thời gian, nghiệp vụ, vật tư, lô, kho, công trình và phân trang.
- Tính số lượng bằng Decimal; phân quyền `journal:view` và `stock:view`.
- Chỉ đọc nguồn Inventory Core chung, không tự ghi tồn.

Đã đăng ký ba module vào AppModule và rebase từ `origin/develop`. **Chờ tích hợp:** adapter Inventory Core thật; khi chưa cấu hình nguồn, API trả 503.

## Liên kết

- Issue: bổ sung `Closes #<số Issue>` khi mở PR.
- [Tài liệu API và tích hợp](../02-design/api-spec/inventory-query-api.md)
- [Log kiểm thử](../../qa/test-cases/inventory-query-test-results.txt)
- [Log build và kiểm thử sau review](../../qa/test-cases/inventory-query-build-results.txt)

## Loại thay đổi

- [x] feat
- [x] docs
- [x] test

## Danh sách kiểm tra

- [x] 17 test đạt, ESLint các module mới đạt.
- [x] Đã cập nhật tài liệu, chỉ sửa trong phạm vi được giao.
- [x] Không chứa bí mật/dữ liệu thật; không ghi tồn.
- [x] Đã đăng ký InventoryJournalModule, StockCardModule, StockReportModule.
- [x] Build backend đạt; toàn bộ 10 suites, 77 tests đạt sau rebase.
- [ ] Tích hợp Inventory Core và kiểm thử PostgreSQL thật.
- [ ] CI, review và merge đạt.

## Cách chạy và kiểm thử

```powershell
cd backend
npm.cmd ci
npx.cmd prisma generate
npm.cmd test -- --runInBand inventory-query
npx.cmd eslint src/modules/inventory-journal src/modules/stock-card src/modules/stock-report
npm.cmd run build
npm.cmd run start:dev
```

Chạy API cần cấu hình DB; truy vấn dữ liệu thật cần adapter theo tài liệu. Swagger: `http://localhost:3000/api/docs`.

## Ảnh kiểm thử

Ảnh dựng từ log chạy thực tế: **2 suites, 17 tests đạt; ESLint exit code 0**. Chưa kiểm thử DB/JWT thật.

![Kết quả kiểm thử Inventory Query](../../qa/test-cases/inventory-query-test-results.png)

Sau review: build exit code 0, 77 tests đạt, ESLint các module mới đạt. Ảnh dựng từ log chạy thực tế:

![Build và kiểm thử sau review](../../qa/test-cases/inventory-query-build-results.png)

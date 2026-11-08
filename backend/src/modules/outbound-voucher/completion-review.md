# Trạng thái bàn giao Outbound Voucher

Tài liệu này phản ánh phần source của PR #41; không khẳng định đã hoàn thành tích hợp production.

## Đã có

- Controller, DTO/Swagger, service và contract adapter.
- Tạo nháp, danh sách/chi tiết, xác nhận có điều kiện trong transaction chung với Inventory Core.
- Validation, phân quyền hiện có, row lock và stable movement keys.
- Unit/contract/DI tests độc lập với Stocktake. Kết quả chạy mới được ghi trong mô tả PR; không dùng đường dẫn máy cá nhân làm hướng dẫn chung.

## Chưa hoàn thành

- Catalog/policy adapter production và nguồn xác minh người nhận/phê duyệt.
- AppModule registerAsync với adapter thật.
- E2E PostgreSQL/JWT cho chức năng Xuất kho, concurrency và rollback thật.
- Issue/reviewer và quyết định BA về trạng thái/ngày chứng từ/phê duyệt/phạm vi Sales.

Chi tiết endpoint, dependency và phương án tích hợp ở README.md. Không đưa placeholder adapter vào runtime.

## Điều kiện Ready

Build/typecheck/lint/unit test PASS chưa đủ. Chỉ Ready khi có adapter thật, AppModule hợp lệ, PostgreSQL/JWT E2E của task PASS và CI của head cuối PASS. Không tự approve/merge/đánh dấu Done.

## Bảo toàn lịch sử

Nhánh cũ feature/be-outbound-stocktake và commit AppModule 3029a28 giữ nguyên. PR #40 đã đóng sau khi tách thành #41/#42; không xóa nhánh cũ trước khi hai PR con merge. Việc sửa email/rebase chỉ áp dụng commit của người phụ trách, có backup và lease kiểm tra remote, không force push thiếu kiểm soát.

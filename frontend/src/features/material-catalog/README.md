# Material catalog — frontend

Phạm vi: module Danh mục vật tư và các danh mục liên quan trong giao diện WMS.

## Chạy

Tại thư mục frontend: `npm run dev`.
Mở `/material-catalog` theo cổng Vite hiển thị. MainLayout, Header và Sidebar được tái sử dụng.

## Màn hình

- `/material-catalog`: danh sách, tìm mã/tên, lọc trạng thái/loại/nhóm, bộ lọc kho/NCC, phân trang.
- `/material-catalog/new`: phiếu thêm vật tư nhiều dòng. Mỗi dòng có loại cố định (Vật tư, Công cụ dụng cụ hoặc Vật tư thu hồi), nhóm vật tư riêng, đơn vị tính chọn từ danh mục và mã lô tham chiếu tùy chọn.
- `/material-catalog/materials/:code`: thông tin vật tư, lịch sử các lô.
- `/material-catalog/materials/:code/edit`: sửa vật tư. Mã được giữ nguyên để bảo toàn tham chiếu.
- `/material-catalog/suppliers`: tìm kiếm, xem, thêm, sửa, ngừng/kích hoạt nhà cung cấp, khách hàng và tổ.
- Nhân viên và tài khoản được quản lý tập trung tại Thiết lập > Người dùng & phân quyền; module Danh mục không tạo dữ liệu nhân viên riêng để tránh lệch đồng bộ.
- Kho và đơn vị tính vẫn là dữ liệu tham chiếu của form vật tư/chứng từ, nhưng không có màn hình quản lý riêng khi BA chưa xác nhận quyền thêm, sửa.
- Tra cứu lô hàng thuộc module Tồn kho (`/inventory/lots`), không đặt trong Danh mục.

## Dữ liệu và quy tắc

Giữ khóa cũ `wms_material_catalog_v1` dạng mảng; dữ liệu cũ không có loại vật tư được suy ra an toàn khi đọc và không bị ghi đè. Loại đối tác cũ `RECIPIENT` được đọc thành Khách hàng, `BOTH` được giữ tương thích như Nhà cung cấp.
Các danh mục liên quan dùng khóa cục bộ `wms_catalog_suppliers_v1`, `wms_catalog_warehouses_v1`, `wms_catalog_units_v1`.
Mã vật tư được giữ cách viết; so sánh trùng bỏ khoảng trắng đầu/cuối và không phân biệt hoa thường. Chặn cả mã trùng giữa các dòng trong cùng phiếu. Kiểm tra toàn bộ trước khi ghi một lần.
Tham chiếu NCC/kho/ĐVT bằng mã. Đổi tên không làm mất liên kết. Ngừng sử dụng ẩn khỏi lựa chọn mới, không xóa tham chiếu cũ.
Lô trong danh mục chỉ là thông tin tra cứu, không tạo phiếu nhập hoặc tăng tồn. Không chứa nghiệp vụ nhập kho, kiểm kê hoặc tính giá.
Có thể đọc lịch sử từ khóa phiếu cũ `wms_mock_goods_receipts` qua contract nội bộ; không import hoặc sửa module nhập kho. Loại phiếu nháp, giữ phiếu hủy để đối chiếu. Mã lô dòng ưu tiên hơn mã lô chung trên phiếu.
Các dữ liệu trong catalog.mock.ts là ví dụ demo, không phải dữ liệu doanh nghiệp đã xác nhận. Dữ liệu tài chính không có trong form.

## Tự kiểm tra UI

1. Mở danh sách ở desktop (1440/1920px), tablet (768px), điện thoại (375px). Form/bộ lọc xuống dòng; bảng cuộn ngang, footer không che nút.
2. Bấm Thêm vật tư. Nhập mã/tên/ĐVT, thêm dòng thứ hai. Thử mã giống nhau khác hoa/thường hoặc khoảng trắng -> phải báo trùng, chưa lưu dòng nào.
3. Chọn kho và NCC, lưu phiếu hợp lệ. Kiểm tra danh sách rồi reload còn dữ liệu.
4. Mở chi tiết, chỉnh tên/ghi chú/ngừng sử dụng. Mã bị khóa, lịch sử lô giữ nguyên.
5. Trong NCC thêm một mã, thử thêm lại -> chặn. Đổi tên NCC đã liên kết -> chi tiết vật tư hiện tên mới.
6. Kiểm tra danh sách kho/ĐVT tham chiếu vẫn xuất hiện trong phiếu thêm vật tư.
7. Bổ sung mã lô tham chiếu (chọn kho bắt buộc), xem trong lịch sử vật tư và Tồn theo mã lô. Không xuất hiện phiếu nhập mới.
8. Tìm kiếm không có kết quả -> empty state. Thử tên/mã chỉ có khoảng trắng -> form chặn.
9. Mở trực tiếp URL chi tiết/sửa rồi reload, gồm mã có dấu `/` (URL encode).
10. Hủy/rời phiếu đang nhập -> yêu cầu xác nhận trước khi bỏ dữ liệu chưa lưu.

## Kiểm tra kỹ thuật

- `npm run build`: PASS, còn cảnh báo bundle lớn hơn 500 kB.
- `vitest run src/features/material-catalog/materialStorage.test.ts`: 9/9 PASS.
- Cần QA kiểm tra trực quan UI/responsive theo checklist trên trước khi nghiệm thu.

# Material catalog — frontend preview

Nhánh: `feature/fe-material-catalog`.
Phạm vi: module này và route preview trong `frontend/src/routes/AppRoutes.tsx`.
Không sửa Sidebar, Header, MainLayout, auth, module khác hoặc cấu hình chung.

## Chạy

Tại thư mục frontend: `npm run dev`.
Mở `/__preview/material-catalog` theo cổng Vite hiển thị. Route chỉ bật khi development.
MainLayout/Header/Sidebar được tái sử dụng; điều hướng riêng của Danh mục đặt trong vùng nội dung vì Sidebar không được sửa.

## Màn hình

- `/__preview/material-catalog`: danh sách, tìm mã/tên, lọc trạng thái/nhóm, bộ lọc kho/NCC, phân trang.
- `/__preview/material-catalog/new`: phiếu thêm vật tư nhiều dòng. Mỗi dòng gồm mã, tên, nhóm, đơn vị tính, mã lô tham chiếu tùy chọn, tình trạng, ghi chú và trạng thái sử dụng. Thông tin kho/NCC/SPCT/hợp đồng dùng chung cho phiếu.
- `/__preview/material-catalog/materials/:code`: thông tin vật tư, lịch sử các lô.
- `/__preview/material-catalog/materials/:code/edit`: sửa vật tư. Mã được giữ nguyên để bảo toàn tham chiếu.
- `/__preview/material-catalog/suppliers`: tìm kiếm, xem, thêm, sửa, ngừng/kích hoạt NCC.
- `/__preview/material-catalog/warehouses`: danh mục kho.
- `/__preview/material-catalog/units`: danh mục đơn vị tính.
- `/__preview/material-catalog/lots`: tra lô theo vật tư/kho; chọn vật tư để xem lịch sử.

## Dữ liệu và quy tắc

Giữ khóa cũ `wms_material_catalog_v1` dạng mảng; dữ liệu cũ không có trường mới vẫn đọc được. Mẫu chỉ dùng khi chưa có khóa; không tự ghi đè localStorage.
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
6. Thêm kho/ĐVT, kiểm tra xuất hiện trong phiếu thêm vật tư. Ngừng sử dụng thì không cho liên kết mới.
7. Bổ sung mã lô tham chiếu (chọn kho bắt buộc), xem ở Lô hàng và lịch sử vật tư. Không xuất hiện phiếu nhập mới.
8. Tìm kiếm không có kết quả -> empty state. Thử tên/mã chỉ có khoảng trắng -> form chặn.
9. Mở trực tiếp URL chi tiết/sửa rồi reload, gồm mã có dấu `/` (URL encode).
10. Hủy/rời phiếu đang nhập -> yêu cầu xác nhận trước khi bỏ dữ liệu chưa lưu.

## Kiểm tra kỹ thuật

- `npm run build`: PASS, còn cảnh báo bundle lớn hơn 500 kB.
- `vitest run src/features/material-catalog/materialStorage.test.ts`: 9/9 PASS.
- Chưa xác nhận trực quan trên trình duyệt: quyền mở URL preview cho công cụ chưa được cấp. Cần người dùng tự kiểm tra UI/responsive theo checklist trên.
- Chưa commit/push; chưa tuyên bố nghiệm thu DONE.

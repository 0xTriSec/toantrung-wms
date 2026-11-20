# Hướng dẫn Danh sách phiếu xuất kho (dành cho Kinh doanh)

Ngày: 2026-11-20. Phạm vi: vai trò Bộ phận kinh doanh — chỉ xem (`outbound:view`).

## 1. Đăng nhập
- Mở trang đăng nhập, nhập tên đăng nhập (ví dụ `kinhdoanh01`) và mật khẩu được cấp.
- Sau đăng nhập bạn vào thẳng **Danh sách phiếu xuất** (`/outbound`), không qua Tổng quan nội bộ.
- Hết phiên: màn hình báo phiên hết hạn, bấm về trang đăng nhập.

## 2. Danh sách phiếu xuất
- Đầu trang: 4 số Dòng dữ liệu / Kho nghiệp vụ / Phiếu xuất / Chờ duyệt — số liệu thật từ phiếu đã duyệt/hoàn thành mà bạn được xem.
- Bộ lọc: Trạng thái (Nháp / Đã duyệt / Hoàn thành / Đã hủy — bạn thường chỉ thấy Đã duyệt và Hoàn thành), Nhóm vật tư, nút Bộ lọc.
- Tìm kiếm: nhập số chứng từ, mã vật tư hoặc mã lô (ví dụ `PX2026000010`).
- Bảng: mỗi vật tư là một dòng — SỐ CT, NGÀY CT (dd/MM/yyyy), MÃ VT, TÊN VẬT TƯ, SỐ LƯỢNG (định dạng Việt Nam), MÃ LÔ, KHO, MÃ CÔNG TRÌNH, ĐỐI TƯỢNG NHẬN, TRẠNG THÁI. Phân trang ở cuối bảng.
- Bạn chỉ thấy nút **Xem** — không có Tạo/Sửa/Duyệt/Xác nhận/Hủy.

## 3. Chi tiết phiếu
- Bấm **Xem**: số CT, ngày, kho xuất, trạng thái, đối tượng nhận, công trình, bảng vật tư (mã, tên, lô, số lượng, đơn vị).
- Phiếu chưa có số CT (hiển thị "—") là dữ liệu cũ đang chờ xác minh — báo lại kế toán, không tự sửa.

## 4. Giới hạn cần biết
- Bạn chỉ xem phiếu **Đã duyệt** và **Hoàn thành**. Phiếu nháp nội bộ và phiếu hủy không hiện ở đây.
- Không tạo / sửa / duyệt / xác nhận / hủy phiếu; không xuất Excel; không thấy đơn giá, thành tiền, tồn kho, ghi chú nội bộ.
- Vào đường dẫn nội bộ khác (ví dụ Tổng quan): màn hình báo "Bạn không có quyền truy cập (403)".
- Mất mạng / máy chủ bận: màn hình báo lỗi thân thiện kèm nút **Thử lại** — không hiện số liệu giả.
- Cần gì thêm (tạo yêu cầu giao hàng, theo dõi tiến độ theo công trình của mình, xem giá...): liên hệ kế toán — hiện là **câu hỏi chờ BA**.

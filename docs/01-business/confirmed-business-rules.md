# Quy tắc nghiệp vụ đã xác nhận

Tổng hợp từ buổi làm việc với BA, nguồn là [open-questions.md](open-questions.md). Mục nào còn điểm chưa rõ được ghi "cần làm rõ" kèm số câu hỏi. Khi BA hoặc doanh nghiệp thay đổi, cập nhật file này trước, rồi cập nhật các tài liệu thiết kế liên quan.

## 1. Danh mục vật tư và mã

| Quy tắc | Câu hỏi |
|---|---|
| Mã vật tư không được trùng | 1 |
| Khi giá nhập của một vật tư thay đổi, mã gốc được gắn hậu tố theo đợt nhập (ví dụ `N_ACG7512_1`, `N_ACG7512_2`) | 1, 2 |
| Nhập hàng mới thì tạo mã vật tư mới | 2 |
| Mong muốn sinh hậu tố tự động khi giá nhập thay đổi, cần làm rõ quy tắc cụ thể | 3, 31 |
| Mã SPCT dựa trên hợp đồng, cần làm rõ nguồn dữ liệu | 4, 32 |
| Mã lô do Kế toán kho tự nhập | 4 |
| Đối tượng nhập là nhà cung cấp, định danh bằng Mã KH. Đối tượng xuất cũng dùng Mã KH | 16 |

## 2. Nhập kho

| Quy tắc | Câu hỏi |
|---|---|
| Đơn nhập được theo dõi theo tiến trình: Vừa tạo đơn, Đang giao, Hoàn thành. Cần làm rõ ai chuyển trạng thái | 5, 33 |
| Hàng không đạt chất lượng không được đưa vào tồn kho | 7 |

## 3. Xuất kho

| Quy tắc | Câu hỏi |
|---|---|
| Quy trình: Bộ phận kinh doanh ký hợp đồng, Giám đốc duyệt lệnh xuất vật tư dựa trên hợp đồng, Bộ phận kho xác nhận xuất | 8 |
| Phiếu xuất cần duyệt trước khi trừ tồn. Có hai trường hợp: phiếu đã được Giám đốc duyệt (kho chỉ xác nhận xuất), và phiếu do Kế toán kho hoặc Kế toán tổng hợp tự tạo. Cần làm rõ hình thức duyệt và người duyệt trường hợp thứ hai | 6, 25, 26 |
| Bộ phận kinh doanh được xem đơn xuất. Cần làm rõ phạm vi xem | 18, 27 |

## 4. Kiểm kê, điều chỉnh, lưu vết

| Quy tắc | Câu hỏi |
|---|---|
| Kế toán kho hoặc Kế toán tổng hợp được xác nhận chênh lệch kiểm kê | 10 |
| Có chênh lệch thì Kế toán kho gửi yêu cầu cho Kế toán tổng hợp duyệt | 11 |
| Tồn kho cập nhật theo thời gian thực | 12 |
| Sửa, hủy giao dịch phải lưu vết người thực hiện | 13 |

## 5. Giá và phạm vi

| Quy tắc | Câu hỏi |
|---|---|
| Doanh nghiệp có công cụ tính giá sẵn (Fast). Cần làm rõ hệ thống nhập giá từ Fast hay tự tính | 14, 29 |
| Quản lý cả vật tư tồn kho, vật tư thu hồi và kho công cụ dụng cụ, theo từng mã vật tư và mã lô | 15 |
| Hệ thống chạy song song và độc lập với Asia, không có quyền xuất dữ liệu sang Asia | 21 |

## 6. Người dùng và phân quyền

| Quy tắc | Câu hỏi |
|---|---|
| Nhà cung cấp có tài khoản, mỗi nhà cung cấp một tài khoản | 17, 22 |
| Bộ phận kinh doanh có tài khoản xem đơn xuất | 18 |
| Giám đốc được xuất báo cáo ra Excel | 19 |
| Quên mật khẩu: gửi yêu cầu cho Kế toán tổng hợp duyệt và cấp lại. Cần làm rõ cách hiển thị mật khẩu mới | 20, 28 |
| Kế toán tổng hợp không phê duyệt yêu cầu nhập bổ sung vật tư | 24 |
| Thời hạn phiên và chính sách mật khẩu do IT quyết định | 23, 30 |

## 7. Trường dữ liệu chứng từ

| Trường | Phiếu nhập | Phiếu xuất | Nhật ký chung |
|---|---|---|---|
| Loại nghiệp vụ | | | Có |
| Ngày chứng từ | Có | Có | Có |
| Số chứng từ | Có | Có | Có |
| Nhà cung cấp, nơi nhận, đối tượng | Nhà cung cấp | Nơi nhận | Đối tượng |
| Mã kho | Có | Có | Có |
| Mã lô | Có | Có | Có |
| Mã vật tư | Có | Có | Có |
| Số lượng | Có | Có | Có |
| Đơn giá | Có | Có | Có |
| Chi phí | Có | | Có |
| Thành tiền | Có | Có | Có |
| Mã SPCT | Có | Có | Có |
| Diễn giải | Có | Có | Có |
| Trạng thái | | | Có |

Tên cột trong cơ sở dữ liệu do Backend Lead chốt khi có ERD chung.

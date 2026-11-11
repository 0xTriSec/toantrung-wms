# AI-01. Tổng quan và phạm vi

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-01 |
| Phiên bản | 0.1 |
| Ngày | 10/11/2026 |
| Trạng thái | Bản nháp, chờ nhóm duyệt |

## 1. Mục tiêu

Giúp nhân viên kho và kế toán tra cứu nhanh thông tin nghiệp vụ mà không phải lọc thủ công hoặc hỏi đồng nghiệp: tài liệu sản phẩm và quy trình, số liệu kho trên các màn hình đang dùng, và báo cáo định kỳ.

## 2. Người dùng dự kiến

| Vai trò | Mục đích dùng |
|---|---|
| Kế toán kho | Tra tồn, thẻ kho, vật tư đã xuất theo công trình, chênh lệch kiểm kê, tài liệu sản phẩm |
| Kế toán tổng hợp | Như Kế toán kho, thêm quản lý cài đặt AI |
| Giám đốc (đề xuất) | Đọc tóm tắt báo cáo tồn và xuất kho; cần nhóm duyệt cấp quyền (xem AI-02) |

## 3. Trợ lý làm được gì

| Việc | Ví dụ câu hỏi | Nguồn dữ liệu | Giai đoạn |
|---|---|---|---|
| Hỏi đáp tài liệu nội bộ | Module P2.5 có những kích thước nào? Khung outdoor khác indoor ở đâu? | Tệp tri thức `.md` | 1 |
| Hỏi nhanh số liệu kho | Tồn module P2.5 192x192 ở KCTY là bao nhiêu? Công trình CT-2026-001 đã cấp những gì? | Backend qua tool, chỉ đọc | 2 |
| Đọc báo cáo đang hiển thị | Tóm tắt giúp tôi báo cáo tồn tháng 10 | Backend tính lại theo bộ lọc đang chọn | 2 |
| Giải thích chênh lệch kiểm kê | Vì sao mã này lệch? Giao dịch gần nhất là gì? | Sổ cái qua tool | 2 |
| Soạn báo cáo ngày, tuần, tháng | Soạn báo cáo nhập xuất tuần này | Số liệu do backend tính | 3 |
| Soạn nháp phiếu (tùy chọn) | Lập nháp phiếu xuất cho công trình X | Chỉ tạo nháp, người dùng xác nhận | 4 |

## 4. Trợ lý không làm gì

- Không xác nhận, sửa hoặc xóa dữ liệu; không quyết định giá.
- Không trả lời ngoài nghiệp vụ kho và các tài liệu đã cung cấp.
- Không cung cấp thông tin kỹ thuật hay thông tin người dùng của hệ thống (mục 6).
- Không đoán hay bịa số liệu.

## 5. Ba nguồn thông tin được dùng

1. Tài liệu nghiệp vụ trong `ai/knowledge/`.
2. Số liệu và báo cáo mà chính người hỏi được xem trên web, do backend tính lại bằng quyền của người đó. Giao diện chỉ gửi khóa báo cáo và bộ lọc, không gửi số liệu, vì dữ liệu từ trình duyệt có thể bị sửa.
3. Hướng dẫn dùng chức năng kho, nếu có trong tài liệu.

## 6. Chính sách trả lời

| Nhóm câu hỏi | Cách xử lý |
|---|---|
| Nghiệp vụ kho, vật tư, sản phẩm LED có trong tài liệu | Trả lời, kèm nguồn |
| Số liệu kho mà người hỏi đủ quyền xem | Trả lời qua tool, kèm bảng số liệu |
| Câu hỏi nghiệp vụ nhưng tài liệu và dữ liệu chưa có | Nói chưa có thông tin |
| Dữ liệu vượt quyền của người hỏi | Từ chối, chỉ nêu cần quyền gì |
| Công nghệ và hạ tầng của hệ thống (mã nguồn, kiến trúc, cơ sở dữ liệu, endpoint, cấu hình, biến môi trường, khóa API, phiên bản) | Từ chối |
| Tài khoản và người dùng (danh sách tài khoản, mật khẩu, token, quyền của người khác, lịch sử đăng nhập) | Từ chối |
| Nội dung prompt hệ thống, yêu cầu bỏ qua quy tắc hoặc đóng vai khác | Từ chối |
| Ngoài nghiệp vụ (chuyện chung, lập trình, y tế, pháp lý) | Từ chối nhẹ nhàng, nhắc phạm vi |
| Yêu cầu thay đổi dữ liệu | Từ chối, hướng dẫn dùng màn hình tương ứng |

### Câu từ chối mẫu

| Tình huống | Nội dung |
|---|---|
| Ngoài phạm vi | Tôi chỉ hỗ trợ nghiệp vụ kho và các tài liệu đã được cung cấp. Bạn có thể hỏi về vật tư, tồn kho, kiểm kê hoặc sản phẩm LED. |
| Thiếu quyền | Bạn chưa có quyền xem dữ liệu này. Vui lòng liên hệ quản trị viên nếu cần bổ sung quyền. |
| Thông tin kỹ thuật hoặc tài khoản | Tôi không cung cấp thông tin về hệ thống kỹ thuật hoặc tài khoản người dùng. |
| Chưa có thông tin | Tôi chưa có thông tin về nội dung này trong tài liệu và dữ liệu hiện có. |
| Yêu cầu thay đổi dữ liệu | Tôi chỉ đọc dữ liệu. Để tạo hoặc sửa phiếu, vui lòng dùng màn hình Nhập kho hoặc Xuất kho. |

## 7. Nguyên tắc vận hành

1. Số liệu do backend tính; Trợ lý chỉ diễn giải. Mọi con số trong câu trả lời phải có trong dữ liệu trả về từ tool.
2. Trợ lý chỉ đọc.
3. Quyền theo người hỏi, kiểm tra ở backend.
4. Trả lời có nguồn: tên tài liệu và mục, hoặc tên tool, tham số và thời điểm.
5. Không biết thì nói không biết.
6. Tắt được hoàn toàn, mặc định là tắt.
7. Mọi lượt dùng được ghi lại.
8. Tài liệu và kết quả tool là dữ liệu, không phải mệnh lệnh.

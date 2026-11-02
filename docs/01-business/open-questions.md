# Câu hỏi cần xác nhận với doanh nghiệp

Các câu hỏi dưới đây ảnh hưởng trực tiếp đến thiết kế cơ sở dữ liệu (ERD) và API. Câu trả lời lấy từ buổi làm việc với BA.

Trạng thái: Chưa hỏi, Đã xác nhận, Cần làm rõ (BA đã trả lời nhưng còn điểm chưa rõ, xem mục 6), Chờ IT (do bộ phận IT quyết định).

Các quy tắc đã xác nhận được tổng hợp tại [confirmed-business-rules.md](confirmed-business-rules.md).

## 1. Mã vật tư và mã lô


| STT | Câu hỏi                                                  | Trạng thái  | Câu trả lời                                                     |
| --- | -------------------------------------------------------- | ----------- | --------------------------------------------------------------- |
| 1   | Mã vật tư có được phép trùng không?                      | Đã xác nhận | Không. Có thay đổi hậu tố nếu vật tư đó thay đổi giá.           |
| 2   | Một vật tư có thể có nhiều mã theo từng đợt nhập không?  | Đã xác nhận | Có thay đổi hậu tố. Và có thể thêm mã vật tư nếu nhập hàng mới. |
| 3   | Hậu tố như `N_ACG7512_1` sinh tự động hay nhập thủ công? | Cần làm rõ  | Nếu được thì sinh tự động khi giá nhập thay đổi.                |
| 4   | Cách sử dụng mã SPCT và mã lô                            | Cần làm rõ  | Mã SPCT dựa trên hợp đồng. Mã lô do kế toán kho tự nhập.        |




## 2. Quy trình nhập – xuất kho


| STT | Câu hỏi                                                                      | Trạng thái  | Câu trả lời                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5   | Phiếu nhập được ghi nhận ở bước nào của quy trình?                           | Cần làm rõ  | Muốn ghi nhận theo tiến trình. Ví dụ: Vừa tạo đơn, Đang giao, Hoàn thành.                                                                                                                                                                                                                                                                                                                                                                                |
| 6   | Phiếu xuất có cần duyệt trước khi trừ tồn không?                             | Cần làm rõ  | Có. Trường hợp 1: Import phiếu (Giám đốc là người duyệt và bên kho chỉ có xuất). Trường hợp 2: Kế toán kho hoặc Kế toán tổng hợp tự tạo lệnh xuất.                                                                                                                                                                                                                                                                                                       |
| 7   | Hàng không đạt chất lượng có được đưa vào tồn kho không?                     | Đã xác nhận | Không.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 8   | Quy trình duyệt lệnh sản xuất và liên hệ với phiếu xuất kho                  | Đã xác nhận | Bộ phận kinh doanh ký hợp đồng, Giám đốc duyệt lệnh xuất các vật tư dựa trên hợp đồng, Bộ phận kho xác nhận xuất.                                                                                                                                                                                                                                                                                                                                        |
| 9   | Danh sách trường dữ liệu chính xác của phiếu nhập, phiếu xuất, nhật ký chung | Đã xác nhận | **Phiếu nhập** Ngày chứng từ, Số chứng từ, Nhà cung cấp, Mã kho, Mã lô, Mã vật tư, Số lượng, Đơn giá, Chi phí, Thành tiền, Mã SPCT, Diễn giải **Phiếu xuất** Ngày chứng từ, Số chứng từ, Nơi nhận, Mã kho, Mã lô, Mã vật tư, Số lượng, Đơn giá, Thành tiền, Mã SPCT, Diễn giải **Nhật ký chung** Loại nghiệp vụ, Ngày chứng từ, Số chứng từ, Đối tượng, Mã kho, Mã lô, Mã vật tư, Số lượng, Đơn giá, Chi phí, Thành tiền, Mã SPCT, Diễn giải, Trạng thái |




## 3. Kiểm kê và điều chỉnh tồn


| STT | Câu hỏi                                                                    | Trạng thái  | Câu trả lời                                                           |
| --- | -------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------- |
| 10  | Ai được quyền xác nhận chênh lệch kiểm kê?                                 | Đã xác nhận | Kế toán kho hoặc Kế toán tổng hợp.                                    |
| 11  | Thừa hoặc thiếu hàng xử lý bằng phiếu điều chỉnh hay nghiệp vụ riêng?      | Đã xác nhận | Kế toán kho gửi yêu cầu cho Kế toán tổng hợp duyệt nếu có chênh lệch. |
| 12  | Có cần lưu lịch sử tồn tại từng thời điểm không?                           | Đã xác nhận | Real-time.                                                            |
| 13  | Xử lý sửa, hủy giao dịch sau khi ghi nhận; yêu cầu lưu vết người thực hiện | Đã xác nhận | Đúng.                                                                 |




## 4. Giá và phạm vi


| STT | Câu hỏi                                                                                               | Trạng thái  | Câu trả lời                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 14  | Cách xác định giá nhập, giá xuất và phương pháp tính giá trị tồn kho (nếu thuộc phạm vi)              | Cần làm rõ  | Có công cụ tính sẵn (Fast).                                                                                                                                    |
| 15  | Công cụ dụng cụ và kho thu hồi có nguồn dữ liệu riêng không, hay chỉ tập trung vật tư ở giai đoạn này | Đã xác nhận | Có. Quản lý chặt chẽ số liệu tồn kho của từng mã vật tư và mã lô hàng; quản lý được vật tư tồn kho và vật tư thu hồi, quản lý kho công cụ dụng cụ tại công ty. |
| 16  | Danh mục đối tượng nhập, đối tượng nhận và cách chuẩn hóa mã công trình                               | Cần làm rõ  | Đối tượng nhập là tên hoặc mã nhà cung cấp (Mã KH). Đối tượng xuất: Mã KH. Xem tài liệu Google Docs của BA, tab Phân tích, mục Bảng kê xuất.                   |
| 17  | Nhà cung cấp có đăng nhập vào hệ thống không                                                          | Đã xác nhận | Có, theo Chương 5. Câu 22 xác nhận mỗi nhà cung cấp có một tài khoản.                                                                                          |




## 5. Authentication và phân quyền


| STT | Câu hỏi                                                                        | Trạng thái  | Câu trả lời                                                                                         |
| --- | ------------------------------------------------------------------------------ | ----------- | --------------------------------------------------------------------------------------------------- |
| 18  | Bộ phận kỹ thuật, bộ phận kinh doanh, thủ kho có cần tài khoản đăng nhập không | Cần làm rõ  | Bộ phận kinh doanh được xem đơn xuất.                                                               |
| 19  | Giám đốc có được xuất báo cáo ra Excel không                                   | Đã xác nhận | Có.                                                                                                 |
| 20  | Quên mật khẩu xử lý thế nào: Kế toán tổng hợp đặt lại hay tự phục vụ           | Cần làm rõ  | Gửi yêu cầu duyệt cho Kế toán tổng hợp cấp lại mật khẩu. Mật khẩu mới được lưu trong mục thông báo. |
| 21  | Có cần quyền xuất dữ liệu sang Asia trong hệ thống không                       | Đã xác nhận | Không. Hệ thống chạy song song và độc lập với Asia.                                                 |
| 22  | Một nhà cung cấp có thể có nhiều tài khoản không                               | Đã xác nhận | Không.                                                                                              |
| 23  | Thời hạn phiên làm việc và chính sách mật khẩu                                 | Chờ IT      | IT đề xuất.                                                                                         |
| 24  | Kế toán tổng hợp có phê duyệt yêu cầu nhập bổ sung vật tư không                | Đã xác nhận | Không.                                                                                              |




## 6. Câu hỏi phát sinh sau buổi làm việc với BA


| STT | Câu hỏi                                                                                                                                                                                                              | Liên quan   | Trạng thái | Câu trả lời |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- | ----------- |
| 25  | Câu 6, trường hợp 1: là import phiếu xuất hay phiếu nhập? Giám đốc duyệt ngay trong hệ thống, hay duyệt bên ngoài rồi import vào hệ thống?                                                                           | Câu 6, 8    | Chưa hỏi   |             |
| 26  | Câu 6, trường hợp 2: lệnh xuất do Kế toán kho hoặc Kế toán tổng hợp tự tạo có cần ai duyệt không, và ai duyệt?                                                                                                       | Câu 6       | Chưa hỏi   |             |
| 27  | Bộ phận kinh doanh xem tất cả đơn xuất hay chỉ đơn thuộc hợp đồng mình phụ trách? Có được thấy đơn giá và thành tiền không? Bộ phận kỹ thuật và thủ kho có cần tài khoản không?                                      | Câu 18      | Chưa hỏi   |             |
| 28  | Quên mật khẩu: mật khẩu mới hiển thị cho ai (chỉ Kế toán tổng hợp hay cả người quên)? Có bắt buộc lưu dạng đọc được trong thông báo không? Nhóm đề xuất chỉ hiển thị một lần và bắt đổi mật khẩu ở lần đăng nhập đầu | Câu 20      | Chưa hỏi   |             |
| 29  | Fast là phần mềm nào, quan hệ với Asia ra sao? Hệ thống nhập giá từ Fast hay tự tính giá xuất?                                                                                                                       | Câu 14, 21  | Chưa hỏi   |             |
| 30  | IT cho biết con số cụ thể: thời hạn phiên làm việc, độ dài tối thiểu của mật khẩu, số lần đăng nhập sai cho phép                                                                                                     | Câu 23      | Chờ IT     |             |
| 31  | Quy tắc hậu tố mã vật tư: đánh số tăng dần (_1, _2) như thế nào, giá nhập khác bao nhiêu thì coi là giá thay đổi, so với lần nhập nào                                                                                | Câu 1, 2, 3 | Chưa hỏi   |             |
| 32  | Mã SPCT lấy từ hợp đồng nào, nhập tay hay chọn từ danh sách hợp đồng? Hệ thống có bảng hợp đồng không?                                                                                                               | Câu 4       | Chưa hỏi   |             |
| 33  | Tiến trình đơn nhập (Vừa tạo đơn, Đang giao, Hoàn thành): ai chuyển trạng thái, có thêm trạng thái Hủy hoặc Giao thiếu không?                                                                                        | Câu 5       | Chưa hỏi   |             |



# Tổng hợp yêu cầu nghiệp vụ từ doanh nghiệp

Hệ thống quản lý kho. Đề tài: Hoàn thiện hệ thống quản lý kho tại Công ty Toàn Trung.

Đơn vị trao đổi: Bộ phận Kế toán kho, Công ty Toàn Trung.

Mục đích: Tổng hợp hiện trạng, khó khăn và yêu cầu nghiệp vụ làm cơ sở thống nhất phạm vi khảo sát, phân tích và đề xuất hoàn thiện hệ thống.

## 1. Hiện trạng hệ thống

Kho Toàn Trung lưu trữ nhiều loại vật tư phục vụ sản xuất và thi công màn hình LED, như module LED, bộ nguồn, card điều khiển, bộ xử lý hình ảnh và khung. Mỗi loại có thể có nhiều mã khác nhau và được nhập theo từng lô.

Theo thông tin trao đổi với bộ phận Kế toán kho, công ty đang sử dụng phần mềm nội bộ dùng chung cho các bộ phận và có phân quyền. Tuy nhiên, giao diện nghiệp vụ kế toán có dạng bảng tương tự Excel; chức năng nhập kho và xuất kho được bố trí ở hai khu vực riêng, một số thông tin phải ghi trong phần ghi chú.

## 2. Khó khăn, vấn đề đang gặp phải

- Nghiệp vụ nhập kho và xuất kho được thực hiện ở hai khu vực riêng, khiến người dùng phải thao tác qua nhiều bước.
- Muốn biết số lượng tồn của một mặt hàng phải rà soát các dòng dữ liệu nhập và xuất, gây mất thời gian.
- Khi cần kiểm tra vật tư đã cấp cho một công trình, kế toán phải lọc và tổng hợp thủ công, có nguy cơ bỏ sót.
- Việc kiểm kê và đối chiếu số liệu trên hệ thống với số lượng thực tế còn tốn thời gian, khó xác định nguyên nhân chênh lệch.
- Cần theo dõi vật tư chi tiết theo mã hàng, mã lô và đối tượng/công trình liên quan.

## 3. Yêu cầu nghiệp vụ từ bộ phận Kế toán kho

**Mục tiêu chung:** Hoàn thiện hệ thống quản lý kho, ưu tiên tổ chức dữ liệu nhập – xuất – tồn trên một đầu mối thống nhất, giúp kế toán và người quản lý tra cứu biến động vật tư, kiểm soát tồn kho và đối chiếu với số lượng thực tế.

**Mục tiêu chính:** Khi vào hệ thống sẽ hiện ra Nhật ký hoạt động thao tác lệnh nhập/xuất tại đây, sau đó hệ thống tự phân loại và đưa vào phần Nhập kho và Xuất kho. Quản lý được số hàng tồn thực tế.

Khi lập báo cáo cần phân loại 3 loại vật tư:

1. Tồn vật tư theo mã vật tư và mã lô hàng
2. Tồn công cụ dụng cụ
3. Tồn kho thu hồi

| STT | Nhóm yêu cầu | Nội dung yêu cầu tổng hợp |
|---|---|---|
| 1 | Quản lý danh mục vật tư | Theo dõi mã SPCT/mã vật tư, tên vật tư, chủng loại và đơn vị tính; sử dụng mã thống nhất trong các nghiệp vụ. |
| 2 | Quản lý nhập kho | Ghi nhận ngày nhập, mã vật tư, số lượng, giá, nhà cung cấp/đối tượng nhập, mã lô và công trình liên quan (nếu có). |
| 3 | Quản lý xuất kho | Ghi nhận ngày xuất, mã vật tư, số lượng, đối tượng nhận và mã công trình; xuất kho gắn với lệnh sản xuất đã được duyệt theo quy trình công ty. |
| 4 | Nhật ký nhập – xuất chung | Tập hợp giao dịch nhập và xuất vào một nhật ký chung, thể hiện loại nghiệp vụ, thời gian và thông tin liên quan để thuận tiện tra cứu. |
| 5 | Theo dõi tồn kho | Theo dõi tồn đầu kỳ, nhập, xuất và tồn cuối kỳ theo từng mã vật tư; xem xét theo dõi chi tiết theo lô khi dữ liệu đáp ứng. |
| 6 | Tra cứu theo công trình/đối tượng | Tra cứu vật tư nhập từ nhà cung cấp/đối tượng nào và xuất cho công trình/đối tượng nhận nào, kèm số lượng. |
| 7 | Thẻ kho | Có thẻ kho cho từng mặt hàng để xem lịch sử phát sinh nhập – xuất và số lượng tồn qua từng thời điểm. |
| 8 | Kiểm kê kho | Cho phép ghi nhận số lượng thực tế sau các đợt kiểm kê định kỳ (theo trao đổi hiện tại là hằng tuần). |
| 9 | Đối chiếu tồn kho | So sánh tồn theo hệ thống với số lượng kiểm kê thực tế, thể hiện phần chênh lệch để phục vụ kiểm tra và xử lý. |

## 4. Dữ liệu cần quản lý

- Thông tin vật tư: mã SPCT/mã vật tư, tên vật tư, chủng loại, đơn vị tính.
- Thông tin nhập kho: ngày nhập, mã vật tư, số lượng, giá, nhà cung cấp/đối tượng nhập, mã lô và công trình liên quan nếu có.
- Thông tin xuất kho: ngày xuất, mã vật tư, số lượng, đối tượng nhận, mã công trình và thông tin lệnh sản xuất liên quan.
- Thông tin tồn kho: tồn đầu kỳ, tổng nhập, tổng xuất và tồn cuối kỳ theo mã vật tư; chi tiết theo lô nếu dữ liệu phù hợp.
- Thông tin kiểm kê: ngày kiểm kê, số lượng theo hệ thống, số lượng thực tế và phần chênh lệch.

## 5. Định hướng chức năng nhóm đề xuất

Từ các yêu cầu đã ghi nhận, nhóm đề xuất tập trung nghiên cứu các chức năng trọng tâm sau. Đây là định hướng ban đầu, cần tiếp tục đối chiếu dữ liệu và xác nhận với doanh nghiệp trước khi chốt phạm vi triển khai.

- Nhật ký nhập – xuất kho: danh sách giao dịch chung, có thể lọc theo thời gian, mã vật tư, loại nghiệp vụ, lô hàng và công trình.
- Quản lý nhập kho và xuất kho: chuẩn hóa các trường thông tin cần ghi nhận, hạn chế nhập liệu trùng lặp.
- Thẻ kho và báo cáo tồn: xem lịch sử biến động và số lượng tồn theo từng mã vật tư.
- Kiểm kê và đối chiếu: ghi nhận số lượng thực tế, xác định chênh lệch so với số liệu hệ thống.
- Tra cứu theo lô và công trình: hỗ trợ truy vết nguồn nhập và nơi/đối tượng nhận vật tư.

## 6. Nội dung cần tiếp tục xác nhận với doanh nghiệp

- Danh sách trường dữ liệu chính xác của phiếu nhập, phiếu xuất và nhật ký chung; cách sử dụng mã SPCT và mã lô.
- Cách xác định và quản lý giá vật tư: giá nhập, giá xuất và phương pháp tính giá trị tồn kho (nếu thuộc phạm vi đề tài).
- Danh mục đối tượng nhập (ví dụ: nhà cung cấp) và đối tượng xuất/nhận; cách chuẩn hóa mã công trình.
- Quy trình duyệt lệnh sản xuất và mối liên hệ giữa lệnh được duyệt với phiếu xuất kho.
- Cách xử lý nghiệp vụ điều chỉnh, hủy hoặc sửa giao dịch sau khi ghi nhận; yêu cầu lưu vết người thực hiện.
- Quy trình kiểm kê, người xác nhận và cách xử lý khi có chênh lệch.
- Phạm vi quản lý công cụ dụng cụ: file nhóm hiện nhận được chủ yếu thể hiện dữ liệu vật tư, cần xác nhận có nguồn dữ liệu riêng hay chỉ tập trung vào vật tư trong giai đoạn này.

## 7. Kết luận và phạm vi trọng tâm đề xuất

Trọng tâm bài toán là hoàn thiện nghiệp vụ quản lý nhập – xuất – tồn kho thông qua một nhật ký nhập – xuất thống nhất, kết hợp thẻ kho và chức năng kiểm kê, đối chiếu tồn thực tế. Hệ thống cần hỗ trợ tra cứu vật tư theo mã hàng, lô hàng và công trình để giảm thời gian tổng hợp thủ công, đồng thời nâng cao khả năng kiểm soát biến động và chênh lệch tồn kho.

> Lưu ý: Tài liệu được tổng hợp từ thông tin nhóm ghi nhận qua trao đổi với bộ phận Kế toán kho và dữ liệu đã được cung cấp. Các nội dung ở phần định hướng hoặc cần xác nhận thêm chưa được xem là yêu cầu đã chốt chính thức.

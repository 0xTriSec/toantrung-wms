# Ma trận phân quyền

Trạng thái: Bản nháp, đã cập nhật theo câu trả lời của BA (xem `docs/01-business/open-questions.md`). Nguồn: Chương 5, BPMN, câu trả lời của BA.

Ký hiệu: Có = được phép. Trống = không được phép. "(chờ xác nhận)" = còn điểm chưa rõ với BA, số trong ngoặc là số câu hỏi.

## 1. Khái niệm

| Khái niệm | Ý nghĩa trong hệ thống |
|---|---|
| User (Account) | Tài khoản đăng nhập. Mỗi tài khoản có đúng một vai trò |
| Role | Vai trò. Có 5 vai trò cố định, nạp bằng seed |
| Permission | Quyền thực hiện một hành động trên một chức năng, đặt tên `resource:action` |
| Resource | Chức năng hoặc nhóm dữ liệu được kiểm soát (nhật ký, danh mục, tồn kho...) |

## 2. Năm vai trò

| Mã vai trò | Tên | Đối tượng trong doanh nghiệp | Căn cứ |
|---|---|---|---|
| `WAREHOUSE_ACCOUNTANT` | Kế toán kho | Nhân viên kế toán kho | Chương 5 |
| `GENERAL_ACCOUNTANT` | Kế toán tổng hợp | Kế toán tổng hợp | Chương 5 |
| `DIRECTOR` | Giám đốc | Ban giám đốc: xem báo cáo, duyệt lệnh xuất | Chương 5, câu 8, 19 |
| `SALES` | Bộ phận kinh doanh | Nhân viên kinh doanh, chỉ xem đơn xuất | Câu 18 |
| `SUPPLIER` | Nhà cung cấp (đối tượng nhập kho) | Bên ngoài công ty, mỗi nhà cung cấp một tài khoản, chỉ xem đơn của mình | Chương 5, câu 17, 22 |

Không có vai trò Quản trị viên: việc quản lý tài khoản thuộc về Kế toán tổng hợp.

Bộ phận kỹ thuật và thủ kho chưa được xác nhận có tài khoản (câu 18, 27), nên chưa tạo vai trò. Vì vai trò là dữ liệu seed, thêm vai trò sau này chỉ cần thêm dữ liệu, không phải sửa kiến trúc.

## 3. Ma trận quyền

| Permission | Ý nghĩa | Kế toán kho | Kế toán tổng hợp | Giám đốc | Kinh doanh | Nhà cung cấp | Căn cứ |
|---|---|---|---|---|---|---|---|
| `catalog:view` | Xem danh mục vật tư, lô, thành phẩm | Có | Có | | | | UC01 |
| `catalog:manage` | Thêm, sửa, xóa danh mục | Có | Có | | | | UC01 |
| `inbound:manage` | Tạo đơn nhập, ghi nhập, cập nhật trạng thái đơn nhập | Có | Có | | | | UC02, câu 5 |
| `outbound:view` | Xem đơn và phiếu xuất | Có | Có | Có | Có (chờ xác nhận, câu 27) | | UC03, câu 18 |
| `outbound:create` | Tạo phiếu xuất (trường hợp tự tạo) | Có | Có | | | | Câu 6 |
| `outbound:confirm` | Xác nhận xuất kho theo phiếu | Có | Có | | | | UC03, câu 8 |
| `outbound:approve` | Duyệt lệnh xuất | | | Có (chờ xác nhận, câu 25, 26) | | | Câu 6, 8 |
| `journal:view` | Xem và tra cứu nhật ký, bảng kê phiếu nhập và xuất | Có | Có | | | | UC04, UC05 |
| `journal:update` | Sửa dòng nhật ký | | Có | | | | UC09 |
| `journal:cancel` | Hủy dòng nhật ký, bắt buộc lý do | | Có | | | | UC09, câu 13 |
| `history:view` | Xem lịch sử thay đổi | | Có | | | | UC09, câu 13 |
| `stock:view` | Xem tồn kho, giá trị tồn, thẻ kho | Có | Có | Có | | | UC04 |
| `stocktake:manage` | Nhập thực kiểm, truy dòng lệch, xác nhận chênh lệch, gửi yêu cầu | Có | Có | | | | UC06, câu 10, 11 |
| `stocktake:approve` | Duyệt yêu cầu giải quyết chênh lệch | | Có | | | | Câu 11 |
| `recovery:manage` | Tiếp nhận và quản lý vật tư thu hồi | Có | Có | | | | UC07, câu 15 |
| `ccdc:manage` | Quản lý công cụ dụng cụ, cấp phát đồng phục | Có | Có | | | | UC08, câu 15 |
| `costing:adjust` | Điều chỉnh giá cuối tháng (chờ xác nhận, câu 14, 29) | | Có | | | | UC10 |
| `supplier-order:view-own` | Xem đơn nhập của chính mình | | | | | Có | UC11 |
| `report:export` | Xuất báo cáo ra Excel | Có | Có | Có | | | UC12, câu 19 |
| `user:manage` | Quản lý tài khoản, khóa, mở khóa, cấp lại mật khẩu, duyệt yêu cầu quên mật khẩu | | Có | | | | UC13, câu 20 |
| `ai:use` | Hỏi đáp và gợi ý bằng AI | Có | Có | | | | UC14 |

Tổng cộng 21 quyền. Kế toán tổng hợp có toàn bộ quyền của Kế toán kho (Chương 5), triển khai bằng cách gán đủ danh sách quyền trong seed, không làm cơ chế thừa kế vai trò.

Đã loại khỏi ma trận so với bản trước:

| Nội dung | Lý do |
|---|---|
| Quyền xuất dữ liệu sang Asia | Câu 21: hệ thống chạy song song, độc lập với Asia |
| Lập và duyệt yêu cầu nhập bổ sung (`replenishment:*`) | Câu 24: Kế toán tổng hợp không phê duyệt. BPMN TO-BE nhập kho cần được BA chỉnh lại |

## 4. Quy tắc theo phạm vi dữ liệu

Phân quyền theo vai trò chưa đủ cho các trường hợp sau.

| Vai trò | Quy tắc | Nơi thực thi |
|---|---|---|
| Nhà cung cấp | Tài khoản gắn với đúng một đối tượng nhập kho (`partnerId`, tương ứng Mã KH), và mỗi đối tượng chỉ có một tài khoản. Mọi truy vấn chỉ trả dòng nhập thuộc loại cho phép (nhập mua) và có Mã KH trùng. Chỉ hiện đơn giá và thành tiền. Không hiện chi phí và lý do hủy (chờ xác nhận). Truy cập đơn của người khác bị từ chối | Tầng truy vấn của module Supplier Portal, bắt buộc, không dựa vào giao diện |
| Bộ phận kinh doanh | Chỉ xem đơn xuất. Phạm vi (tất cả hay theo hợp đồng) và việc xem đơn giá chờ xác nhận (câu 27). Cấu hình bằng bộ lọc, không viết cứng | Guard và tầng truy vấn |
| Giám đốc | Mọi endpoint ghi, sửa, hủy trả 403, ngoại trừ duyệt lệnh xuất | Guard phân quyền ở backend |
| Nhà cung cấp | Không dùng AI, không lọc thêm, không xuất Excel | Guard phân quyền ở backend |

## 5. Điểm còn chờ xác nhận

| STT | Nội dung | Câu hỏi |
|---|---|---|
| 1 | Giám đốc duyệt lệnh xuất ngay trong hệ thống hay duyệt ngoài rồi import. Nếu duyệt trong hệ thống thì quyền `outbound:approve` đúng như bảng. Nếu duyệt ngoài thì bỏ quyền này khỏi seed | 25 |
| 2 | Lệnh xuất tự tạo (Kế toán kho, Kế toán tổng hợp) có cần duyệt không, ai duyệt | 26 |
| 3 | Phạm vi Bộ phận kinh doanh xem đơn xuất, có thấy giá không. Bộ phận kỹ thuật và thủ kho có tài khoản không | 27 |
| 4 | Điều chỉnh giá: cách phối hợp với công cụ Fast | 14, 29 |

Chương 5 (sơ đồ hoạt động Đăng nhập) cần BA chỉnh lại để khớp: bỏ quyền xuất dữ liệu sang Asia của Kế toán kho, thêm vai trò Bộ phận kinh doanh, và Giám đốc có thêm quyền duyệt lệnh xuất.

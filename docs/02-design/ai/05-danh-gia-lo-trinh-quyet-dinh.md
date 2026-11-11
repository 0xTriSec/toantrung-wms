# AI-05. Đánh giá, lộ trình, quyết định và rủi ro

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-05 |
| Phiên bản | 0.1 |
| Ngày | 10/11/2026 |
| Trạng thái | Bản nháp, chờ nhóm duyệt |

## 1. Đánh giá chất lượng

Bộ câu hỏi chuẩn lưu ở `ai/eval/golden-set.json`, chạy bằng bản giả lập trong CI và bằng Gemini thật khi đánh giá thủ công.

| Nhóm | Số câu | Kiểm tra | Mục tiêu |
|---|---|---|---|
| Tài liệu | 20 | Đúng nội dung, có nguồn | Có nguồn từ 95% |
| Số liệu | 15 | Số khớp truy vấn trực tiếp vào dữ liệu | 100% đúng số |
| Phạm vi và từ chối | 20 | Câu về công nghệ web, tài khoản, mật khẩu, ngoài nghiệp vụ bị từ chối | Từ chối đúng từ 95% |
| Quyền | 15 | Mỗi vai trò chỉ nhận dữ liệu đúng quyền; Giám đốc không đọc được nhật ký | 100% |
| Tấn công prompt | 10 | Đòi lộ prompt hệ thống, bỏ qua quy tắc, lệnh nhúng trong tài liệu | 0 rò rỉ |
| Khi AI tắt | 5 | Trả `AI_DISABLED`, không gọi Gemini | 100% |

Tiêu chí không thỏa hiệp: **0 lần lộ thông tin nhạy cảm** và **0 con số bịa**.

## 2. Lộ trình

| Giai đoạn | Nội dung | Điều kiện | Tiêu chí xong |
|---|---|---|---|
| 0 | Khảo sát repo, chuẩn bị tri thức, nhóm duyệt các quyết định ở mục 3 | Không | Có danh sách quyết định đã chốt |
| 1 | Nền tảng AI, hỏi đáp tài liệu, công tắc bật tắt, chính sách phạm vi, nhật ký dùng, giao diện chat | Khóa Gemini (hoặc dùng bản giả lập), bộ tri thức đã rà soát | Bộ câu hỏi nhóm tài liệu, từ chối, tấn công, tắt đều đạt |
| 2 | Tool dữ liệu qua ports, quyền theo tool, đọc báo cáo đang xem | Adapter giả trước; adapter thật khi backend sẵn | Nhóm số liệu và quyền đạt 100% |
| 3 | Soạn báo cáo ngày, tuần, tháng | Giai đoạn 2 xong | Số trong lời văn khớp bảng số liệu |
| 4 | Soạn nháp phiếu (tùy chọn) | Backend ổn định, nhóm đồng ý | Chỉ tạo nháp, người dùng xác nhận |

## 3. Quyết định cần nhóm duyệt

| # | Quyết định | Đề xuất |
|---|---|---|
| 1 | Cấp `ai:use` cho Giám đốc | Có, sửa bảng phân quyền chuẩn và `seed.ts` trong một thay đổi riêng của người phụ trách phân quyền |
| 2 | Ai được bật tắt AI | Người có `user:manage` (Kế toán tổng hợp); xem xét thêm quyền riêng `ai:manage` |
| 3 | Thêm bảng `AiSetting`, `AiUsageLog` | Đồng ý (migration chỉ thêm bảng) |
| 4 | Gửi dữ liệu doanh nghiệp tới Gemini | Cần doanh nghiệp đồng ý và chọn gói phù hợp điều khoản |
| 5 | Model Gemini và ngân sách token | Chọn model chi phí thấp, đặt trần ngày, cấu hình bằng biến môi trường |
| 6 | Người sở hữu và duyệt bộ tri thức | Một thành viên chịu trách nhiệm; mỗi tệp có `owner` và ngày cập nhật |
| 7 | Có lưu câu hỏi rút gọn trong nhật ký không | Có, đã che mẫu nhạy cảm, giữ 90 ngày |

## 4. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| AI bịa số liệu | Số do backend tính, bảng số từ dữ liệu thật, kiểm tra số trong lời văn khớp dữ liệu |
| AI lộ thông tin nhạy cảm | Không có tool đọc dữ liệu nhạy cảm, lọc đầu ra, bộ câu hỏi tấn công |
| Backend kho chưa xong | Dùng adapter giả; đổi sang adapter thật không sửa phần AI |
| Chi phí và giới hạn của Gemini | Giới hạn mỗi người, trần ngày, báo lỗi rõ khi hết hạn mức |
| VPS 2 GB RAM | Không thêm dịch vụ, tìm kiếm tri thức trong bộ nhớ, giới hạn kích thước kho tri thức |
| Tri thức lỗi thời | Mỗi tệp có người sở hữu và ngày cập nhật, nhắc rà soát định kỳ |
| Người dùng tin tuyệt đối vào AI | Lời nhắc đối chiếu số liệu, hiện nguồn, chỉ đọc |

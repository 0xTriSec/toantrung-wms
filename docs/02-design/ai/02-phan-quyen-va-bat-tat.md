# AI-02. Phân quyền và bật tắt

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-02 |
| Phiên bản | 0.1 |
| Ngày | 10/11/2026 |
| Trạng thái | Bản nháp, chờ nhóm duyệt |

## 1. Ba lớp kiểm soát (đều ở backend)

| Lớp | Cách kiểm tra |
|---|---|
| 1. Cửa vào | Mọi endpoint AI khai báo `@RequirePermissions('ai:use')`. Endpoint cấu hình dùng quyền riêng ở mục 4 |
| 2. Quyền dữ liệu theo tool | Mỗi tool đòi đúng quyền của API tương ứng (`stock:view`, `outbound:view`, `journal:view`, `stocktake:manage`). Kiểm tra trong một nơi duy nhất, không để mô hình tự quyết |
| 3. Công tắc | AI đang tắt thì mọi endpoint trả `AI_DISABLED` |

Nguyên tắc: **quyền của Trợ lý không bao giờ vượt quyền người hỏi.** Ai xem được màn hình nào thì Trợ lý chỉ nói được dữ liệu của màn hình đó.

## 2. Quyền hiện có trong bảng phân quyền chuẩn

| Quyền | Kế toán kho | Kế toán tổng hợp | Giám đốc | Kinh doanh | Nhà cung cấp |
|---|---|---|---|---|---|
| `ai:use` | Có | Có | **Không** | Không | Không |
| `stock:view` | Có | Có | Có | Không | Không |
| `outbound:view` | Có | Có | Có | Có | Không |
| `journal:view` | Có | Có | Không | Không | Không |
| `stocktake:manage` | Có | Có | Không | Không | Không |
| `report:export` | Có | Có | Có | Không | Không |
| `history:view` | Không | Có | Không | Không | Không |
| `user:manage` | Không | Có | Không | Không | Không |

## 3. Ma trận tính năng AI theo vai trò

| Tính năng | Quyền cần | Kế toán kho | Kế toán tổng hợp | Giám đốc | Kinh doanh | Nhà cung cấp |
|---|---|---|---|---|---|---|
| Hỏi đáp tài liệu | `ai:use` | Có | Có | Có (*) | – | – |
| Hỏi tồn kho, thẻ kho | `ai:use`, `stock:view` | Có | Có | Có (*) | – | – |
| Vật tư đã xuất theo công trình | `ai:use`, `outbound:view` | Có | Có | Có (*) | – | – |
| Nhật ký giao dịch | `ai:use`, `journal:view` | Có | Có | – | – | – |
| Chênh lệch kiểm kê | `ai:use`, `stocktake:manage` | Có | Có | – | – | – |
| Tóm tắt và soạn báo cáo kỳ | `ai:use`, `stock:view`, `outbound:view` | Có | Có | Có (*) | – | – |
| Bật tắt và cấu hình AI | `user:manage` (tạm) | – | Có | – | – | – |
| Xem thống kê sử dụng AI | `history:view` | – | Có | – | – | – |

(*) Bảng phân quyền chuẩn hiện **chưa** cho Giám đốc quyền `ai:use`. Để Giám đốc đọc báo cáo bằng AI, nhóm cần thống nhất sửa `authorization-matrix.md` và `MATRIX` trong `backend/prisma/seed.ts` trong một thay đổi riêng. Giám đốc không có `journal:view` và `stocktake:manage` nên Trợ lý không đọc nhật ký hay kiểm kê cho Giám đốc, kể cả khi đã bật.

## 4. Bật tắt chế độ AI

| Tầng | Điều khiển | Ai chỉnh | Tác dụng |
|---|---|---|---|
| 1. Triển khai | Biến `AI_ENABLED` | Người quản trị máy chủ | Tắt cứng; khi `false` không gọi Gemini và không cần khóa API |
| 2. Cài đặt hệ thống | Thiết lập, mục Trợ lý AI, công tắc Bật/Tắt | Người có quyền cấu hình (tạm là `user:manage`) | Bật hoặc tắt cho toàn công ty, có hiệu lực ngay |
| 3. Quyền theo vai trò | `ai:use` trong bảng phân quyền | Nhóm duyệt thay đổi bảng | Ai được dùng |

**Khi AI tắt:** giao diện ẩn nút và khung chat; mọi endpoint AI trả `403 AI_DISABLED`; không gọi Gemini; nghiệp vụ kho không đổi. **Mặc định là tắt.**

| Cài đặt (bảng `AiSetting`) | Ý nghĩa | Mặc định |
|---|---|---|
| `enabled` | Công tắc chung | Tắt |
| `docsOnlyMode` | Chỉ trả lời từ tài liệu, tắt các tool dữ liệu | Tắt |
| `dailyLimitPerUser` | Số câu hỏi tối đa mỗi người mỗi ngày | 50 |
| `dailyTokenBudget` | Trần token mỗi ngày của toàn hệ thống | Theo ngân sách |
| `model` | Tên model Gemini, cấu hình không viết cứng trong mã | Theo biến môi trường |

Mọi thay đổi cài đặt đều ghi nhật ký kiểm toán (ai, khi nào, giá trị trước và sau).

## 5. Việc cần nhóm quyết

1. Có cấp `ai:use` cho Giám đốc không (đề xuất: có).
2. Ai được bật tắt AI: dùng `user:manage` hay thêm quyền riêng `ai:manage` (đề xuất: bắt đầu bằng `user:manage`, đặt trong một hằng số để dễ đổi).

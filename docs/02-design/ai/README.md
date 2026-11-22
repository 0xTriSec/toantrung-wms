# Trợ lý AI cho Toan Trung WMS: bộ tài liệu thiết kế

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-00 |
| Phiên bản | 0.3 |
| Ngày | 13/11/2026 |
| Trạng thái | GĐ1–GĐ4 đã triển khai trên nhánh `feature/ai-assistant` (commit `ee7f358`, đã push Docker backend nhận đủ route) |

Trợ lý AI giúp nhân viên kho và kế toán hỏi đáp tài liệu nghiệp vụ, hỏi nhanh số liệu kho theo đúng quyền của mình và soạn báo cáo định kỳ. Trợ lý dùng Gemini API của Google, **chỉ đọc dữ liệu**, và có thể tắt hoàn toàn trong phần Thiết lập mà không ảnh hưởng nghiệp vụ kho.

## Danh mục tài liệu

| Mã | Tệp | Nội dung | Người đọc chính |
|---|---|---|---|
| AI-01 | `01-tong-quan-va-pham-vi.md` | Trợ lý làm gì, không làm gì, chính sách trả lời (đã khớp code GĐ1–GĐ3) | Cả nhóm, BA |
| AI-02 | `02-phan-quyen-va-bat-tat.md` | Ai được dùng, dữ liệu nào, bật tắt thế nào (khớp `ai-config-permission.ts` + `seed.ts`) | Cả nhóm, người phụ trách phân quyền |
| AI-03 | `03-kien-truc-va-du-lieu.md` | Kiến trúc, cấu trúc thư mục, API, bảng dữ liệu, bảo mật (khớp code hiện tại) | Lập trình viên |
| AI-04 | `04-tri-thuc-noi-bo.md` | Cách tổ chức, viết và cập nhật tài liệu tri thức (15 tệp, BM25 trong RAM) | Người phụ trách tri thức |
| AI-05 | `05-danh-gia-lo-trinh-quyet-dinh.md` | Đánh giá chất lượng, lộ trình, quyết định cần duyệt, rủi ro | Cả nhóm |
| AI-06 | `06-nguong-canh-bao-va-goi-y-ai.md` | Ngưỡng cảnh báo nhập kho A–H của BA, gợi ý thu hồi tái sử dụng, audit-log thật, UI 4 tab `/ai-report` + trang `/reports` số thật (khớp code hiện tại) | Cả nhóm, BA, kế toán kho |

Nguồn tri thức nằm ở `ai/knowledge/` (xem `ai/README.md`).

## Tài liệu liên quan trong repo

| Tệp | Liên quan |
|---|---|
| `docs/02-design/backend/auth-integration-contract.md` | Hợp đồng xác thực và cách khai báo quyền cho route |
| `docs/02-design/authorization-matrix.md` | Bảng phân quyền chuẩn, gồm quyền `ai:use` |
| `docs/02-design/backend/inventory-core-design.md` | Thiết kế sổ cái kho, nguồn số liệu mà AI sẽ đọc |
| `docs/02-design/backend/configuration-guide.md` | Cách cấu hình biến môi trường |

## Thuật ngữ dùng trong bộ tài liệu

| Thuật ngữ | Nghĩa |
|---|---|
| Tri thức | Các tệp `.md` mô tả sản phẩm, quy trình, thuật ngữ mà Trợ lý được phép dùng để trả lời |
| Tool | Chức năng đọc dữ liệu kho mà Trợ lý được gọi (ví dụ tra tồn kho), mỗi tool kiểm tra quyền của người hỏi |
| Port | Giao diện chỉ-đọc giữa module AI và dữ liệu kho; cho phép dùng dữ liệu giả khi backend chưa xong |
| Từ chối | Trợ lý trả lời ngắn rằng câu hỏi nằm ngoài phạm vi hoặc vượt quyền |

# Thư mục `ai/`

Chứa mọi thứ không phải mã chạy của Trợ lý AI: nguồn tri thức, prompt hệ thống và bộ câu hỏi kiểm thử. Mã chạy nằm ở `backend/src/modules/ai-assistant/` và `frontend/src/features/ai-assistant/`. Thiết kế đầy đủ xem `docs/02-design/ai/` (AI-00 đến AI-05, phiên bản 0.2 ngày 11/11/2026).

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `knowledge/company/` | Giới thiệu công ty, năng lực, khách hàng và dự án tiêu biểu |
| `knowledge/products/` | Công nghệ LED, bảng quang báo, màn hình LED, pitch, các dòng sản phẩm và phần mềm |
| `knowledge/processes/` | Nghiệp vụ và quy trình kho |
| `knowledge/glossary.md` | Bảng thuật ngữ |
| `prompts/` | Prompt hệ thống của Trợ lý (`system.vi.md`, tiếng Việt có dấu; `system-prompt.ts` có fallback khi thiếu file) |
| `eval/` | Bộ câu hỏi kiểm thử chất lượng (`golden-set.json` v0.1, 15 câu) |

## Quy tắc cho tài liệu tri thức

1. Một tệp `.md` cho một chủ đề, chia theo tiêu đề; có đủ phần đầu tệp (title, owner, updated, access, source, status).
2. Chỉ đưa tài liệu mô tả: sản phẩm, quy trình, hướng dẫn, thuật ngữ. **Không đưa** số liệu tồn kho, giao dịch, giá, hợp đồng, thông tin cá nhân, mật khẩu hay cấu hình hệ thống.
3. Dữ liệu dạng bảng Excel không dùng trực tiếp: chuyển sang `.md`, người phụ trách rà soát rồi mới đưa vào.
4. Số liệu phải khớp tài liệu nguồn. Chỗ chưa chắc thì ghi rõ "cần xác nhận", không tự điền.
5. Mỗi thay đổi nội dung cập nhật `updated` và được người phụ trách duyệt qua Pull Request.

## Trạng thái hiện tại (ngày 11/11/2026, nhánh `feature/ai-assistant`)

Toàn bộ 14 tệp tri thức đang ở `status: ban-nhap-can-ra-soat` (riêng `processes/tong-quan-quan-ly-kho.md` là `ban-nhap-chua-chot`): nội dung chuyển từ hai tài liệu nguồn (Giới thiệu công nghệ LED và Hồ sơ năng lực Toàn Trung 2026), đã sửa lỗi dấu tiếng Việt khi trích từ PDF. `owner` toàn bộ vẫn là `[điền người phụ trách]` — người phụ trách cần đối chiếu với bản gốc, điền `owner`, rồi đổi `status` sang `da-duyet`, sau đó bấm “Nạp lại tri thức” trong trang Thiết lập AI (`/ai-settings`).

# AI-04. Tri thức nội bộ

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-04 |
| Phiên bản | 0.3 |
| Ngày | 13/11/2026 |
| Trạng thái | Đã triển khai: 15 tệp tri thức, BM25 trong RAM, reindex qua UI |

## 1. Nguyên tắc (khớp `knowledge/retriever.ts` + `knowledge.service.ts`)

Tri thức là các tệp `.md` trong `ai/knowledge/`. Trợ lý chỉ dùng những tệp này để trả lời câu hỏi về sản phẩm, quy trình và thuật ngữ. Chất lượng câu trả lời phụ thuộc trực tiếp vào chất lượng các tệp này.

Cách nạp thực tế: backend đọc toàn bộ `.md` lúc khởi động (`AiKnowledgeService` gọi `reindex()` trong constructor), chia đoạn theo tiêu đề `#{1,4}` (tối đa 500 đoạn, mỗi đoạn tối đa 4000 ký tự, định dạng `tiêu đề\nmục\nnội dung`), chỉ giữ tệp có `access` là `noi-bo`/`cong-khai`/`internal`/`public`. Tìm kiếm bằng BM25 trong RAM, chuẩn hóa dấu tiếng Việt, trả top 3 (`search(question, 3)`). Docker mount `./ai:/app/ai:ro` nên sửa tri thức phải bấm “Nạp lại tri thức” (`POST /ai/knowledge/reindex`) mới có hiệu lực.

## 2. Nên dùng định dạng nào

| Loại tài liệu | Định dạng | Ghi chú |
|---|---|---|
| Quy trình, hướng dẫn, FAQ, mô tả sản phẩm | `.md` | Mỗi tệp một chủ đề, chia theo tiêu đề |
| Bảng thông số (pitch, kích thước module, thông số kỹ thuật) | `.md` có bảng Markdown | Giữ đúng số liệu nguồn |
| PDF (hồ sơ năng lực, tài liệu công nghệ LED) | Chuyển sang `.md` | Không nạp PDF thô; đối chiếu lại số liệu sau khi chuyển |
| Excel (`.xlsx`) | Chỉ làm nguồn nhập | Chuyển sang `.md` hoặc `.csv`, người phụ trách duyệt; Trợ lý không đọc xlsx trực tiếp |
| Danh mục vật tư, tồn kho, giao dịch | **Không đưa vào tri thức** | Thay đổi liên tục, nằm trong cơ sở dữ liệu, Trợ lý lấy qua tool |
| Giá, hợp đồng, thông tin cá nhân | **Không đưa vào** (giai đoạn đầu) | Cần cơ chế quyền theo tài liệu và sự đồng ý của doanh nghiệp |

## 3. Mẫu đầu tệp (front matter)

```text
---
title: Tên tài liệu
owner: Tên người phụ trách
updated: 2026-11-10
access: noi-bo
source: Tài liệu gốc và số trang
status: ban-nhap-can-ra-soat   (hoặc da-duyet)
---
```

## 4. Quy trình thêm và cập nhật

1. Người phụ trách viết hoặc chuyển tài liệu sang `.md`, điền đầu tệp.
2. Đối chiếu số liệu với tài liệu gốc, sửa lỗi dấu tiếng Việt khi trích từ PDF.
3. Tạo Pull Request; người duyệt kiểm tra nội dung, không có thông tin nhạy cảm.
4. Đổi `status` sang `da-duyet`, hợp nhất, rồi bấm nạp lại tri thức trong trang Thiết lập AI.
5. Chạy lại bộ câu hỏi chuẩn nhóm tài liệu để chắc chắn không làm xấu kết quả.

## 5. Danh sách tệp hiện có (đối chiếu đĩa ngày 13/11/2026: 15 tệp, toàn bộ `owner` vẫn là `[điền người phụ trách]` trừ sơ đồ kho đã có owner BA)

| Tệp | Nguồn | Trạng thái thực tế |
|---|---|---|
| `company/gioi-thieu-cong-ty.md` | Hồ sơ năng lực, tr. 1-8 | `ban-nhap-can-ra-soat`; một số mốc lịch sử cần xác nhận năm |
| `company/nang-luc-san-xuat-thi-cong.md` | Hồ sơ năng lực, tr. 9-12 | `ban-nhap-can-ra-soat` |
| `company/khach-hang-du-an-tieu-bieu.md` | Hồ sơ năng lực, tr. 13-36 | `ban-nhap-can-ra-soat` |
| `products/tong-quan-cong-nghe-led.md` | Giới thiệu công nghệ LED, tr. 1-3 | `ban-nhap-can-ra-soat` |
| `products/bang-led-quang-bao.md` | Giới thiệu công nghệ LED, tr. 4-7 | `ban-nhap-can-ra-soat` |
| `products/man-hinh-led.md` | Giới thiệu công nghệ LED, tr. 8-12 | `ban-nhap-can-ra-soat` |
| `products/do-phan-giai-pitch.md` | Giới thiệu công nghệ LED, tr. 10 | `ban-nhap-can-ra-soat` |
| `products/man-hinh-led-cong-nghe-gob-cob.md` | Hồ sơ năng lực, tr. 31-34 | `ban-nhap-can-ra-soat` |
| `products/man-hinh-led-uon-cong.md` | Hồ sơ năng lực, tr. 35-36 | `ban-nhap-can-ra-soat` |
| `products/man-hinh-led-xuyen-thau.md` | Hồ sơ năng lực, tr. 37-38 | `ban-nhap-can-ra-soat` |
| `products/man-hinh-led-nang-luong-mat-troi.md` | Hồ sơ năng lực, tr. 43-44 | `ban-nhap-can-ra-soat` |
| `products/phan-mem-toantrungcloud.md` | Hồ sơ năng lực, tr. 45-46 | `ban-nhap-can-ra-soat` |
| `processes/tong-quan-quan-ly-kho.md` | Tổng hợp yêu cầu nghiệp vụ của Kế toán kho | `ban-nhap-chua-chot`, chưa chốt với doanh nghiệp |
| `processes/so-do-he-thong-kho.md` | Context + DFD mức 0 + State (nhập/xuất/vật tư/công trình), nguồn BA + sơ đồ doanh nghiệp | `da-duyet` dùng cho Mela trích dẫn, cập nhật 13/11/2026 |
| `glossary.md` | Các nguồn trên và giao diện Tổng quan kho | `ban-nhap-can-ra-soat`; thuật ngữ kho cần xác nhận |

## 6. Còn thiếu

| Nội dung | Người cung cấp |
|---|---|
| Quy trình nhập kho, xuất kho, kiểm kê và xử lý chênh lệch bằng văn bản | Kế toán kho hoặc BA |
| Quy trình duyệt lệnh sản xuất | Quản lý hoặc BA |
| Ý nghĩa chính xác của SPCT, file Asia và danh mục mã kho | Kế toán kho |
| Hướng dẫn sử dụng từng màn hình của hệ thống WMS | Nhóm phát triển |

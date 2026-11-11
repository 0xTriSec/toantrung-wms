# AI-04. Tri thức nội bộ

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-04 |
| Phiên bản | 0.1 |
| Ngày | 10/11/2026 |
| Trạng thái | Bản nháp, chờ nhóm duyệt |

## 1. Nguyên tắc

Tri thức là các tệp `.md` trong `ai/knowledge/`. Trợ lý chỉ dùng những tệp này để trả lời câu hỏi về sản phẩm, quy trình và thuật ngữ. Chất lượng câu trả lời phụ thuộc trực tiếp vào chất lượng các tệp này.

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

## 5. Danh sách tệp hiện có

| Tệp | Nguồn | Trạng thái |
|---|---|---|
| `company/gioi-thieu-cong-ty.md` | Hồ sơ năng lực, tr. 1-8 | Bản nháp; một số mốc lịch sử cần xác nhận năm |
| `company/nang-luc-san-xuat-thi-cong.md` | Hồ sơ năng lực, tr. 9-12 | Bản nháp |
| `company/khach-hang-du-an-tieu-bieu.md` | Hồ sơ năng lực, tr. 13-36 | Bản nháp |
| `products/tong-quan-cong-nghe-led.md` | Giới thiệu công nghệ LED, tr. 1-3 | Bản nháp |
| `products/bang-led-quang-bao.md` | Giới thiệu công nghệ LED, tr. 4-7 | Bản nháp |
| `products/man-hinh-led.md` | Giới thiệu công nghệ LED, tr. 8-12 | Bản nháp |
| `products/do-phan-giai-pitch.md` | Giới thiệu công nghệ LED, tr. 10 | Bản nháp |
| `products/man-hinh-led-cong-nghe-gob-cob.md` | Hồ sơ năng lực, tr. 31-34 | Bản nháp |
| `products/man-hinh-led-uon-cong.md` | Hồ sơ năng lực, tr. 35-36 | Bản nháp |
| `products/man-hinh-led-xuyen-thau.md` | Hồ sơ năng lực, tr. 37-38 | Bản nháp |
| `products/man-hinh-led-nang-luong-mat-troi.md` | Hồ sơ năng lực, tr. 43-44 | Bản nháp |
| `products/phan-mem-toantrungcloud.md` | Hồ sơ năng lực, tr. 45-46 | Bản nháp |
| `processes/tong-quan-quan-ly-kho.md` | Tổng hợp yêu cầu nghiệp vụ của Kế toán kho | Bản nháp, chưa chốt với doanh nghiệp |
| `glossary.md` | Các nguồn trên và giao diện Tổng quan kho | Bản nháp; thuật ngữ kho cần xác nhận |

## 6. Còn thiếu

| Nội dung | Người cung cấp |
|---|---|
| Quy trình nhập kho, xuất kho, kiểm kê và xử lý chênh lệch bằng văn bản | Kế toán kho hoặc BA |
| Quy trình duyệt lệnh sản xuất | Quản lý hoặc BA |
| Ý nghĩa chính xác của SPCT, file Asia và danh mục mã kho | Kế toán kho |
| Hướng dẫn sử dụng từng màn hình của hệ thống WMS | Nhóm phát triển |

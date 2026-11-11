---
title: Bảng LED quang báo (bảng LED chữ chạy)
owner: "[điền người phụ trách]"
updated: 2026-11-10
access: noi-bo
source: "Giới thiệu công nghệ LED, trang 4-7"
status: ban-nhap-can-ra-soat
---

# Bảng LED quang báo (bảng LED chữ chạy)

## Bảng LED quang báo là gì

Bảng LED quang báo là tập hợp nhiều điểm LED trên một đơn vị diện tích. Các điểm LED được điều khiển sáng tắt bằng một mạch điều khiển vi xử lý (card điều khiển). Card điều khiển kết nối với máy tính qua các chuẩn giao tiếp COM RS232, RS485, USB, LAN hoặc WiFi, và được lập trình qua phần mềm cài trên máy tính. Người dùng có thể cài đặt và thay đổi nội dung chữ, màu sắc chữ và các hiệu ứng hiển thị.

## Cách thức hoạt động

1. Đơn vị thi công cài phần mềm biên tập nội dung trên máy tính, cài thông số kết nối và hướng dẫn khách hàng sử dụng sau khi lắp đặt xong.
2. Người dùng tự biên tập nội dung trên phần mềm, giống như soạn thảo trên Word. Phần mềm có sẵn font chữ, cỡ chữ, màu sắc, hiệu ứng. Có thể sao chép nội dung có sẵn từ Word, Excel.
3. Người dùng bấm chạy thử để xem nội dung trên phần mềm trước khi gửi sang bảng quang báo.
4. Nội dung gửi sang bảng được lưu trong bộ nhớ của card điều khiển và chỉ thay đổi khi gửi nội dung mới. Nội dung cũ không bị xóa khi mất điện lâu ngày.
5. Phần mềm cho phép chia nhiều vùng hiển thị, mỗi vùng một nội dung khác nhau.

## Phân loại

### Theo vị trí lắp đặt

| Loại | Độ sáng | Đặc điểm |
|---|---|---|
| Trong nhà (Indoor) | 400 – 1.200 cd/m² | Độ sáng vừa phải, vị trí lắp không chịu tác động trực tiếp hoặc gián tiếp của ánh sáng mặt trời |
| Ngoài trời (Outdoor) | 4.000 – 6.000 cd/m² | Hiển thị được dưới ánh nắng; thiết kế hoạt động ổn định trong môi trường nắng mưa trực tiếp |

### Theo màu sắc hiển thị

| Loại | Cách hiển thị |
|---|---|
| Bảng 01 màu | Chỉ hiển thị một màu. Mỗi điểm ảnh là một điểm LED đơn sắc |
| Bảng 03 màu | Hiển thị 3 màu: đỏ, xanh lá, vàng cam. Mỗi điểm ảnh gồm 2 LED đơn sắc đỏ và xanh lá. Hiển thị đỏ thì chỉ LED đỏ sáng; xanh lá thì chỉ LED xanh lá sáng; vàng thì cả hai cùng sáng và trộn thành màu vàng |

## Các thành phần cơ bản

| Thành phần | Mô tả |
|---|---|
| Module LED | Kích thước phổ biến nhất là 320 x 160 mm (dài x cao). Muốn bảng có kích thước hiển thị nào thì ghép các module theo chiều dài và chiều cao phù hợp |
| Card điều khiển | Kết nối giữa phần mềm trên máy tính và các module LED; hỗ trợ kết nối LAN, USB, WiFi, COM. Nội dung soạn thảo được lưu trên card. Mỗi model card có công năng điều khiển và khả năng điều khiển tối đa số điểm LED (pixel), số module khác nhau, nên chọn model phù hợp nhu cầu và chi phí |
| Bộ nguồn điện DC | Chuyển điện AC 220V sang DC 5V cấp cho card điều khiển và module LED. Bảng càng lớn thì số nguồn càng nhiều. Chất lượng nguồn ảnh hưởng nhiều đến hoạt động của bảng; nguồn lọc kém hoặc chống sét kém có thể làm hư card điều khiển và module khi có chạm chập, sốc điện áp hoặc sét lan truyền. Hai thương hiệu nguồn ổn định và phổ biến tại Việt Nam được nêu trong tài liệu: Meanwell và CZCL |
| Khung bảng | Quyết định tính thẩm mỹ sau khi lắp đặt và độ ổn định lâu dài trước tác động của môi trường |

### Ví dụ ghép module

- Ghép dài 6 module: 6 x 320 mm = 1.920 mm.
- Ghép cao 2 module: 2 x 160 mm = 320 mm.
- Kích thước hiển thị LED: 1.920 x 320 mm (dài x cao).

### Khung bảng

| Loại khung | Đặc điểm |
|---|---|
| Khung indoor | Kết cấu đơn giản, không cần chống nước. Thường làm bằng nhôm sơn tĩnh điện hoặc sắt hộp mạ kẽm ốp tấm Alu. Module lắp vào khung thường bằng nam châm |
| Khung outdoor | Kết cấu phức tạp hơn. Phải chống nước mưa và có giải nhiệt để linh kiện điện tử không bị ẩm hay quá nóng khi chịu nắng mưa trực tiếp. Module outdoor lắp vào khung thường có một lớp ron cao su chống nước |

# PR #101: bằng chứng đối chiếu ngưỡng BA

Ngày xác minh: 01/12/2026.

## Hai bộ dữ liệu độc lập

| Bộ dữ liệu | Mục đích | Kết quả |
|---|---|---|
| `Nguong_canh_bao_nhap_kho.xlsx`, sheet `Ngưỡng cảnh báo` | Đối chiếu nhóm/ngưỡng/tình trạng và số thiếu với kết quả công thức Excel đã lưu | 180/180 dòng, 0 cột lệch |
| `qa/data/mapping-priority-stocktake.csv` | Ánh xạ mã bảng kê sang mã danh mục | 0/156 dòng có catalog_code |
| `qa/data/mapping-rest.csv` | Ánh xạ các mã bảng kê còn lại | 0/774 dòng có catalog_code |

**180/180 không phải kết quả mapping và không cho phép bật gộp mã gốc.** Không suy ra mã gốc từ tiền tố R_/N_, hậu tố số hoặc sự tồn tại của mã tương tự. Hai CSV ledger_code/catalog_code cũng không tự động trở thành bảng mã gốc: BA phải xác nhận đúng ý nghĩa ánh xạ trước khi đưa vào cấu hình originalCodes.

## Bảng tổng hợp đối chiếu Excel

| Nhóm | Số dòng | Số cột lệch |
|---|---:|---:|
| A | 6 | 0 |
| B | 18 | 0 |
| C | 24 | 0 |
| D | 27 | 0 |
| E | 26 | 0 |
| F | 47 | 0 |
| G | 7 | 0 |
| H | 25 | 0 |
| Tổng | 180 | 0 |

Chạy tại backend: `npm test -- --runInBand threshold-excel`.

Nguồn được người dùng cung cấp ở `D:\tài liệu\Nguong_canh_bao_nhap_kho.xlsx`; bản test nằm trong `qa/data/` đã gitignore. SHA-256 file nguồn: `475c6eaeb6147a25a788f96ac6762b41b38fb257438a5cf3020915febbc579ea`.

Bảng trên là minh chứng tổng hợp để review. File Excel đầy đủ và báo cáo có mã/số lượng nghiệp vụ không được commit vì CONTRIBUTING.md yêu cầu không chứa dữ liệu thật. Nếu cần kiểm tra từng dòng, reviewer dùng bản BA được chia sẻ nội bộ và đối chiếu SHA-256, không tải dữ liệu doanh nghiệp lên PR. CI không có file riêng này có thể bỏ qua 7 test Excel gốc; không được tính test bỏ qua là đã đạt.

## Điều kiện thu hồi

Chỉ TOT hoặc TAI_SU_DUNG, tồn dương ở kho thu hồi và bằng chứng QC/nguồn theo lô không mơ hồ mới đủ điều kiện đọc. GOOD, CHUA_QC, tình trạng lạ hoặc tình trạng cần sửa/loại bỏ không được coi là đạt QC. Không suy ra khả năng bù thiếu chỉ từ việc mã gốc tồn tại.

## Thứ tự trong ngày

Contract mới đã chốt transactionDate là ngày nghiệp vụ; thứ tự trong ngày phải là thứ tự Inventory Core ghi nhận thành công được lưu ổn định, không suy ra từ duyệt/tạo/audit. Core/schema hiện chưa lưu thứ tự đó nên sequence chưa hoàn tất trong PR này; không tự backfill hoặc tạo giờ cho dữ liệu cũ. Phạm vi việc riêng và E2E nối gợi ý → phiếu xuất → xác nhận lặp nằm trong [minh chứng thu hồi](inventory-query-recovered-outbound-e2e.md).

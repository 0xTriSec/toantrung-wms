# Biên bản chốt BA — Giai đoạn 3 sang Giai đoạn tiếp theo

Ngày: 2026-11-16. Người chốt: BA. Nguyên tắc: chỗ chưa điền = không có dữ liệu,
không chặn import, ghi nhận vào báo cáo loại dòng để bổ sung sau.

## Q1 — Cột Tồn đầu báo cáo kiểm kho là tồn 01/01/2026 hay tồn trước 24/09?

Trả lời: tồn 01/01/2026 (phương án a).

Lý do: công thức `Tồn cuối = Tồn đầu + Nhập − Xuất` trong báo cáo khớp với
luồng nhập toàn kỳ 01/01 → 24/09. Ngày hiệu lực `OPENING_BALANCE` giữ
`2026-01-01` theo A3, toàn bộ đối chiếu giữ nguyên.

## Q2 — Tồn đầu kho THUHOI lấy từ đâu?

Trả lời: giữ số nhập tay hiện có làm tồn 01/01/2026, kho THUHOI giữ riêng,
không dùng đối chiếu (theo B3).

Chỗ trống = 0, không yêu cầu thêm nguồn, không chặn import.

## Q3 — Xử lý kho KHAC và KHOBH

Trả lời: tạo kho, tồn đầu = 0.

- `KHAC`: nhập 23 dòng, xuất 199 dòng — cho import bình thường.
- `KHOBH`: 1 dòng xuất — cho import bình thường.
- Nếu xuất vượt tồn thì giữ lỗi `INSUFFICIENT_STOCK`, đưa dòng vào báo cáo
  thủ công. Không tự tạo tồn âm, không tự sinh tồn đầu.

## Q4 — Ánh xạ warehouseType → stockType

| Kho | warehouseType | stockType |
|---|---|---|
| KCTY | MATERIAL | MATERIAL |
| KHOTP | MATERIAL | MATERIAL |
| KHAC | MATERIAL | MATERIAL |
| KHOBH | MATERIAL | MATERIAL |
| THUHOI | RECOVERED | RECOVERED |

Lý do: KHOTP/KHAC/KHOBH bản chất vẫn là vật tư, chỉ khác nơi chứa.
Thu hồi giữ riêng theo B3.

## Q5 — Tiêu chí CCDC ở sheet ĐỀ XUẤT

Trả lời: chấp nhận 4 nhóm phân loại của BA.

Áp dụng cờ `isCcdc`, không tách kho, tồn đầu CCDC = 0, chờ đợt kiểm kê
CCDC riêng (showroom, tổ điện, văn phòng) theo E2.

## Q6 — Vật tư xuất dùng nội bộ có tái sử dụng

Trả lời: giai đoạn này ghi như xuất thường (trừ tồn), giữ thông tin tái sử
dụng ở diễn giải.

Chưa có dữ liệu trạng thái riêng = chưa tách trạng thái. Giai đoạn sau mới
thêm trạng thái thu hồi.

## Q7 — Hậu tố (1) trong tên file báo cáo kiểm kho

Trả lời: chấp nhận. Đó là bản sao hệ điều hành tạo khi tải trùng tên.
Nội dung đã khớp CHECKSUMS, nguồn chuẩn là file trong
`database/import-data/2026-09-24/`.

## Q8 — Cutoff chạy thật

Trả lời: chạy thật `2026-10-31` (toàn bộ 01/01 → 31/10 theo E1).

`2026-09-24` chỉ dùng cho chế độ kiểm chứng đối chiếu kiểm kho.

## Q9 — Kỳ vọng bảng ánh xạ

Trả lời: chốt đợt 1 với số map được hiện tại (37 đề xuất + mã khớp trực tiếp).

729 mã `can_ba_dien` chưa điền = không có dữ liệu → trạng thái `UNMATCHED`,
bỏ qua có báo cáo, không chặn import. Bổ sung sau theo từng đợt kiểm kê,
không yêu cầu map đủ 100% mới được chạy.

## Q10 — Bổ sung mã kho vào sourceId

Trả lời: đồng ý (A).

`{IN|OUT}:{ngày}:{số}:{kho}` là bắt buộc vì đã đo 127 phiếu xuất nhiều kho
trong cùng một phiếu. Đây là tách posting kỹ thuật, không đổi nghiệp vụ.
Không có mã kho thì 127 phiếu lỗi `409 INVENTORY_SOURCE_ALREADY_POSTED`.

## Kết quả apply thử đợt 1 (DB toantrung_wms_import_test, cutoff 2026-10-31)

- Lần 1: 225 phiếu thử, 193 ghi mới, 0 replay, 32 lỗi, 200 dòng ghi.
- Seed P1.4 lần 1: 285 NCC mới, 494 công trình mới.
- Lần 2: 1 ghi mới, 192 replay, 32 lỗi, 4 dòng ghi — idempotent đạt
  (lần 2 gần như không ghi thêm, seed dùng lại 285 NCC + 494 công trình).
- 32 lỗi đều `INSUFFICIENT_STOCK` — đúng quy tắc không xuất âm, do tồn đầu
  thiếu vì 729 mã chưa map (UNMATCHED 6130, CONTRACT 331, HELD 3).
- Rollback all: xóa đúng 200 movement, tính lại 18 dòng tồn, tổng tồn về
  0.000, không còn tồn âm. NCC và công trình giữ lại làm dữ liệu chủ.
- Verify đối chiếu kiểm kho: hệ thống thiếu 170/170 dòng — đúng kỳ vọng
  vì mapping đợt 1 quá ít, không phải lỗi code.

## Việc tiếp theo (Dev)

1. Đã xong dry-run + apply thử + rollback kiểm chứng đợt 1.
2. BA bổ sung mapping theo đợt, Dev chạy lại apply trên DB `_test`.
3. Chạy lại E2E đủ ghi + đối chiếu 3 chiều khi có mapping đợt 2.

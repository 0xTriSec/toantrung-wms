# Apply thử đợt 2 — cutoff 2026-10-31 + CCDC baseline (2026-11-16)

DB: `toantrung_wms_import_test`. Mapping: `mapping-priority-stocktake.csv` (0 hàng đã điền).

## Lần 1
- 225 phiếu thử: 193 ghi mới, 0 replay, 32 lỗi, 200 dòng ghi.
- Seed: dùng lại 285 NCC + 494 công trình (0 mới).
- Lỗi: 32 `INSUFFICIENT_STOCK` — đúng quy tắc không xuất âm, do 729 mã chưa map.
- Verify: hệ thống thiếu 170/170 dòng — đúng kỳ vọng mapping đợt 1 quá ít.
- Tồn âm: 8 lần (tổng -10.000), ví dụ KCTY/A200, KCTY/A35, KCTY/KP2C.

## Lần 2 (idempotent)
- 1 ghi mới, 192 replay, 32 lỗi, 4 dòng ghi — đạt (lần 2 gần như không ghi thêm).

## Rollback all
- Xóa đúng 200 movement, tính lại 18 dòng tồn, tổng tồn về 0.000, không còn tồn âm.
- NCC và công trình giữ lại làm dữ liệu chủ.

## CCDC baseline (Q5)
- 49 mã / 6 nhóm; 0 trong danh mục, 18 trong kiểm kho, 44 có trong bảng kê.
- Tồn đầu CCDC = 0, chờ đợt kiểm kê CCDC riêng (showroom, tổ điện, văn phòng).

## Việc tiếp theo
- BA bổ sung mapping đợt 2 → chạy lại apply trên DB `_test`.
- Chạy lại E2E đủ ghi + đối chiếu 3 chiều khi có mapping mới.

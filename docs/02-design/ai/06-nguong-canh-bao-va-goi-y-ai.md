# AI-06. Ngưỡng cảnh báo nhập kho và gợi ý AI (BA chốt từ file Excel)

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-06 |
| Phiên bản | 0.3 |
| Ngày | 22/11/2026 |
| Nguồn | File BA `Nguong_canh_bao_nhap_kho.xlsx` (đặt trong `qa/data/`, gitignored, không commit) + yêu cầu BA |
| Trạng thái | Đã triển khai GĐ4 commit `ee7f358`; tối ưu `/ai-report` 2026-11-22 (4 tab, lọc KPI client, `.ai-report-filter` 38px); backend Docker đã map đủ route, migration `20261113000000_ai_threshold_audit` đã apply |

## 1. Mục tiêu

- Kế toán không phải dò Excel thủ công: hệ thống tự tính ngưỡng theo đúng công thức BA.
- Mela AI beta chỉ diễn giải số đã tính, không tự bịa ngưỡng.
- Tách rõ 2 gợi ý: nhập kho (thiếu hàng) và xuất kho (thu hồi tái sử dụng).

## 2. Quy tắc phân nhóm A–H (giữ nguyên từ BA)

| Nhóm | Điều kiện Xuất TB/tháng | Tháng dự phòng | Ý nghĩa |
|---|---|---|---|
| A - Rất nhanh | >= 500 | 1 | Xoay nhanh, dự phòng ngắn |
| B - Nhanh | >= 50 | 1 | Xoay nhanh |
| C - Trung bình | >= 5 | 1.5 | Xoay trung bình |
| D - Chậm | >= 0.5 | 2 | Xoay chậm |
| E - Rất chậm | > 0 | 3 | Xoay rất chậm, giữ tồn lâu |
| F - Không xuất | = 0 trong kỳ | - | Không tính ngưỡng, chỉ theo dõi |
| G - Thiếu số liệu | thiếu SL xuất / kỳ | - | Không tính, báo thiếu DL |
| H - Thu hồi | kho THUHOI / vật tư thu hồi | - | Không tính ngưỡng nhập, chuyển sang gợi ý tái sử dụng |

Số tháng quan sát mặc định: `8.77` (số liệu 2026 đến 24/09 trong file BA - Excel **cố định** số tháng này cho ảnh chụp đó). Hệ thống thật tính theo kỳ từ `from` đến `to` theo `DAYS_PER_MONTH = 30.4375` (hằng số duy nhất), tối thiểu 1 tháng (giữ nguyên hành vi này cho đến khi BA xác nhận).

## 3. Công thức chuẩn (bắt buộc code đúng)

```text
XuatTB = Tổng xuất trong kỳ / Số tháng quan sát
NguongTinhToan = MAX(NguongSan, CEIL(XuatTB * ThangDuPhong))
  - NguongSan mặc định = 1 (đơn vị tính của vật tư)
NguongApDung = Ngưỡng nhập tay (nếu có) ?? NguongTinhToan
TonThucTe = Thực kiểm 24/09 (nếu có) ?? Tồn cuối sổ
Thieu = MAX(0, NguongApDung - TonThucTe)
```

Tình trạng cảnh báo:

```text
IF TonThucTe <= 0 → HẾT HÀNG
ELSE IF Nhóm = F → F-Không xuất
ELSE IF Nhóm = G → G-Thiếu DL
ELSE IF Nhóm = H → H-Thu hồi
ELSE IF TonThucTe < NguongApDung → Dưới ngưỡng
ELSE IF TonThucTe < NguongApDung * 1.5 → Sắp chạm ngưỡng
ELSE → An toàn
```

## 4. Phạm vi dữ liệu

- Đầu vào tool `get_low_stock_alerts`: `from, to, warehouseCode?, materialCode?`.
- Đọc từ `inventories` + `inventory_transactions` (tái dùng logic `getPeriodSummary`), cộng `materials.minStockThreshold` làm sàn nếu có.
- Bảng `material_thresholds` mới (B1) lưu đè thủ công: `materialCode PK, groupCode A-H, safetyMonths, manualThreshold, updatedBy, updatedAt`.
- Không sửa bảng kho hiện có. Chỉ thêm bảng mới.

## 5. Gợi ý xuất kho (thu hồi tái sử dụng)

- Nguồn: kho có `warehouseType = THUHOI` hoặc `materialReturnDetails.materialCondition IN (TOT, TAI_SU_DUNG)`.
- Điều kiện đủ: `closingStock > 0 AND QC đạt`.
- AI không tự tạo phiếu. Frontend có nút `Chọn / Bỏ qua`, mang sang phiếu xuất nháp. Tool `list_reusable_recovered` chỉ đọc.

## 6. Nhật ký hoạt động (audit-log)

- `AuditLog.tsx` đã nối bảng `audit_logs` thật:
  `id, actorId, action (ai:use / inbound:create / outbound:approve / STOCKTAKE_* ...), entity, entityId, detail Json, createdAt`.
- Sự kiện kiểm kê đã ghi: `STOCKTAKE_CREATE` (tạo đợt), `STOCKTAKE_COUNT` (nhập số kiểm), `STOCKTAKE_SUBMIT` (gửi duyệt), `STOCKTAKE_APPROVE` (duyệt), `STOCKTAKE_CANCEL` (xóa mềm đợt). Ô lọc "Hành động" có đủ 5 sự kiện + ô "Đối tượng" có "Đợt kiểm kê".
- Tool `search_audit` cho Mela tra cứu: ai đã tạo lệnh nào, đã xem kho nào, ai tạo/gửi/duyệt/xóa đợt kiểm kê nào. Bắt buộc ghi `asOf + kỳ + nguồn tool` để dễ đối chiếu (ý BA: báo DL cụ thể).

## 7. Sơ đồ cần bổ sung (B5)

- `State diagram`: Bảng kê phiếu nhập, Danh sách phiếu xuất, Danh mục công trình, Danh mục vật tư.
- `Context + DFD`: luồng Nhập → Tồn → Xuất → Thu hồi → Kiểm kê.
- File đặt tại `ai/knowledge/processes/` dạng `.md` để retriever BM25 đọc được, Mela trích dẫn được trạng thái.

## 8. Thứ tự triển khai đã duyệt

B0 tài liệu → B1 schema thresholds → B2 tool tồn thấp → B3 tool thu hồi + audit → B4 UI 4 tab → B5 sơ đồ → B6 test/build/commit.

# Kế hoạch kiểm thử QA — toantrung-wms (R1–R17)

Ngày: 2026-11-17 | Nhánh: feature/data-import-wave2-apply-verify | DB QA: toantrung_wms_qa_test
Nguyên tắc: LOCAL ONLY — không add/commit/push. Chỉ dùng lệnh git đọc.

## 1. Phạm vi
- Kiểm tra R1–R17 theo lời BA và nguồn sự thật ưu tiên:
  1. docs/01-business (enterprise-requirements, confirmed-business-rules, open-questions, ba-final-answers)
  2. docs/02-design/authorization-matrix.md + auth contract
  3. Sơ đồ BA: ai/knowledge/processes/so-do-he-thong-kho.md (Context, DFD0, State)
  4. database/import-data/2026-09-24 + qa/data/Nguong_canh_bao_nhap_kho.xlsx
  5. docs/02-design/ai (AI-01..AI-07)
- Mã nguồn KHÔNG phải nguồn sự thật.

## 2. Môi trường
- DB QA `toantrung_wms_qa_test` đã tồn tại trong container `toantrung-wms-db-1`.
- Backend Docker mặc định `http://localhost:3000/api/v1`, backend QA chạy riêng `http://localhost:3001/api/v1` từ `qa/start-backend-qa.ps1` (AI_PROVIDER=mock). Khi chạy bộ test QA phải trỏ `--base` về 3001, không nhầm với 3000.
- Frontend `http://localhost:5173`.
- AI_PROVIDER=mock, không gọi Gemini thật, không dùng khóa thật. Môi trường QA đặt `AI_DAILY_LIMIT_PER_USER=1000`, `AI_DAILY_TOKEN_BUDGET=5000000` trong `qa/start-backend-qa.ps1` để G9 chạy xanh 3 lượt liên tiếp không dọn tay (không sửa cấu hình sản phẩm).
- Cuối mỗi lượt chạy bộ test tự dọn `QA-CLEANUP`: chỉ xóa/ngừng sử dụng bản ghi có mã bắt đầu `QA-` (hoa/thường) trên DB QA qua API catalogue, không đụng dữ liệu BA. Phiếu nhập/xuất/kiểm kê là sổ cái bất biến nên giữ nguyên, chỉ đếm để báo cáo.
- QA-RECON-02 in rõ `đã so N dòng, khớp M, không có trong DB K, lệch L`. PASS chỉ khi `L=0 VÀ K=0`. Nếu `L=0` và `K>0` thì ghi `QA-RECON-02-PARTIAL` kèm danh sách K là coverage gap có chủ đích (wave2 mới import 19 mã), không phải bug. FAIL khi `L>0`.
- Không đụng DB dev, không docker compose down -v.

## 3. Tiêu chí vào/ra
- Vào: baseline đã lưu tại %TEMP%/wms-qa-fix/baseline (status rỗng, head 785863a), đọc xong nguồn BA.
- Ra: mỗi R có test tự động hoặc lý do [CẦN NGƯỜI THỬ]; số liệu khớp oracle hoặc giải thích; 0 P0 mở mới kết luận ĐẠT.

## 4. Chiến lược test
- Oracle độc lập: qa/oracle-independent.py (tồn), qa/recalc-excel-with-formulas.py + threshold-excel.spec.ts (ngưỡng 180 dòng).
- Phân quyền: parse trực tiếp authorization-matrix.md + seed.ts MATRIX, kiểm tra API 403 thật.
- Quy tắc 2: mỗi oracle chạy 1 lần với kỳ vọng sai cố ý để chứng minh test ĐỎ.
- SKIP phải có nguyên nhân + hướng khắc phục, không tính PASS.

## 5. Thứ tự chạy (G2)
1. BE unit: inventory-query, threshold, scope-policy, outbound, stocktake, auth.
2. FE vitest: điều hướng, quyền nút, banner mẫu, trạng thái rỗng.
3. API suite: qa/api-tests/qa-suite.mjs --base http://localhost:3000/api/v1 (G1–G9).
4. Đối chiếu 180 dòng ngưỡng + bảng đếm A–H và 8 trạng thái.

## 6. Phân loại lỗi (G3)
- P0: sai số liệu, mất dữ liệu, lộ quyền, ghi trùng sổ.
- P1: nối giả (mock thay API thật), lệch hợp đồng DTO, thiếu chức năng BA, fail-closed sai chỗ.
- P2: giao diện, nhãn, hiệu năng, SINCE year.
- Loại: THIẾU / LỖI / LỆCH HỢP ĐỒNG / LỖI TEST / DỮ LIỆU / CHỜ BA.

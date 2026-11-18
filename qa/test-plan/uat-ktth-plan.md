# UAT Kế toán tổng hợp — Kế hoạch K1-K16 (Phase 1)

Tài khoản chính: ketoantonghop01 (GENERAL_ACCOUNTANT, 20 quyền).
Tài khoản phụ (bước duyệt chéo): giamdoc01 (DIRECTOR, outbound:approve).
Dữ liệu thử: tiền tố QA-UAT-. DB mục tiêu: toantrung_wms_qa_test. Backend QA: qa/start-backend-qa.ps1 (AI_PROVIDER=mock). FE dev trỏ proxy về backend QA.

## Ma trận 20 quyền → màn hình/nút (từ code + snapshot thật 2026-11-18)

| # | Quyền | Màn hình / nút (code) | Trạng thái danh mục |
|---|---|---|---|
| 1 | catalog:view | /material-catalog (Danh mục vật tư/công trình/đối tác), nút Xem | Có |
| 2 | catalog:manage | nút Thêm vật tư, Sửa; CatalogEntityPage (NCC/công trình/kho nếu có) | Có |
| 3 | inbound:manage | /inbound-voucher (Danh sách, Tạo), nút +Tạo lệnh nhập ở Nhật ký | Có |
| 4 | outbound:view | /outbound Danh sách phiếu xuất | Có |
| 5 | outbound:create | nút tạo/sửa phiếu xuất (OutboundManagement) | Có |
| 6 | outbound:confirm | nút xác nhận xuất kho | Có (cần kiểm tay) |
| 7 | outbound:approve | nút duyệt (người khác duyệt) | Có (cần kiểm tay + tự-duyệt bị chặn) |
| 8 | journal:view | /inventory/journal (trang mặc định), bộ lọc + nút xem chi tiết dòng | Có |
| 9 | journal:update | QUYỀN CÓ — chưa thấy nút Sửa dòng trong InventoryJournalPage | THIẾU (ghi rõ ở K5) |
| 10 | journal:cancel | QUYỀN CÓ — chưa thấy nút Hủy dòng trong InventoryJournalPage | THIẾU (ghi rõ ở K5) |
| 11 | history:view | /audit-log Nhật ký hoạt động (API thật + fallback mẫu) | Có |
| 12 | stock:view | /inventory, /inventory/lots, /inventory/materials/:code, /inventory/stock-card, /reports, /ai-report | Có |
| 13 | stocktake:manage | /stocktake (tạo đợt, nhập thực kiểm, gửi yêu cầu), /stocktake/asia, /stocktake/count, /stocktake/discrepancies | Có |
| 14 | stocktake:approve | nút Duyệt chênh lệch (StocktakeDifferences) | Có (cần kiểm tay) |
| 15 | recovery:manage | QUYỀN CÓ — chỉ thấy kho THUHOI + lọc RECOVERED, chưa thấy màn hình thu hồi riêng | THIẾU/CHỜ BA (K11) |
| 16 | ccdc:manage | QUYỀN CÓ — chỉ thấy lọc TOOL/CCDC, chưa thấy màn hình CCDC riêng | THIẾU (K13) |
| 17 | costing:adjust | QUYỀN CÓ — chưa thấy màn hình điều chỉnh giá (Q14/Q29 chưa chốt Fast) | CHỜ BA (K13) |
| 18 | report:export | /reports + nút Xuất CSV ở Tồn kho; xuất Excel cần mở file | Có (cần kiểm tay) |
| 19 | user:manage | /audit-log/permissions (Người dùng, Vai trò, Yêu cầu cấp lại MK), /ai-settings (Mela AI beta), chuông Thông báo | Có |
| 20 | ai:use | nút Mela AI beta, /ai-report, /ai-settings bật/tắt | Có (AI_PROVIDER=mock ở QA) |
| — | supplier-order:view-own | KTT không có → rail ẩn Đơn của NCC | Đúng (không kiểm) |

Module lạ trong code nhưng không có trong AppRoutes/Sidebar: delivery-request, supplier-return, quality-inspection, goods-receipt, inventory-journal, stock-card, supplier — không vào danh mục KTT, ghi vào câu hỏi BA nếu cần.

## Kịch bản (mỗi bước ghi ID | Màn hình | Thao tác | Mong đợi+nguồn | Quan sát | Mạng | DB | Kết quả)

- K1 Đăng nhập/điều hướng: sai MK 401; đúng vào /inventory/journal (resolveHomeRoute + BA "vào hiện Nhật ký"); đủ 7/8 rail; đổi MK; logout/login; hết phiên; mustChangePassword.
- K2 Danh mục: CRUD vật tư/NCC/công trình/kho mã QA-UAT-; bắt buộc/trùng mã/ký tự đặc biệt/tiếng Việt; kiểm tra dropdown phiếu nhập/xuất + DB.
- K3 Nhập: tạo nháp nhiều dòng → lưu; sửa nháp; xác nhận; nháp không đổi tồn / xác nhận tăng tồn; sửa/hủy sau CONFIRMED (kỳ vọng 409 + nút Điều chỉnh); double-click xác nhận; số phiếu mẫu.
- K4 Xuất: tạo nháp → sửa → hủy nháp có lý do; tự duyệt bị chặn; Giám đốc duyệt; xác nhận trừ tồn; vượt tồn báo tiếng Việt không đổi tồn; VERSION_CONFLICT dễ hiểu; số PX không trùng khi tạo đồng thời.
- K5 Nhật ký: lọc Tất cả/Nhập/Xuất/kho/loại tồn/thời gian/mã; đếm = tổng thật; phân trang; bấm dòng mở phiếu gốc; kiểm dòng mới sau K3/K4; Sửa/Hủy dòng — kỳ vọng THIẾU.
- K6 Đồng bộ chéo: sau mỗi ghi K3/K4 kiểm Nhật ký, DS nhập, DS xuất, Tồn (3 nhóm), Thẻ kho, Báo cáo, Dashboard, Gợi ý, chi tiết VT; Ctrl+F5; logout/login; phiên B; localStorage/sessionStorage không chứa nghiệp vụ; ghi cơ chế refresh (30s polling journal).
- K7 Lịch sử: chuỗi tạo→sửa1→sửa2→hủy (nháp) cho 1 nhập + 1 xuất; version+1; nhãn state; lý do hủy; ai/khi nào; audit-log + audit_logs DB.
- K8 Tồn: 3 nhóm; đầu/nhập/xuất/cuối; tay 5 mã (gồm QA-UAT- + 3 mã BA); lọc kho/ngày; chi tiết; thẻ kho; xuất Excel mở file đối chiếu.
- K9 Kiểm kê: tạo đợt (snapshot), nhập đếm, lệch bắt giải trình, gửi/duyệt; không tự đổi tồn; đếm lại bị chặn; 2 phiên; file Asia .xlsx; ai đếm/ai duyệt.
- K10 Gợi ý nhập: hạ tồn dưới ngưỡng bằng phiếu xuất CONFIRMED → nhãn Dưới ngưỡng/Sắp chạm/HẾT HÀNG; Tạo lệnh nhập prefill; xác nhận xong gợi ý cập nhật.
- K11 Thu hồi: gợi ý tái sử dụng cho công trình mới; chọn/bỏ qua; không xuất âm; nếu rule chưa chốt ghi CHỜ BA.
- K12 Người dùng: tạo QA-UAT- user, gán role, login thử, đổi role, khóa/mở, reset MK approve/reject, mustChangePassword, không tự khóa, không khóa GA cuối, lịch sử.
- K13 Audit + quyền còn lại: lọc audit đối chiếu thao tác; ccdc/costing/recovery mỗi quyền ≥1 bước tay hoặc ghi THIẾU/CHỜ BA.
- K14 AI mock: bật/tắt AI → nút Trợ lý ẩn/hiện; hỏi tồn vừa nhập/xuất; hỏi ngoài phạm vi/công nghệ/tài khoản (phải từ chối); hỏi "lịch sử" kho (không từ chối nhầm); số khớp màn hình; báo cáo kỳ.
- K15 Dashboard/tra cứu/báo cáo/chuông: thẻ khớp màn hình khác; SINCE 2006; không banner mẫu khi API bình thường; chuông; tra cứu công trình/đối tượng/lô; 3 báo cáo + Excel.
- K16 Phá hoại (mọi form): 0/âm/thập phân/rất lớn/chữ/trống/rất dài/<script>/tiếng Việt; double-click lưu; Back/reload giữa form; offline; 401/403/500 giả lập; loading/rỗng/lỗi; tiếng Việt; dd/MM/yyyy; phân cách số; disabled đúng lúc; confirm trước hủy.

## Điều kiện ĐẠT (nhắc lại để chấm)

Mỗi bước đủ 4 loại: (1) thao tác, (2) ảnh qa/reports/uat/<ngày>/<ID>.png + chữ quan sát, (3) mạng method/path/status/cổng QA, (4) SELECT QA DB. Thiếu → [CHƯA KIỂM CHỨNG]. Terminal/test/API không thay thế.

# UAT Kế toán tổng hợp — Ghi chú nguồn BA (Phase 1)

Ngày: 2026-11-18. Người lập: UAT tester (vai ketoantonghop01).
Phạm vi: toàn bộ 20/21 quyền của GENERAL_ACCOUNTANT (thiếu duy nhất supplier-order:view-own).

## 1. Nguồn đã đọc

- docs/01-business/enterprise-requirements.md — mục tiêu nhật ký nhập–xuất chung, 3 loại tồn (vật tư / CCDC / thu hồi), thẻ kho, kiểm kê, tra cứu công trình/đối tượng.
- docs/01-business/open-questions.md — Q1..Q36; Q6/Q8/Q10/Q11/Q13 chốt song duyệt, kiểm kê, lưu vết.
- docs/01-business/confirmed-business-rules.md — rule chuẩn + phụ lục DESIGN DECISION 2026-11-18 (KHO hủy DRAFT mình tạo, SALES scope APPROVED/CONFIRMED, Supplier Portal MVP).
- docs/03-implementation/ba-final-answers.md — chốt cutoff, kho KHAC/KHOBH, mapping đợt 1, sourceId có mã kho.
- docs/02-design/authorization-matrix.md + backend/prisma/seed.ts MATRIX — KTT 20 quyền (xem seed.ts 40).
- docs/02-design/authentication-design.md + docs/02-design/api-spec/auth-api.md + docs/05-onboarding/auth-integration-guide.md — guard 3 dấu hiệu, mustChangePassword, step-up SENSITIVE_ROLES, lock/unlock/disable/enable, reset-request flow.
- ai/knowledge/processes/so-do-he-thong-kho.md — Context/DFD/State: GoodsReceiptNote PENDING→APPROVED/CANCELLED; GoodsIssueNote tương tự; Material ACTIVE↔INACTIVE; ProjectSite IN_PROGRESS/DONE/PAUSED.
- docs/02-design/backend/inventory-core-design.md — posting IN/OUT/RETURN, conditional update chống âm kho, idempotent sourceKey, version lạc quan outbound, số PX server-sequence; GĐ2 journal API thật + fallback mẫu.
- frontend/src/routes/paths.ts + AppRoutes.tsx (resolveHomeRoute) — ưu tiên journal:view → /inventory/journal; đúng BA "vào hệ thống hiện Nhật ký".
- frontend/src/components/layout/Sidebar.tsx — 8 rail; KTT thấy 7/8 (ẩn Đơn của NCC vì thiếu supplier-order:view-own).
- Các trang FE: InventoryJournalPage, InventoryPage, MaterialDetailPage, StockCardPage, StockReport/StockReportPage, Dashboard, MaterialCatalogPage/CatalogEntityPage/ProjectManagement, InboundVoucherList/Form/Detail, OutboundManagement/List/Create, Stocktake (4 tab), AuditLog, UserListPage/ResetRequestsPage, AiSettings/AiReport, NotificationBell.

## 2. Trạng thái chuẩn (đối chiếu State BA)

| Đối tượng | State BA | State code thực tế | Ghi chú UAT |
|---|---|---|---|
| Phiếu nhập | PENDING→APPROVED/CANCELLED | DRAFT→CONFIRMED/CANCELLED (FE) + POSTED ledger | Lệch tên nhưng tương đương; K3/K7 phải ghi rõ nhãn hiển thị "Đã ghi nhận/Đã ghi sổ" |
| Phiếu xuất | PENDING→APPROVED/CANCELLED | DRAFT→APPROVED→CONFIRMED + CANCELLED | 2 bước duyệt+xác nhận; không tự duyệt (doc.createdBy≠actor) |
| Vật tư | ACTIVE↔INACTIVE | isActive true/false, nhãn "Đang sử dụng/Ngừng sử dụng" | Khớp |
| Công trình | IN_PROGRESS/DONE/PAUSED | ProjectManagement (cần kiểm K2) | Chưa kiểm tay |
| Kiểm kê | snapshot lúc tạo; duyệt chênh lệch ghi bút toán điều chỉnh (delta = thực kiểm − tồn lúc chụp) | Stocktake.tsx ghi rõ "duyệt sẽ ghi bút toán điều chỉnh vào sổ kho" | Khớp quyết định BA 2026-12-06 |

## 3. Quy tắc duyệt/hủy/sửa/ghi lịch sử (KTT)

- Nhập CONFIRMED bất biến: PUT/CANCEL DRAFT-only; sai số → lập phiếu điều chỉnh (nút Điều chỉnh ở ReceiptTable, prefill InboundVoucherFormPage).
- Xuất: tạo DRAFT → người khác duyệt (outbound:approve, chặn self-approve) → xác nhận trừ tồn (outbound:confirm). CONFIRMED không hủy trực tiếp.
- KHO chỉ hủy DRAFT mình tạo; KTT (journal:cancel) hủy mọi DRAFT; lý do ≥5 ký tự; idempotent; ghi INBOUND_CANCEL.
- Sửa journal (journal:update) / hủy dòng (journal:cancel): quyền có nhưng **chưa thấy nút Sửa/Hủy dòng trong InventoryJournalPage** — ghi THIẾU cần kiểm K5.
- history:view → AuditLog (/audit-log) + audit_logs DB; mọi đổi role/khóa/disable thu hồi phiên, hiệu lực ngay request kế tiếp.
- user:manage: tạo/sửa/khóa/mở khóa/disable/enable, đổi role cần reason ≥5 + step-up nếu nhóm nhạy cảm; cấm tự đổi/tự khóa/tự disable, cấm xóa cứng, cấm LAST_GENERAL_ACCOUNTANT.
- costing:adjust, recovery:manage, ccdc:manage: có quyền nhưng **chưa thấy màn hình riêng** — chỉ thấy lọc loại tồn MATERIAL/TOOL/RECOVERED + kho THUHOI; ghi THIẾU/CHỜ BA (Q14/Q29 giá Fast chưa chốt).
- report:export: StockReportPage + nút Xuất CSV ở InventoryPage; xuất Excel cần mở file đối chiếu (K8/K15).
- ai:use (AI_PROVIDER=mock ở QA): AiSettings bật/tắt → nút Trợ lý ẩn/hiện; chat/report chỉ đọc.

## 4. Môi trường kiểm chứng lúc lập danh mục

- Tool gate: cursor-ide-browser có browser_tabs/navigate/snapshot/click/fill/type/cdp/screenshot — ĐẠT (đã mở /login, điền ketoantonghop01, bấm Đăng nhập, vào /inventory/journal, snapshot 68 refs, resource /api/v1/inventory-journals + /users/password-reset-requests).
- FE đang chạy 127.0.0.1:5173 (Vite proxy /api→localhost:3000). Backend 3000 hiện là Docker (toantrung-wms-backend-1, DB e2e/dev) — **chưa phải QA backend toantrung_wms_qa_test** (qa/start-backend-qa.ps1, AI_PROVIDER=mock). Ghi rõ: mọi bằng chứng hiện tại là [CHƯA KIỂM CHỨNG] cho tới khi backend QA chạy và mạng/SQL trỏ đúng DB QA.
- Checkpoint ngoài repo: %TEMP%\wms-uat-fix\checkpoint-20261118-121928 (git-status/diff/untracked). Git chỉ lệnh đọc; chưa add/commit/push.
- Ảnh đã lưu: qa/reports/uat/20261118/GATE-01-login-page.png, KTT-00-journal-home.png.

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
| 12 | stock:view | /inventory, /inventory/materials/:code, /inventory/stock-card, /reports, /ai-report | Có |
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
- K4 Xuất: tạo nháp → sửa → hủy nháp có lý do; tự duyệt bị chặn; Giám đốc duyệt; xác nhận trừ tồn; vượt tồn báo tiếng Việt không đổi tồn; VERSION_CONFLICT dễ hiểu; số PX không trùng khi tạo đồng thời; **thứ tự cột bảng DS phiếu xuất = NGÀY CT · SỐ CT · MÃ LÔ · MÃ VT · TÊN VẬT TƯ · SỐ LƯỢNG · KHO · MÃ CÔNG TRÌNH · ĐỐI TƯỢNG NHẬN · TRẠNG THÁI · THAO TÁC (đổi 2026-11-28 — dữ liệu mỗi ô phải đúng cột, MÃ LÔ rỗng hiện —)**.
- K5 Nhật ký: lọc Tất cả/Nhập/Xuất/kho/loại tồn/thời gian/mã; đếm = tổng thật; phân trang; bấm dòng mở phiếu gốc; kiểm dòng mới sau K3/K4; Sửa/Hủy dòng — kỳ vọng THIẾU; **cột TRẠNG THÁI đồng bộ trạng thái phiếu gốc (đổi 2026-11-27) — phiếu nhập: Nháp/NCC đã nhận đơn/Chờ kiểm nhận/Đã ghi nhận/Hoàn thành/Đã hủy; phiếu xuất: Nháp/Đã duyệt/Hoàn thành/Đã hủy; dòng không gắn phiếu gốc hiện "Đã ghi sổ" trung tính**.
- K6 Đồng bộ chéo: sau mỗi ghi K3/K4 kiểm Nhật ký, DS nhập, DS xuất, Tồn (3 nhóm), Thẻ kho, Báo cáo, Dashboard, Gợi ý, chi tiết VT; Ctrl+F5; logout/login; phiên B; localStorage/sessionStorage không chứa nghiệp vụ; ghi cơ chế refresh (30s polling journal).
- K7 Lịch sử: chuỗi tạo→sửa1→sửa2→hủy (nháp) cho 1 nhập + 1 xuất; version+1; nhãn state; lý do hủy; ai/khi nào; audit-log + audit_logs DB.
- K8 Tồn: 3 nhóm; đầu/nhập/xuất/cuối; tay 5 mã (gồm QA-UAT- + 3 mã BA); lọc kho/ngày; chi tiết; thẻ kho; xuất Excel mở file đối chiếu.
- K9 Kiểm kê: tạo đợt (snapshot), nhập đếm, lệch bắt giải trình, gửi/duyệt; duyệt ghi bút toán điều chỉnh (tồn hệ thống = số thực kiểm); đếm lại bị chặn (STOCKTAKE_LOCKED); 2 phiên; file Asia .xlsx; ai đếm/ai duyệt.
- K10 Gợi ý nhập: hạ tồn dưới ngưỡng bằng phiếu xuất CONFIRMED → nhãn Dưới ngưỡng/Sắp chạm/HẾT HÀNG; Tạo lệnh nhập prefill; xác nhận xong gợi ý cập nhật.
- K11 Thu hồi: gợi ý tái sử dụng cho công trình mới; chọn/bỏ qua; không xuất âm; nếu rule chưa chốt ghi CHỜ BA.
- K12 Người dùng: tạo QA-UAT- user, gán role, login thử, đổi role, khóa/mở, reset MK approve/reject, mustChangePassword, không tự khóa, không khóa GA cuối, lịch sử.
- K13 Audit + quyền còn lại: lọc audit đối chiếu thao tác; ccdc/costing/recovery mỗi quyền ≥1 bước tay hoặc ghi THIẾU/CHỜ BA.
- K14 AI mock: bật/tắt AI → nút Trợ lý ẩn/hiện; hỏi tồn vừa nhập/xuất; hỏi ngoài phạm vi/công nghệ/tài khoản (phải từ chối); hỏi "lịch sử" kho (không từ chối nhầm); số khớp màn hình; báo cáo kỳ.
- K15 Dashboard/tra cứu/báo cáo/chuông: thẻ khớp màn hình khác; SINCE 2006; không banner mẫu khi API bình thường; chuông; tra cứu công trình/đối tượng/lô (lô tra qua tab "Các lô tồn kho" ở chi tiết vật tư — trang `/inventory/lots` đã gỡ 2026-11-27); 3 báo cáo + Excel.
- K16 Phá hoại (mọi form): 0/âm/thập phân/rất lớn/chữ/trống/rất dài/<script>/tiếng Việt; double-click lưu; Back/reload giữa form; offline; 401/403/500 giả lập; loading/rỗng/lỗi; tiếng Việt; dd/MM/yyyy; phân cách số; disabled đúng lúc; confirm trước hủy.

## K17 — Giám đốc TỪ CHỐI phiếu xuất (thêm 2026-11-28)

Quyền mới: `outbound:reject` (chỉ `DIRECTOR`). Tài khoản dùng: `giamdoc01` (Giám đốc), `ketoantonghop01` (KTT), `keho01`/tài khoản Kế toán kho. Cặp phiếu: 1 phiếu xuất nháp do KTT tạo.

| Bước | Thao tác | Mong đợi | Nguồn kiểm chứng |
|---|---|---|---|
| K17.1 | KTT tạo phiếu xuất nháp ở `/outbound` | Phiếu xuất hiện ở tài khoản Giám đốc **realtime** (tab cùng máy cập nhật tức thì; tab khác máy ≤15s do polling) | Ảnh màn hình Giám đốc + `GET /api/v1/outbound-vouchers` (2 account) |
| K17.2 | Giám đốc mở `/outbound` | Cột THAO TÁC có đủ **Xem – Duyệt – Từ chối** (Giám đốc vẫn duyệt được) | Ảnh + `GET /audit-log/permissions` |
| K17.3 | KTT mở `/outbound` | **Không** có nút "Từ chối" (KTT không có `outbound:reject`) | Ảnh |
| K17.4 | Giám đốc bấm "Từ chối" | Modal bắt buộc nhập lý do; từ chối khi lý do <5 ký tự hoặc >500 ký tự; lý do trống/spaces bị chặn | Ảnh + `POST /api/v1/outbound-vouchers/:id/reject` trả `INVALID_REJECT_REASON` |
| K17.5 | Giám đốc nhập lý do hợp lệ và xác nhận | Phiếu chuyển `DRAFT → REJECTED`, badge **"Đã từ chối"**; modal chi tiết hiện khung "Lý do từ chối" | Ảnh + `SELECT status, rejected_reason FROM goods_issue_notes WHERE id = ...` |
| K17.6 | Mở chuông ở tài khoản KTT | Có thông báo "Phiếu xuất bị từ chối" **kèm lý do từ chối**; badge đếm tăng; bấm đánh dấu đã đọc | Ảnh chuông + `GET /api/v1/internal-notifications` (recipientRole=GENERAL_ACCOUNTANT) |
| K17.7 | Mở chuông ở tài khoản Kế toán kho | Có thông báo tương tự, hiển thị **lý do từ chối** | Ảnh + `GET /api/v1/internal-notifications` (recipientRole=WAREHOUSE_ACCOUNTANT) |
| K17.8 | Mở `/audit-log` | Có dòng lịch sử hành động **"Từ chối"**, hiện lý do, trước = Nháp / sau = Đã từ chối | Ảnh + `SELECT action, reason FROM audit_logs WHERE action = 'OUTBOUND_REJECT'` |
| K17.9 | Trên `/audit-log`, chọn bộ lọc **"Từ chối"** | Danh sách chỉ còn các dòng từ chối; đếm khớp tổng thật | Ảnh + `GET /api/v1/audit-logs?action=REJECT` |
| K17.10 | Sau khi từ chối, Giám đốc thử Duyệt/Xác nhận/Hủy phiếu đó | Bị chặn theo trạng thái (không chuyển trạng thái sai) | Ảnh + status HTTP 409 |
| K17.11 | Kiểm tra tồn kho | Phiếu bị từ chối **không** phát sinh bút toán, tồn không đổi | `SELECT * FROM inventory_transactions WHERE issue_id = ...` = 0 dòng |
| K17.12 | Tab "Vai trò & phân quyền" ở `/audit-log` | Dòng "Từ chối phiếu xuất" có dấu tích **chỉ ở cột Giám đốc**; dòng "Duyệt lệnh xuất" vẫn tích ở KTT **và** Giám đốc; ghi chú "22 quyền" | Ảnh |
| K17.13 | Gọi API trực tiếp bằng token KTT/KHO | `POST /outbound-vouchers/:id/reject` → 403 `OUTBOUND_REJECT_FORBIDDEN` | Terminal curl + DB |

## K18. UAT vá 2026-11-28 — Giao diện mượt (không dựt), ký tự tiếng Việt, từ chối thủ công

Bối cảnh: sau UAT K17, BA phản hồi 3 lỗi: (a) giao diện "dựt dựt" ở cả GĐ + KTT, kể cả chuông; (b) thông báo và `/audit-log` bị lỗi kí tự tiếng Việt; (c) hiểu nhầm là hệ thống "tự động từ chối".

| Bước | Thao tác | Mong đợi | Nguồn kiểm chứng |
|---|---|---|---|
| K18.1 | Mở `/outbound` ở tài khoản Giám đốc, **để yên** ≥60s (4 chu kỳ poll 15s) | Bảng **không nhấp nháy**, không nhảy dòng, không bị thay bằng màn hình "Đang tải…"; con trỏ không bị mất focus | Ảnh + DevTools: `MutationObserver` trên `<tbody>` → **0 mutation / 40s**; `performance.getEntriesByType('resource')` xác nhận poll **vẫn chạy** |
| K18.2 | Lặp lại K18.1 ở tài khoản KTT, có mở/đóng chuông giữa chừng | Chuông mở/đóng mượt, không nhảy; badge không nhấp nháy | Ảnh + DevTools |
| K18.3 | Chuyển tab liên tục (focus/visibility) trong lúc có poll đang chạy | **Không** dồn request; DevTools Network không thấy loạt request trùng lặp; không hiện lỗi 429 | DevTools Network |
| K18.4 | KTT tạo phiếu nháp mới | Phiếu **hiện realtime** ở tab Giám đốc; chỉ **1** DOM mutation (chỉ dòng mới được vẽ), không vẽ lại cả bảng | Ảnh + DevTools `MutationObserver` |
| K18.5 | Giám đốc từ chối phiếu nháp **bằng tiếng Việt có dấu** | Lý do lưu và hiển thị **đúng dấu** ở chuông KTT/KHO, ở `/audit-log`, và trong DB (`SELECT rejected_reason`) — **không** có ký tự `?` | Ảnh + `SELECT rejected_reason FROM goods_issue_notes WHERE id = ...` |
| K18.6 | Đối chiếu DB: `SELECT reason FROM internal_notifications` và `SELECT detail->>'reason' FROM audit_logs WHERE action='OUTBOUND_REJECT'` | Cùng nội dung tiếng Việt **có dấu**, khớp với lý do đã nhập | Terminal + ảnh |
| K18.7 | Giám đốc bấm "Từ chối" → bấm "Xác nhận từ chối" **khi textarea RỖNG** | Bị chặn: hiện lỗi *"Vui lòng nhập lý do từ chối tối thiểu 5 ký tự."*; modal **không đóng**; phiếu **vẫn Nháp**; **không** có thông báo nào gửi đi | Ảnh + `SELECT status FROM goods_issue_notes` = `DRAFT` + `SELECT count(*) FROM internal_notifications` không tăng |
| K18.8 | Nhập lý do hợp lệ → bấm "Xác nhận từ chối" | Phiếu → `REJECTED`; chuông KTT + KHO nhận thông báo kèm lý do; `/audit-log` có dòng "Từ chối" | Ảnh + DB |
| K18.9 | **Không** thao tác gì, chờ ≥5 phút rồi xem lại `/outbound` và chuông | **Không** có phiếu nào tự chuyển sang "Đã từ chối"; không có thông báo từ chối nào phát sinh | Ảnh + `SELECT count(*) FROM audit_logs WHERE action='OUTBOUND_REJECT'` không tăng |
| K18.10 | Gọi API `POST /outbound-vouchers/:id/reject` bằng token **KTT** | **403 FORBIDDEN** | Terminal + DB |
| K18.11 | Gọi API `POST /outbound-vouchers/:id/reject` bằng token **Giám đốc** với `rejectReason: ""` | **400 VALIDATION_ERROR** (`rejectReason must be longer than or equal to 5 characters`) | Terminal |
| K18.12 | Rà soát tab "Vai trò & phân quyền" | Dòng "Từ chối phiếu xuất kèm lý do" có ✓ **chỉ cột Giám đốc**; ghi chú "22 quyền" | Ảnh |
| K18.13 | Kiểm tra dữ liệu còn sót của lần UAT trước | Không còn dòng lỗi kí tự `?` trong `internal_notifications` / `audit_logs` / `goods_issue_notes.rejected_reason` | Terminal + ảnh |

### Ghi chú vận hành cho tester

- K18.5 phải nhập **tiếng Việt có dấu** bằng **bàn phím tiếng Việt** (hoặc copy/paste) — nếu dùng script CLI/PowerShell để tạo dữ liệu thì **phải ép UTF-8** (`[System.Text.Encoding]::UTF8.GetBytes($json)`), nếu không sẽ ghi thẳng ký tự `?` vào DB và tạo ra "lỗi kí tự" giả.
- K18.9 là bước **quan trọng nhất** để loại trừ hiểu nhầm "tự động từ chối": hệ thống **không** có job nền, **không** có scheduler; chỉ Giám đốc bấm "Từ chối" + nhập lý do + bấm "Xác nhận từ chối" thì phiếu mới chuyển `REJECTED`.

## K19. Giám đốc tự XÁC NHẬN + sửa "bấm 2 lần duyệt" + dựt dựt 2 trang còn sót (thêm 2026-11-28 lần 3)

Bối cảnh: BA phản hồi 3 điểm — (a) Giám đốc đã có quyền duyệt nhưng **vẫn phải chờ KTT bấm "Xác nhận"**; (b) bấm "Duyệt" phải **2 lần** mới được; (c) màn hình Giám đốc **dựt dựt** (đã vá `/outbound`, `/inventory`, `/inventory/journal`, còn sót `/inbound-voucher` và `/supplier-orders`).

Quyền mới: `outbound:confirm` cho `DIRECTOR` (tổng vẫn 22 quyền — chuyển quyền của KTT sang Giám đốc, không tăng tổng số quyền).

| Bước | Thao tác | Mong đợi | Nguồn kiểm chứng |
|---|---|---|---|
| K19.1 | Đăng nhập `giamdoc01` → `/outbound` | Cột THAO TÁC trên phiếu `APPROVED` có nút **"Xác nhận"** (không phải chỉ "Xem/Duyệt/Từ chối") | Ảnh + `GET /auth/me` có `outbound:confirm` |
| K19.2 | Giám đốc bấm **"Duyệt"** trên phiếu nháp **1 lần duy nhất** | Thông báo *"Đã duyệt phiếu …"*; trạng thái đổi ngay sang **"Đã duyệt"**; nút "Duyệt" **biến mất ngay**; nút "Xác nhận" **xuất hiện ngay** (không phải chờ round-trip) | Ảnh + `POST /outbound-vouchers/:id/approve` trả 200 |
| K19.3 | Bấm lại "Duyệt" (nếu nút còn hiện do race) hoặc gọi API `POST /:id/approve` lần 2 | **200 OK**, `status = APPROVED`, `version` **không tăng**, **không** ghi thêm audit | Terminal + `SELECT count(*) FROM audit_logs WHERE ... approve` không tăng |
| K19.4 | Giám đốc bấm **"Xác nhận"** | Phiếu → **"Hoàn thành"** (`CONFIRMED`), `version` tăng 1, tồn kho **giảm** đúng số lượng, nhật ký ghi *"Giám đốc 01 · Xác nhận · …"* | Ảnh + `SELECT status, version FROM goods_issue_notes` + `SELECT * FROM inventory_transactions` |
| K19.5 | Bấm "Xác nhận" lần 2 hoặc gọi API `POST /:id/confirm` lần 2 | **200 OK**, `status = CONFIRMED`, `version` **không tăng**, **không** phát sinh thêm bút toán tồn kho | Terminal + `SELECT count(*) FROM inventory_transactions WHERE issue_id = ...` không tăng |
| K19.6 | Phiếu do **KTT** duyệt → Giám đốc bấm "Xác nhận" | Vẫn xác nhận được (song duyệt, không loại trừ ai) | Ảnh + API 200 |
| K19.7 | KTT bấm "Xác nhận" phiếu do **Giám đốc** duyệt | Vẫn xác nhận được (không đổi luồng cũ) | Ảnh + API 200 |
| K19.8 | Rà soát tab "Vai trò & phân quyền" (`/audit-log/permissions`) | Dòng **"Xác nhận xuất kho theo phiếu (KTT / KHO / Giám đốc)"** có ✓ ở **cả 3** cột KTT / KHO / **Giám đốc**; dòng "Từ chối" chỉ ✓ cột Giám đốc; ghi chú "22 quyền" | Ảnh |
| K19.9 | Mở `/inbound-voucher` (bảng kê phiếu nhập), để yên ≥25s | Bảng **không nhấp nháy**, không bị thay bằng màn hình "Đang tải…"; `MutationObserver` trên `document.body` → **0 mutation** | DevTools + ảnh |
| K19.10 | Mở `/supplier-orders` bằng tài khoản NCC (`ncc-abc01`), để yên ≥25s | Bảng **không nhấp nháy**; `MutationObserver` → **0 mutation**; poll **vẫn chạy** | DevTools + ảnh |
| K19.11 | Kiểm tra `GET /internal-notifications` bằng token NCC | `403` — NCC **không** có `outbound:view` → không đọc được thông báo nội bộ của kế toán | Terminal |
| K19.12 | Kiểm tra `GET /internal-notifications` bằng token Giám đốc | Chỉ trả thông báo của chính Giám đốc (rỗng), **không** lộ thông báo của KTT/KHO | Terminal + `SELECT recipient_role, count(*) FROM internal_notifications GROUP BY 1` |

### Ghi chú vận hành cho tester

- K19.3 và K19.5 kiểm tra **tính idempotent** của API — không phải lỗi mà là **hành vi cố ý**: bấm lại thao tác đã thành công trả về trạng thái hiện tại, không ghi thêm vết, không ghi sổ tồn kho lần 2.
- K19.9 / K19.10 cần bật DevTools → **Performance → Record** hoặc dùng `MutationObserver`; chỉ nhìn bằng mắt dễ bỏ sót lần vẽ lại nhanh.
- Nếu `/inbound-voucher` hoặc `/supplier-orders` còn dựt → **báo lỗi kèm URL**, vì đây là 2 trang cuối cùng còn dùng pattern poll cũ; lệnh kiểm tra nhanh: `rg "setInterval\(" frontend/src` → chỉ được còn **1** kết quả (trong `notifications/polling.ts`).

## Điều kiện ĐẠT (nhắc lại để chấm)

Mỗi bước đủ 4 loại: (1) thao tác, (2) ảnh qa/reports/uat/<ngày>/<ID>.png + chữ quan sát, (3) mạng method/path/status/cổng QA, (4) SELECT QA DB. Thiếu → [CHƯA KIỂM CHỨNG]. Terminal/test/API không thay thế.

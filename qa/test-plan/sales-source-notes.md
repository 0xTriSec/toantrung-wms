# GĐ0 — Nguồn sự thật phạm vi Kinh doanh (SALES) — đã kiểm chứng bằng đọc mã

Ngày: 2026-11-20. Nhánh: `feature/data-import-wave2-apply-verify` (không đổi nhánh, không commit/push).
Checkpoint: `%TEMP%\wms-sales\checkpoint-20261120-140238` (working tree sạch lúc bắt đầu GĐ0 — `git status --short` và `git diff` trống).
Ledger: ghi tiếp vào `qa/reports/file-ledger.md` (không tạo file ledger mới).

## 1. Phạm vi BA ĐÃ CHỐT (có căn cứ)

| Nội dung | Căn cứ |
|---|---|
| Vai trò SALES = "Bộ phận kinh doanh", 1 quyền duy nhất `outbound:view` ("Xem đơn và phiếu xuất") | `docs/02-design/authorization-matrix.md` §2–§3; `backend/prisma/seed.ts:10,42` (`SALES: ['outbound:view']`); tài khoản `kinhdoanh01` (`seed.ts:105`, `partnerId: null`) |
| Luồng xuất kho: KD ký hợp đồng → KTT/GĐ duyệt lệnh xuất theo hợp đồng → kho xác nhận xuất | `confirmed-business-rules.md` §3 (Q6/Q8); `open-questions.md` Q8 đã xác nhận |
| Song duyệt full quyền (vận hành 2026-11-18): KTT và GĐ duyệt mọi phiếu nháp kể cả tự tạo; vết duyệt đầy đủ để truy vết | `authorization-matrix.md` §4 + §5.1; `confirmed-business-rules.md` §8 phụ lục |
| Trạng thái phiếu xuất BE: `DRAFT → APPROVED → CONFIRMED`; `CANCELLED` cho phiếu chưa ghi sổ; nhãn TV: Nháp / Đã duyệt / Hoàn thành / Đã hủy | `OutboundList.tsx:7-91` (STATUS map); `outbound-voucher.service.ts:cancel/confirm/approve` |
| Trường phiếu xuất theo BA (Q9 đã chốt): ngày CT, số CT, nơi nhận, mã kho, mã lô, mã vật tư, số lượng, đơn giá, thành tiền, mã SPCT, diễn giải | `open-questions.md` Q9; `confirmed-business-rules.md` §7 |
| SALES xem đơn xuất (Q18 đã chốt "được xem", Q27 chưa chốt phạm vi) — DESIGN DECISION tạm 2026-11-18: `salesReadScope() = {status in [APPROVED, CONFIRMED]}`, ẩn DRAFT nội bộ + CANCELLED; response không trả giá/digest nên không lộ giá vốn | `authorization-matrix.md` §4 (SALES design decision); `confirmed-business-rules.md` §8; `outbound-approval.policy.ts:72-76`; `outbound-voucher.service.ts:300-310` (fail-closed khi scope hỏng) |
| Điều hướng sau login: SALES chỉ có `outbound:view` → `resolveHomeRoute` về `/outbound` (đúng) | `AppRoutes.tsx:74-88`; `LoginPage.tsx:30-40` (cùng thứ tự) |
| Tuyến `/outbound` bọc `RequirePermission code="outbound:view"` | `AppRoutes.tsx:139` |
| Bảng `OutboundList` đã gate nút theo quyền: `+ Tạo phiếu xuất` cần `outbound:create`; Sửa cần `create+DRAFT`; Duyệt cần `approve+DRAFT`; Xác nhận cần `confirm+APPROVED`; Hủy cần `create+DRAFT/APPROVED` | `OutboundList.tsx:319-710` — SALES (chỉ view) chỉ thấy nút `Xem`, đúng |

## 2. Phạm vi CHƯA CHỐT (không được tự bịa — ghi CÂU HỎI CHO BA)

- Q27: SALES xem TẤT CẢ phiếu đã duyệt hay chỉ phiếu thuộc hợp đồng/công trình mình phụ trách? Có được thấy đơn giá/thành tiền không? Kỹ thuật/thủ kho có tài khoản không? → **Chưa hỏi** (`open-questions.md:87`). Backend hiện cho xem TOÀN BỘ phiếu APPROVED/CONFIRMED (không lọc công trình/khách hàng) vì model hiện không có liên kết Account(SALES)→hợp đồng (`outbound-approval.policy.ts:66-72` giải thích rõ không suy diễn userId/partnerId). Giữ nguyên hành vi, ghi P1 + CHỜ BA, không tự thu hẹp.
- Q16: đối tượng nhận = Mã KH — đã rõ một phần (tên/mã NCC); cách chuẩn hóa mã công trình còn "cần làm rõ".
- Q4/Q32: mã SPCT dựa trên hợp đồng — nguồn dữ liệu hợp đồng chưa rõ; hệ thống hiện chưa có bảng hợp đồng.
- Đối tượng nhận / số hợp đồng / giá / kho nội bộ / người lập / ghi chú nội bộ có được cho SALES thấy không? Ma trận không phân biệt field-level; response BE hiện trả `warehouseId/projectId/recipientId/createdById/approvedById/cancelReason/version/lines(materialCode/batchId/quantity)` và KHÔNG trả giá — coi như đã ẩn giá; các field còn lại có phải "nội bộ" không cần BA chốt (mặc định GĐ2: hiển thị đúng dữ liệu phiếu, không suy đoán ẩn thêm ngoài câu hỏi).
- Xuất Excel: SALES không có `report:export` → không làm.

## 3. Khảo sát mã trang xuất kho (vết lỗi đã xác minh bằng đọc mã — chờ thao tác thật GĐ1)

1. `OutboundManagement.tsx:187-249` — `loadCatalogs()` gọi `Promise.allSettled([fetchWarehouses(), fetchMaterials({isActive:true}), fetchOutboundRecipients(), fetchProjectSites()])` **không kiểm tra quyền trước khi gọi**. Với SALES: `GET /warehouses/all` là `@AuthenticatedOnly()` nên THÀNH CÔNG (không 403); 3 endpoint còn lại yêu cầu `catalog:view` (`materials`, `suppliers`, `project-sites` controllers + `GET /outbound-vouchers/recipients` yêu cầu `catalog:view`) nên 403 → `catalogError` = "Một số danh mục chưa tải được: vật tư (Không đủ quyền); đối tượng nhận (Không đủ quyền); công trình (Không đủ quyền)" — KHỚP ảnh chụp (không có "kho"). Đây là gốc lỗi (1).
2. `OutboundManagement.tsx:138-177` — `mapVoucher()` tra cứu tên qua `materialMap/recipientMap/projectMap`; khi catalog 403 thì rỗng → `materialName = materialCode` (cột TÊN VT hiện lại mã — lỗi 2), `receiver = "—"`, `projectCode = undefined → "—"` (lỗi 3). Kho vẫn hiện vì warehouses tải được.
3. `OutboundList.tsx:526-591` — cột SỐ CT hiện `voucher.code || "—"`; `code = issueNumber ?? ""`. `issueNumber` nullable trong DTO/BE (`outbound-voucher.dto.ts:118`, `service.response:530`). Server luôn sinh số qua `next_goods_issue_number()` khi tạo mới, nhưng phiếu cũ/import có thể `issueNumber = null` → hiện "—" dù APPROVED (lỗi 4). Cần SQL SELECT kiểm chứng ở GĐ1, không sửa dữ liệu BA.
4. `OutboundList.tsx:736-776` — chân trang "Luồng nghiệp vụ: ... mới được Sửa/Hủy" render với MỌI vai trò (lỗi 5). SALES không có nút Sửa/Hủy nhưng vẫn đọc lời nhắc thừa → cần gate theo `outbound:create`.
5. `Sidebar.tsx:60-200` — `isSupplierOnly` chỉ phủ NCC; SALES vẫn thấy `warehouse-card` "KHO ĐANG LÀM VIỆC / KCTY" (lỗi 6a). `Header.tsx:29-100` — cùng điều kiện hẹp nên SALES vẫn thấy ô tìm kiếm toàn cục + chuông nội bộ (lỗi 6b). Ô tìm kiếm toàn cục hiện chỉ là input trang trí (không gọi API) nhưng gây hiểu nhầm phạm vi.
6. `Sidebar.tsx:14-28` + `guards.tsx:40-47` — rail "Tổng quan" và `DASHBOARD_PERMISSIONS` đều chứa `outbound:view` → SALES chỉ có view vẫn thấy icon rail thứ hai + vào được `/dashboard`. Dashboard với SALES sẽ gọi journal/stock/inbound/stocktake đều 403 → hiện lỗi từng thẻ (không còn mock nhờ vá GĐ2), nhưng vẫn là trải nghiệm sai: vai trò chỉ-xuất không nên thấy Tổng quan. Ghi chú: comment cũ "giữ nguyên SALES có outbound:view để không đổi hành vi vai trò khác" — KHO/KTT/GĐ đều có quyền khác nên bỏ `outbound:view` khỏi 2 chỗ này không đổi hành vi họ (cần kiểm chứng GĐ4).
7. Tuyến Dashboard đã được vá GĐ2: `/dashboard` bọc `RequireAnyPermissions(DASHBOARD_PERMISSIONS)`; `dashboardservice.ts` 403/401 ném lỗi "Bạn chưa có quyền", không mock; mock chỉ khi 503/mất mạng + cờ `VITE_DASHBOARD_SAMPLE_FALLBACK=true` (mặc định TẮT). Dùng lại, không viết trùng.
8. `resolveHomeRoute` + `LoginPage` đã có nhánh NCC; SALES về `/outbound` đúng, không cần sửa luồng login.

## 4. Đính chính quan sát ban đầu về Giám đốc

- Yêu cầu ghi "Giám đốc cũng có outbound:view mà không có catalog:view". **Đọc mã cho thấy SAI**: `seed.ts:41` và `authorization-matrix.md:41` — DIRECTOR hiện CÓ `catalog:view` (mở rộng đọc 2026-11-18: catalog/journal/history/stock/stocktake/report/ai). Vì vậy Giám đốc KHÔNG gặp cảnh báo 403 danh mục như SALES. GĐ1 chỉ quan sát xác nhận, không sửa gì cho Giám đốc ngoài việc dùng chung hàm gate theo quyền.

## 5. Bề mặt API trước sửa (BẤT BIẾN — so sánh lại sau mỗi gói; tiền tố `/api/v1`)

- `warehouses` (`@AuthenticatedOnly`, không cần catalog:view): `GET /`, `GET /all` → SALES 200.
- `outbound-vouchers`: `POST /` (`outbound:create`), `GET /` (`outbound:view`, SALES chỉ thấy APPROVED/CONFIRMED), `POST /recipients` (`catalog:manage`), `GET /recipients` (`catalog:view` → SALES 403), `POST /:id/approve` (`outbound:approve`), `GET /:id` (`outbound:view` + scope SALES), `PUT /:id` (`outbound:create`), `POST /:id/cancel` (`outbound:create`), `POST /:id/confirm` (`outbound:confirm`) — mọi ghi của SALES phải 403.
- `materials` (`catalog:view`/`catalog:manage`): `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id` → SALES 403.
- `project-sites` (`catalog:view`/`catalog:manage`): `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id` → SALES 403.
- `suppliers` (`catalog:view`/`catalog:manage`): tương tự → SALES 403.
- Response `GET /outbound-vouchers` (SALES): `{items[{id, issueNumber|null, recipientId|null, issueDate|null, createdAt, warehouseId, projectId|null, status, createdById, approvedById|null, approvedAt|null, cancelReason|null, version, lines[{id, materialCode, batchId|null, quantity:string}]}], total, page, pageSize}` — KHÔNG giá/tên vật tư/tên người nhận/mã công trình (thiếu tên là nguyên nhân lỗi 2–3; mọi bổ sung phải additive Bậc 2 + test ĐỎ trước).
- Các controller khác giữ nguyên như `supplier-source-notes.md` §8 (auth, inbound, journal, users, stocktakes, stock-cards, stock-reports, ai, supplier-orders, supplier-portal).

## 6. CÂU HỎI CHO BA (chưa chốt — code mặc định an toàn)

1. Q27: phạm vi đọc của SALES là toàn bộ phiếu đã duyệt hay chỉ hợp đồng/công trình được gán? Khi chốt, quan hệ hợp đồng cụ thể là gì (có bảng hợp đồng + gán SALES không)?
2. SALES có được thấy đơn giá/thành tiền, kho nội bộ, người lập, ghi chú nội bộ, đối tượng nhận, số hợp đồng không? Field nào phải ẩn cả ở API lẫn cột giao diện?
3. Dòng SỐ CT "—" nhưng Đã duyệt là phiếu import cũ thiếu số (giữ nguyên hiển thị) hay lỗi sinh số cần sửa nguồn?
4. SALES có cần xuất Excel / tạo yêu cầu giao hàng / theo dõi tiến độ theo công trình / xem giá không? (Hiện không có quyền → không làm; nếu cần thì đề xuất đổi ma trận = Bậc 3, dừng.)
5. Header/shell cho SALES: ẩn hộp kho + tìm kiếm toàn cục + chuông + rail Tổng quan có đúng ý BA không, hay tìm kiếm cần giới hạn trong phiếu xuất?
6. Giám đốc: xác nhận đã có `catalog:view` (mở rộng 2026-11-18) nên không còn lỗi 403 danh mục — BA có đồng ý giữ nguyên không?

## 7. Điều kiện vào GĐ1

- Có công cụ trình duyệt (`cursor-ide-browser`, namespaceStatus=ready) → đủ điều kiện thao tác thật, không DỪNG.
- Môi trường GĐ1: DB `toantrung_wms_qa_test`, backend QA `qa/start-backend-qa.ps1` (AI_PROVIDER=mock), frontend dev proxy về backend QA (không dùng Docker lệch DB); dữ liệu `QA-UAT-*`; mật khẩu từ biến môi trường, không in.

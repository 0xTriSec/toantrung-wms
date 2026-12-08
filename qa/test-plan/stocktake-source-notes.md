# GĐ0 — Nguồn sự thật phân hệ KIỂM KÊ (stocktake) — đã kiểm chứng bằng đọc mã + SELECT QA

Ngày: 2026-11-21. Nhánh: `feature/data-import-wave2-apply-verify` (không đổi nhánh, không commit/push).
Checkpoint: `%TEMP%\wms-stocktake\checkpoint-20261121` (cây làm việc sạch lúc bắt đầu G0 — `git status --short` và `git diff` trống).
Ledger: ghi tiếp vào `qa/reports/file-ledger.md` (không tạo file ledger mới).

## 1. Quy trình và trạng thái chuẩn (BA + code)

| Nội dung | Căn cứ |
|---|---|
| Kiểm kê định kỳ (trao đổi hiện tại: hằng tuần); ghi số thực tế, đối chiếu tồn hệ thống, thể hiện chênh lệch | `enterprise-requirements.md` §3-dòng 20, §5-bảng dòng 44-45, §7 |
| Ai làm gì: Kế toán kho HOẶC Kế toán tổng hợp được xác nhận chênh lệch (Q10 đã chốt); có chênh lệch → Kế toán kho gửi yêu cầu cho Kế toán tổng hợp duyệt (Q11 đã chốt) | `open-questions.md` Q10/Q11; `confirmed-business-rules.md` §4 |
| Quyền code: `stocktake:manage` = KHO + KTT + GĐ (nhập thực kiểm, gửi duyệt); `stocktake:approve` = KTT + GĐ (duyệt) | `authorization-matrix.md` §3-dòng 47-48; `stocktake.controller.ts:50,91,103`; `http-contract.spec.ts:15-24` |
| Route guard FE: `/stocktake/*` yêu cầu `stocktake:manage` → SALES/NCC không thấy phân hệ; Giám đốc CÓ cả manage+approve nên thấy | `AppRoutes.tsx:153`; `Sidebar.tsx:23,97-100`; `AuthContext usePermission` |
| Luồng BE: `IN_PROGRESS → PENDING_APPROVAL → APPROVED`; ghi số → gửi duyệt → duyệt; KHÔNG tự điều chỉnh tồn ở bất kỳ bước nào | `stocktake.service.ts:submit/approve`; `README.md:20-28`; test `does not write Inventory` |
| Gửi duyệt yêu cầu 100% dòng đã đếm + mọi chênh lệch ≠ 0 có lý do; đếm một lần, cấm đếm lại (`ALREADY_COUNTED`), chưa có workflow sửa có lưu vết | `stocktake.service.ts:191-266`; `README.md:22,54` |
| Duyệt ghi `approvedById/approvedAt`, chỉ chuyển `PENDING_APPROVAL → APPROVED` | `stocktake.service.ts:279-300` |
| Người gửi duyệt có được tự duyệt không — CHƯA CHỐT cho kiểm kê: code hiện KHÔNG chặn (chỉ check `stocktake:approve` + trạng thái, không so `actor.id` với `stockTakerId`/người gửi). KHO không tự duyệt được (thiếu approve); KTT/GĐ có cả 2 quyền nên TỰ DUYỆT được đợt do chính mình tạo/gửi. Outbound đã chốt song-duyệt full quyền cho phép tự duyệt (quyết định 2026-11-18), kiểm kê chưa có quyết định tương đương | `stocktake.service.ts:273-300` (không có dòng so sánh actor); `confirmed-business-rules.md` §8 chỉ nói outbound; → CÂU HỎI BA số 1 |
| Sửa/hủy/xóa đợt: CHƯA CÓ. Không endpoint cancel/delete, không trạng thái hủy/xóa, không ghi AuditLog stocktake | `stocktake.controller.ts` (6 route, không có delete/cancel); `SELECT action` QA: 0 hành động `STOCKTAKE_*`; xem §4 |
| Một đợt gồm một hay NHIỀU vật tư: BE nhận NHIỀU dòng (`lines: [{materialCode, batchId?}]`, 1–500 dòng, chặn trùng cùng vật tư+lô) | `stocktake.dto.ts:54-64`; `stocktake.service.ts:79-97` |
| Mã đợt: CLIENT tự sinh, BE chỉ unique-check. FE sinh `KK-<kho>-<YYYYMMDD>-<random4>`; không phải sequence server như phiếu xuất `PX` | `Stocktake.tsx:382-389`; `stocktake.dto.ts:33-39`; DB `stock_take_number UNIQUE` |
| Vai trò người phụ trách: DTO KHÔNG nhận người phụ trách; server lấy từ `@CurrentUser` (`stockTakerId = actor.id`) — đúng bất biến | `stocktake.dto.ts` (không có trường taker); `stocktake.service.ts:119`; contract `auth-integration-contract.md` |
| Hiển thị tên người: response chỉ trả UUID (`stockTakerId`, `approvedById`, `countedById`), kèm `warehouseCode/Name`, `materialName/unit`, `batchCode` — KHÔNG có tên người tạo/gửi/duyệt/người đếm + thời điểm gửi | `stocktake.service.ts:303-338`; `stocktake.dto.ts:91-129` → nguyên nhân cột phụ trách hiện UUID (lỗi 4) |
| Định dạng số BE: Decimal(18,3) dạng chuỗi (`20.000`, `20.500`); FE bảng hiện raw → lỗi 3 | `stocktake.service.ts:317-332`; `Stocktake.tsx: columns Thực kiểm/Lệch` |

### Điểm CHƯA CHỐT (ghi rõ, không tự bịa)

1. Người gửi duyệt có được tự duyệt không (KTT/GĐ tạo → gửi → duyệt cùng một người)? Mặc định code cho phép; chờ BA chốt có cấm như tách nhiệm hay giữ như outbound.
2. Ai được xóa đợt ở trạng thái nào (đang kiểm / chờ duyệt / đã duyệt)? Mặc định đề xuất ở GĐ4; chờ BA.
3. Một đợt nhiều vật tư đã được BE hỗ trợ nhưng FE form chỉ 1 dòng — giữ nguyên 1 dòng hay mở multi-line + "thêm tất cả vật tư có tồn"? Chờ BA (GĐ3 mặc định làm multi-line vì BE đã nhận).
4. Mã đợt client-sinh có giữ hay chuyển server-sinh như PX? Giữ nguyên ở gói này, chỉ hiển thị đúng mã nghiệp vụ.
5. File Asia có cần lưu trên hệ thống không, hay giữ đối chiếu cục bộ? Hiện nằm ở localStorage (P1) — chờ BA (GĐ2 chỉ báo cáo, không tự xây BE lưu file).

## 2. Khảo sát mã frontend (vết lỗi đã xác minh bằng đọc mã — chờ thao tác thật GĐ1)

1. Thông báo chờ duyệt sai vai trò (lỗi 1): `Stocktake.tsx:1279-1287` render cứng `"Đợt đã gửi duyệt, chờ Kế toán tổng hợp"` khi `status !== IN_PROGRESS`, không xét `usePermission('stocktake:approve')`, không xét người gửi, không dẫn nút duyệt. `access` có `canAdjust` nhưng không dùng ở banner này. Khác 2 nút Gửi/Duyệt ở trang chênh lệch đã gate đúng (`canCount/canAdjust`).
2. Ô Asia trống + nút Xem file nguồn (lỗi 2): `Stocktake.tsx:1288-1301` đọc `data.asia` từ localStorage (`stocktakeservice.ts: STORAGE_KEY toantrung-wms-stocktake-asia-v1`); mặc định `fileName/date = ""` nên banner hiện `"Tồn Asia: file ngày "` trống. Nút luôn hiện, không disable khi chưa có file. `AsiaImport` parse xlsx client-side, lưu localStorage — KHÔNG gọi API. → P1: dữ liệu nghiệp vụ (file đối chiếu) nằm ở trình duyệt.
3. Định dạng số trộn dấu (lỗi 3): cột Thực kiểm/Lệch hiện `Number` thô (`value > 0 ? +value : value`, `item.counted - item.web`); `formatQty` chỉ `Number()` không format vi-VN; `InputNumber precision={3}`; BE trả `"20.000"` → FE `Number("20.000")=20` nhưng hiển thị `20` hay `20.000` tùy cột; quan sát "20.000 vs +20" khớp code chưa có hàm vi-VN dùng chung.
4. Danh sách đợt (lỗi 4): cột `MÃ ĐỢT dataIndex=id` (UUID) thay vì `number` (dù type đã có `number?`); cột `KẾ TOÁN KHO PHỤ TRÁCH dataIndex=accountant` = `stockTakerId` UUID (do response thiếu tên). Trang chi tiết dùng `stockTakeNumber` đọc được (`KK-...`) nên 2 màn hình lệch nhau. `docToBatch:118-143` map đúng nhưng columns không dùng `record.number`.
5. Chữ kỹ thuật (lỗi 5+7): quét `Stocktake.tsx` ~120 dòng chứa `backend/snapshot/RepeatableRead/API/mock/live/trực tiếp từ/transaction`: banner `"Đang hiển thị N đợt kiểm kê từ backend..."` (:441-444), `"Snapshot tồn lúc tạo đợt / Backend chốt ... RepeatableRead"` (:548-550), `"Đồng bộ trực tiếp từ backend"` (:1226), `"Snapshot thật đợt"` (:1309), `"cập nhật khi Lưu / Gửi duyệt"` (:1326), tooltip `"Đang chờ API nhóm vật tư từ backend"` (:483), `"Logic thật/docs === null"` là comment (không hiện UI, không cần sửa). Trang chênh lệch còn `"lấy trực tiếp từ snapshot backend"`, `"PENDING_APPROVAL -> APPROVED"`, `"stocktake:manage/approve"` trong title (:1739-1765), `"Backend chưa có quy trình kiểm lại (ALREADY_COUNTED)"`. AuditLog: ô lọc nhãn `"Trạng thái"` nhưng chứa hành động (Tạo/Sửa/Xác nhận/Hủy/Điều chỉnh) + `mapRawActionToEntryAction` gộp APPROVE/CONFIRM → confirm.
6. Form tạo đợt (lỗi 6): modal 1 vật tư gõ tay (`materialCode`), `accountant` là Input tay mặc định `"Kế toán kho"` (ghi vào `note`, server bỏ qua — may không sai trách nhiệm nhưng sai UX), `stockTakeNumber/stockTakePeriod` client-sinh ẩn, không combobox gợi ý, không multi-line dù BE nhận 1–500 dòng, không khóa nút khi gửi (có `creating` nhưng `footer=null` + form submit mặc định vẫn bấm 2 lần được nếu double-click nhanh — cần kiểm chứng GĐ1/K3).
7. Nhật ký (lỗi 7): `AuditLog.tsx:453-467` nhãn `"Trạng thái"` + options Tạo/Sửa/Xác nhận/Hủy/Điều chỉnh; `auditLogservice.ts:103-171` map entity `inbound/outbound` → target, `reference` = receipt/issueNumber hoặc 8 ký tự UUID, `oldValue/newValue` = `"Trạng thái: DRAFT/CONFIRMED..."` tiếng Anh thô; action `STOCKTAKE_*` chưa có nên không hiện dù DB có 51 đợt.

## 3. Dữ liệu QA (chỉ SELECT, DB `toantrung_wms_qa_test`)

- `stock_take_notes`: 51 đợt (21 APPROVED, 30 IN_PROGRESS, 0 PENDING_APPROVAL lúc chụp). Mẫu mới nhất: `QA-UAT-KK-01` APPROVED (taker = approver = `ketoantonghop01` — bằng chứng tự duyệt đang xảy ra), các `QA-KK5-*` IN_PROGRESS của `ketoankho01`. `note` mẫu: `"QA-UAT K9 stocktake"`, `"QA-LEDGER-05 kiem ke khong doi ton"`.
- `stock_take_details`: 51 dòng, 51 đã đếm (mỗi đợt 1 dòng ở dữ liệu QA hiện tại).
- Người phụ trách lưu UUID (`stock_taker_id`), join `accounts` ra `ketoankho01/Kế toán kho 01`, `ketoantonghop01/Kế toán tổng hợp 01` — FE hoàn toàn có thể hiện tên nếu BE trả thêm (Bậc 2 additive).
- `audit_logs`: 930 dòng, 10 action (`INBOUND_CREATE 522`, `INBOUND_CONFIRM 382`, `OUTBOUND_*`, `data-import.run`), **0 hành động kiểm kê** — khớp code stocktake chưa ghi audit.
- `stock_take_notes` schema: `status VARCHAR(30)` KHÔNG CHECK, KHÔNG cột `deletedAt`; FK `stock_taker_id RESTRICT`, `approved_by_id SET NULL`. → Xóa mềm bằng status mới (ví dụ `CANCELLED`) KHÔNG cần migration (Bậc 2 làm được), nhưng phải đối chiếu BA + loại khỏi mọi thống kê.
- `inventories` / `inventory_transactions`: chưa đụng ở GĐ0; GĐ1/K5 và GĐ4/GĐ6 sẽ SELECT trước–sau để chứng minh kiểm kê/xóa không đổi tồn.

## 4. Bề mặt API trước sửa (BẤT BIẾN — tiền tố `/api/v1`)

- `POST /stocktakes` (`stocktake:manage`): `{warehouseId|Code, stockTakeNumber, stockTakePeriod, stockTakeDate YYYY-MM-DD, note?, lines:[{materialCode, batchId?}]}` → 201 doc (snapshot RepeatableRead, `stockTakerId=actor.id`).
- `GET /stocktakes?page&pageSize` (`stocktake:manage`): `{items[doc], total, page, pageSize}`; doc = `{id, stockTakeNumber, warehouseId, warehouseCode?, warehouseName?, stockTakePeriod, stockTakeDate, stockTakerId(UUID), status, approvedById?, approvedAt?, note?, lines[]}`; line = `{id, materialCode, materialName?, unit?, batchId?, batchCode?, systemQuantity:"x.000", isCounted, actualQuantity?:"x.000"|null, discrepancyQuantity?|null, discrepancyReason?, countedById?, countedAt?}`.
- `GET /stocktakes/:id` (`stocktake:manage`): 1 doc như trên; 404 `STOCKTAKE_NOT_FOUND`.
- `PATCH /stocktakes/:id/counts` (`stocktake:manage`): `{lines:[{detailId UUID, actualQuantity Decimal(18,3) string, discrepancyReason?}]}` → 409 `ALREADY_COUNTED` / `STOCKTAKE_LOCKED` (đợt đã gửi duyệt/đã duyệt/đã hủy).
- `POST /stocktakes/:id/submit` (`stocktake:manage`): 409 `STOCKTAKE_INCOMPLETE` / `DISCREPANCY_REASON_REQUIRED` / `STOCKTAKE_LOCKED`.
- `POST /stocktakes/:id/approve` (`stocktake:approve`): `PENDING_APPROVAL → APPROVED` + `approvedById/At` **+ ghi bút toán điều chỉnh** (`sourceType=STOCKTAKE_ADJUSTMENT`, `sourceId=doc.id`, `sourceLineKey=detailId`; delta = `actualQuantity − systemQuantity`; delta>0 → IN, delta<0 → OUT); 409 `STOCKTAKE_NOT_PENDING` / `DISCREPANCY_REASON_REQUIRED` / `INSUFFICIENT_STOCK`.
- `GET /audit-logs` (`history:view`): `{page,pageSize,q?,action? (ILIKE contains),entity?,entityId?,actorId?}` → `{items[{id,createdAt,action,entity,entityId,actorId,actorUsername,actorName,detail}],total,page,pageSize}`; action hiện tại: INBOUND_*/OUTBOUND_*/data-import.run/**STOCKTAKE_APPROVE** (BA 2026-12-06).
- Nơi đọc kiểm kê (hồi quy sau xóa đợt): Dashboard `dashboardservice.ts:183,276-282` (đếm `IN_PROGRESS+PENDING_APPROVAL` → "Đợt kiểm kê chưa hoàn tất", chênh lệch chưa giải trình), `list_stocktake_differences` (`stock_take_details.discrepancy != 0`), trang Xử lý chênh lệch, Đối chiếu Asia.
- AI: `SEARCH_AUDIT_TOOL` mô tả "lệnh nhập/xuất" (cần mở rộng khi thêm sự kiện kiểm kê); `LIST_STOCKTAKE_DIFFS_TOOL` (`stocktake:manage`) đọc chênh lệch thật.

## 5. CÂU HỎI CHO BA (chưa chốt — code mặc định an toàn, ghi CHỜ BA)

1. Người gửi duyệt có được tự duyệt đợt kiểm kê của mình không (KTT/GĐ)? Giữ như outbound (cho phép, có vết) hay cấm (cần người duyệt khác)? Ảnh hưởng bảng thông báo GĐ2 + có cần chặn ở `approve()` không (Bậc 2).
2. Ai được xóa đợt ở trạng thái nào (IN_PROGRESS: người tạo/KTT? PENDING_APPROVAL: chỉ người có approve? APPROVED: cấm)? Lý do tối thiểu mấy ký tự? Đợt đã xóa có cần xem lại ở bộ lọc "Đã xóa" cho `history:view` không?
3. Một đợt nhiều vật tư: có cần form multi-line + "thêm tất cả vật tư có tồn trong kho" không, hay giữ 1 vật tư/đợt? BE đã nhận multi-line.
4. Mã đợt client-sinh (`KK-...-random`) có chấp nhận không, hay muốn server-sinh như PX? Gói này giữ nguyên.
5. File Asia có cần lưu trên hệ thống (BE) để truy vết, hay giữ đối chiếu cục bộ ở trình duyệt? Hiện ở localStorage — nếu giữ thì cần banner minh bạch + không coi là số liệu nghiệp vụ.
6. Thông báo chờ duyệt cho Giám đốc/Kinh doanh/NCC (không có manage): hiện route chặn 403 "Không có quyền truy cập" — có cần lời nhắn riêng cho kiểm kê không?
7. Nhãn ô lọc nhật ký `"Trạng thái"` đổi thành `"Hành động"` + thêm ô `"Đối tượng"` có đúng ý BA không? Giá trị cũ/mới dịch sang tiếng Việt theo bảng nào (Nháp/Đã xác nhận/Đã duyệt/Đã hủy/Đang kiểm/Chờ duyệt)?

## 6. Điều kiện vào GĐ1

- Có công cụ trình duyệt (`cursor-ide-browser`, namespaceStatus=ready) → đủ điều kiện thao tác thật, không DỪNG.
- Môi trường GĐ1: DB `toantrung_wms_qa_test`, backend QA `qa/start-backend-qa.ps1` (AI_PROVIDER=mock), frontend dev trỏ backend QA; dữ liệu `QA-UAT-*`; mật khẩu từ biến môi trường, không in.

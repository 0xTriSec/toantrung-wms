# Quy tắc nghiệp vụ đã xác nhận

Tổng hợp từ buổi làm việc với BA, nguồn là [open-questions.md](open-questions.md). Mục nào còn điểm chưa rõ được ghi "cần làm rõ" kèm số câu hỏi. Khi BA hoặc doanh nghiệp thay đổi, cập nhật file này trước, rồi cập nhật các tài liệu thiết kế liên quan.

## 1. Danh mục vật tư và mã

| Quy tắc | Câu hỏi |
|---|---|
| Mã vật tư không được trùng | 1 |
| Khi giá nhập của một vật tư thay đổi, mã gốc được gắn hậu tố theo đợt nhập (ví dụ `N_ACG7512_1`, `N_ACG7512_2`) | 1, 2 |
| Nhập hàng mới thì tạo mã vật tư mới | 2 |
| Mong muốn sinh hậu tố tự động khi giá nhập thay đổi, cần làm rõ quy tắc cụ thể | 3, 31 |
| Mã SPCT dựa trên hợp đồng, cần làm rõ nguồn dữ liệu | 4, 32 |
| Mã lô do Kế toán kho tự nhập | 4 |
| Đối tượng nhập là nhà cung cấp, định danh bằng Mã KH. Đối tượng xuất cũng dùng Mã KH | 16 |

## 2. Nhập kho

| Quy tắc | Câu hỏi |
|---|---|
| Đơn nhập được theo dõi theo tiến trình: Vừa tạo đơn, Đang giao, Hoàn thành. Cần làm rõ ai chuyển trạng thái | 5, 33 |
| Hàng không đạt chất lượng không được đưa vào tồn kho | 7 |

## 3. Xuất kho

| Quy tắc | Câu hỏi |
|---|---|
| Quy trình: Bộ phận kinh doanh ký hợp đồng, Kế toán tổng hợp hoặc Giám đốc duyệt lệnh xuất vật tư dựa trên hợp đồng, Bộ phận kho xác nhận xuất | 8 |
| Phiếu xuất cần duyệt trước khi trừ tồn. Song duyệt full quyền (quyết định vận hành 2026-11-18): Kế toán tổng hợp hoặc Giám đốc được duyệt mọi phiếu nháp kể cả phiếu do chính mình tạo; vết duyệt (người duyệt, thời điểm, digest nội dung) vẫn lưu đầy đủ để truy vết, bước xác nhận vẫn xác minh vai trò người duyệt + digest khớp nội dung | 6, 25, 26 |
| Bộ phận kinh doanh được xem đơn xuất. Cần làm rõ phạm vi xem | 18, 27 |

## 4. Kiểm kê, điều chỉnh, lưu vết

| Quy tắc | Câu hỏi |
|---|---|
| Kế toán kho hoặc Kế toán tổng hợp được xác nhận chênh lệch kiểm kê | 10 |
| Có chênh lệch thì Kế toán kho gửi yêu cầu cho Kế toán tổng hợp duyệt | 11 |
| Tồn kho cập nhật theo thời gian thực | 12 |
| Sửa, hủy giao dịch phải lưu vết người thực hiện | 13 |

## 5. Giá và phạm vi

| Quy tắc | Câu hỏi |
|---|---|
| Doanh nghiệp có công cụ tính giá sẵn (Fast). Cần làm rõ hệ thống nhập giá từ Fast hay tự tính | 14, 29 |
| Quản lý cả vật tư tồn kho, vật tư thu hồi và kho công cụ dụng cụ, theo từng mã vật tư và mã lô | 15 |
| Hệ thống chạy song song và độc lập với Asia, không có quyền xuất dữ liệu sang Asia | 21 |

## 6. Người dùng và phân quyền

| Quy tắc | Câu hỏi |
|---|---|
| Nhà cung cấp có tài khoản, mỗi nhà cung cấp một tài khoản | 17, 22 |
| Bộ phận kinh doanh có tài khoản xem đơn xuất | 18 |
| Giám đốc được xuất báo cáo ra Excel | 19 |
| Quên mật khẩu: gửi yêu cầu cho Kế toán tổng hợp duyệt và cấp lại. Cần làm rõ cách hiển thị mật khẩu mới | 20, 28 |
| Kế toán tổng hợp không phê duyệt yêu cầu nhập bổ sung vật tư | 24 |
| Thời hạn phiên và chính sách mật khẩu do IT quyết định | 23, 30 |

## 7. Trường dữ liệu chứng từ

| Trường | Phiếu nhập | Phiếu xuất | Nhật ký chung |
|---|---|---|---|
| Loại nghiệp vụ | | | Có |
| Ngày chứng từ | Có | Có | Có |
| Số chứng từ | Có | Có | Có |
| Nhà cung cấp, nơi nhận, đối tượng | Nhà cung cấp | Nơi nhận | Đối tượng |
| Mã kho | Có | Có | Có |
| Mã lô | Có | Có | Có |
| Mã vật tư | Có | Có | Có |
| Số lượng | Có | Có | Có |
| Đơn giá | Có | Có | Có |
| Chi phí | Có | | Có |
| Thành tiền | Có | Có | Có |
| Mã SPCT | Có | Có | Có |
| Diễn giải | Có | Có | Có |
| Trạng thái | | | Có |

Tên cột trong cơ sở dữ liệu do Backend Lead chốt khi có ERD chung.

## 8. Phụ lục quyết định thiết kế 2026-11-18 (DESIGN DECISION — chưa phải business rule chính thức)

| Nội dung | Quyết định | Trạng thái | Căn cứ |
| KHO hủy phiếu nhập nháp do mình tạo | `POST /inbound-vouchers/:id/cancel` mở endpoint `inbound:manage`; service: `journal:cancel` (KTT) hủy mọi DRAFT, `inbound:manage + createdBy === actor.id` (KHO) chỉ hủy DRAFT của mình; chỉ DRAFT chưa ghi sổ, lý do ≥5 ký tự, gọi lặp idempotent, ghi `INBOUND_CANCEL` | DESIGN DECISION, đã triển khai + kiểm chứng API thật 2026-11-18 | Q13 (lưu vết người thực hiện); least privilege |
| KTT hủy phiếu nhập ở mọi trạng thái (kể cả đã ghi sổ) | `POST /inbound-vouchers/:id/cancel` với `journal:cancel`: DRAFT hủy trực tiếp; CONFIRMED đã ghi sổ → trong cùng transaction ghi thêm bút toán `REVERSE_IN` đảo tồn từng dòng (sourceLineKey `REVERSAL-<key>`), chuyển `CONFIRMED -> CANCELLED`, lý do hủy bắt buộc ≥ 5 ký tự, ghi `INBOUND_CANCEL` (before/after) nên nhật ký nhập – xuất, thẻ kho, báo cáo tồn đều hiện vết; hết tồn để đảo (đã xuất đi) thì 409 `INSUFFICIENT_STOCK`, không đổi trạng thái; KHO vẫn chỉ tự hủy DRAFT của mình | DESIGN DECISION 2026-11-18, đã triển khai (chờ kiểm chứng API thật) — đáp ứng yêu cầu "hủy mua / hủy hợp tác sau xác nhận" | Q13 (lưu vết người thực hiện) |
| SALES xem phiếu xuất | `OutboundApprovalPolicy.salesReadScope()` = `{status in [APPROVED, CONFIRMED]}`; ẩn DRAFT/CANCELLED; response không trả giá/digest | DESIGN DECISION, đã triển khai + kiểm chứng API thật 2026-11-18 (Q27 vẫn chờ BA chốt scope theo hợp đồng) | Q18 (được xem đơn xuất) + Q8 (KD ký HĐ → duyệt → kho xác nhận); mô hình hiện tại không có liên kết Account(SALES)→hợp đồng nên không suy diễn userId/partnerId |
| Supplier Portal MVP | `GET /supplier-orders`, `GET /supplier-orders/:id` với `supplier-order:view-own`; lọc bắt buộc `supplier.code = user.partnerId`, chống IDOR; response không giá vốn/tồn nội bộ | DESIGN DECISION, đã triển khai + kiểm chứng API thật 2026-11-18 | Q17 + Q22 (mỗi NCC một tài khoản) + UC11 |
| Chức năng Supplier chưa làm | Xác nhận giao hàng, báo giá, khiếu nại, tải chứng từ, sửa/hủy đơn | DEFERRED — chưa đủ căn cứ nghiệp vụ/dữ liệu | Không ghi thành rule chính thức |
| Tách Nhật ký nhập/xuất + phân loại tồn (BA 2026-11-23) | Menu Tồn kho: Nhật ký nhập (`/inventory/journal-in`, `lockedDirection="in"`), Nhật ký xuất (`/inventory/journal-out`, `lockedDirection="out"`), Tồn theo mã vật tư (`/inventory`), Tồn theo công cụ dụng cụ (`/inventory/tools`, `stockType=TOOL`), Tồn theo vật tư thu hồi (`/inventory/recovered`, `stockType=RECOVERED`); route cũ `/inventory/journal` redirect về `journal-in`; tài khoản có `journal:view` vào Nhật ký nhập sau đăng nhập. Nhật ký chỉ hiện dòng `POSTED` từ `GET /inventory-journals`; phiếu CONFIRMED ghi `postInbound`/`postOutbound` cùng transaction; realtime qua `inventoryRealtime.ts` (BroadcastChannel `wms-inbound-lifecycle` + window event + poll 10s + focus/visibility) | Đã triển khai + kiểm chứng local 2026-11-23 (đã thay thế bởi quyết định gộp 2026-11-24 bên dưới) | BA yêu cầu tách nhật ký; Q12 tồn realtime |
| Gộp Nhật ký nhập/xuất thành 1 trang "Nhật Ký Nhập - Xuất" (BA 2026-11-24) | Một trang duy nhất `/inventory/journal` (không còn `lockedDirection`); mặc định thấy cả 2 chiều, lọc bằng dropdown Chiều giao dịch; sidebar chỉ còn 1 mục `Nhật Ký Nhập - Xuất`; 2 route cũ `/inventory/journal-in` và `/inventory/journal-out` redirect về `/inventory/journal` để bookmark/link cũ không 404; `resolveHomeRoute` + `LoginPage` có `journal:view` về thẳng `/inventory/journal` | Đã triển khai + kiểm chứng local 2026-11-24 (`tsc` xanh, 42/42 test journal/sidebar/routes pass, đã rebuild frontend) | BA yêu cầu gộp Nhập/Xuất thành 1 trang; không đổi API/BE/số liệu |
| Khớp SỐ CT + thứ tự + form chi tiết nhật ký (BA 2026-11-23) | SỐ CT Nhật ký: `COALESCE(receipt_number, UPPER(LEFT(receipt_id, 8)))` khớp 1-1 với bảng kê (`receiptNumber \|\| id.slice(0, 8).toUpperCase`); `q` gồm `sourceId` nên tra 8 ký tự đầu vẫn trúng. Thứ tự hiển thị: `ORDER BY transaction_date, COALESCE(confirmed_at/approved_at, created_at)` (đơn sau lên trước), thẻ kho/báo cáo giữ thứ tự tăng dần để tính số dư. Chi tiết dòng nhật ký render chung `VoucherPrint02VT` (mẫu 02-VT, TT 99/2025/TT-BTC) như phiếu nhập/xuất, kèm khối audit chỉ-đọc (loại tồn/SPCT/HĐ/BP/người ghi/trạng thái) | Đã triển khai + kiểm chứng local 2026-11-23 (inventory-journal 36/36, inventoryPages 19/19) | BA yêu cầu đồng bộ form hóa đơn; Q13 lưu vết người thực hiện |
| Bổ sung tồn thu hồi + CCDC đối chiếu 24/09/2026 (BA 2026-11-25) | `/inventory/recovered`: đủ 24 dòng `Kho thu hồi` từ `BÁO CÁO KIỂM KHO_24.09`; `/inventory/tools`: đủ 49 mã CCDC từ `PHAN_LOAI_CCDC_THEO_MAU_KIEM_KHO_24.09` (KCTY 45 + THUHOI 4) trong `toolMaterials`; sổ cái chưa có bút toán `TOOL/RECOVERED` nên live trả rỗng thì tools/recovered hiện mẫu đối chiếu thay vì trắng, còn materials giữ nguyên số thật kể cả rỗng (BUG-R17-01); tra cứu chi tiết không trắng | Đã triển khai + kiểm chứng local 2026-11-25 (InventoryLive 6/6, inventory-query 36/36) | Q15 quản lý vật tư thu hồi + CCDC theo mã VT |
| Mở full băng thông API chống 503 giả (BA 2026-11-25) | Bỏ `limit_req` cho `location /api/` trên host Nginx (chỉ giữ `wms_login 10r/m` cho login); BE `default` throttle 100 → 2000 req/phút (giữ `login-ip/login-user` chống brute-force); FE tự retry GET 429/503 tối đa 2 lần (dashboard/catalog/outbound/api) nên Dashboard nhiều tab + poll 10s + `fetchAllPages` không còn báo "mất connect server" | Đã triển khai, chờ áp dụng `nginx -t && reload` + rebuild backend trên VPS | VPS RAM ~1.7/2GB + limit 100r/m gây lag/503 hàng loạt |
| Ẩn Nội bộ + Đang sử dụng ở Danh mục công trình (BA 2026-11-25) | `/material-catalog/projects`: bỏ cột NỘI BỘ + ĐANG SỬ DỤNG, bỏ filter "Trạng thái sử dụng", bỏ nút "Ngừng dùng" ở bảng, bỏ 2 switch `isInternal`/`isActive` trong form Thêm/Sửa và 2 dòng trong chi tiết; DB/API giữ nguyên 2 trường để tương thích dữ liệu cũ + dropdown công trình khi tạo phiếu xuất vẫn chỉ hiện active | Đã triển khai local 2026-11-26 (`tsc` xanh, catalog 10/10, project-site BE 8/8, bundle `ProjectManagement` không còn chữ cũ) | BA yêu cầu gọn UI công trình; không đổi nghiệp vụ duyệt phiếu |
| Đổi tên "Danh mục đối tác" thành "Nhà cung cấp" (BA 2026-11-26) | Route `/material-catalog/suppliers`, quyền `catalog:view`/`catalog:manage`, API `/suppliers` và logic lọc/tìm/phân trang giữ nguyên; chỉ đổi nhãn hiển thị: sidebar, tiêu đề, subtitle, nút Thêm/Sửa, confirm ngừng dùng, hero chi tiết | Đã triển khai local 2026-11-26 (`tsc` xanh, bundle mới có "Nhà cung cấp" 20 chỗ, "Danh mục đối tác" 0 chỗ) | BA yêu cầu gọi đúng tên; trang "Đối tượng nhận" giữ nguyên riêng |
| Sắp lại cột Danh mục vật tư theo file chuẩn (BA 2026-11-26) | Bảng `/material-catalog`: LOẠI VẬT TƯ - MÃ VT - TÊN VT - ĐƠN VỊ TÍNH - GHI CHÚ - TRẠNG THÁI - THAO TÁC (bỏ cột MÃ SPCT khỏi bảng, vẫn nhập/xem ở form + chi tiết); form Thêm/Sửa và trang chi tiết cùng thứ tự Loại - Mã - Tên - ĐVT - Ghi chú; file `DANH MỤC VẬT TƯ.xlsx` chỉ có STT - LOẠI - Mã - Tên nên ĐVT/Ghi chú giữ từ DB | Đã triển khai local 2026-11-26 (`tsc` xanh, đã rebuild frontend) | BA yêu cầu đồng bộ thứ tự cột bảng + form Thêm |

| Giám đốc TỪ CHỐI phiếu xuất + thông báo realtime tới chuông KTT/KHO (BA 2026-11-28) | Quyền mới `outbound:reject` **chỉ `DIRECTOR`** (tổng 22 quyền; Giám đốc **vẫn duyệt được** như trước). `POST /outbound-vouchers/:id/reject` với `{ rejectReason (5..500 ký tự, bắt buộc), version }` → `DRAFT → REJECTED`, ghi `rejected_reason`; **không** ghi bút toán tồn kho (phiếu nháp chưa ghi sổ). Ghi `AuditLog.action = 'OUTBOUND_REJECT'` (before/after/reason) → hiện ở Nhật ký hoạt động, có **bộ lọc "Từ chối"** (`action ILIKE '%REJECT%'`). Thông báo nội bộ (bảng `internal_notifications`) gửi cho `GENERAL_ACCOUNTANT` + `WAREHOUSE_ACCOUNTANT` kèm lý do → chuông realtime; Giám đốc **không** nhận thông báo của chính mình; mọi truy vấn lọc theo phạm vi nhận. Phiếu mới của KTT hiện trên tài khoản Giám đốc realtime (poll 15s + BroadcastChannel + focus/visibility) | Đã triển khai + kiểm chứng thật 2026-11-28 (BE 487/487, FE 263/266 với 3 lỗi baseline có sẵn, `tsc` xanh 2 vế; API thật: KTT 403, lý do ngắn 400, hợp lệ → REJECTED, duyệt lại → 409; trình duyệt: Giám đốc thấy đủ Xem–Duyệt–Từ chối, chuông KTT/KHO hiện lý do, Nhật ký lọc "Từ chối" đúng, ma trận phân quyền tích đúng cột Giám đốc) | BA yêu cầu 2026-11-28 (Giám đốc từ chối + chuông realtime + lịch sử + bộ lọc + ma trận quyền); Q13 lưu vết người thực hiện |
| Giao diện "dựt dựt" + làm rõ "tự động từ chối" (UAT 2026-11-28) | **(1) Giao diện dựt**: gốc rễ là **re-render thừa** do poll nền `setState` vô điều kiện (API luôn trả object mới) + `focus`/`visibilitychange` không debounce + bật/tắt màn hình "Đang tải" mỗi lần poll. Sửa bằng `frontend/src/features/notifications/polling.ts` (`useStablePolling` + `sameRecords`): chỉ poll khi tab hiển thị, debounce 800ms, bỏ qua request đang chạy, **chỉ `setState` khi nội dung thực sự khác**; `OutboundList` bọc `memo` so sánh theo nội dung; badge chuông tách `memo`. **Không đổi API/nghiệp vụ** — realtime vẫn hoạt động, chỉ giao diện không rung. **(2) Lỗi kí tự tiếng Việt**: **không phải lỗi code** — script CLI PowerShell (`tmp-e2e-reject.ps1`) gửi `Invoke-RestMethod` không ép UTF-8 nên ghi thẳng `?` vào DB. BE/DB/axios đều UTF-8 đúng (kiểm chứng: gọi API có ép UTF-8 → lý do lưu đúng dấu). Đã dọn sạch 4 phiếu test `PX2026000018`–`PX2026000021` + 6 thông báo + 8 audit log liên quan. **(3) "Tự động từ chối"**: hệ thống **KHÔNG** có scheduler/`@Cron`/`@Interval` nào; `reject()` chỉ được gọi qua `POST /outbound-vouchers/:id/reject` và FE chỉ gọi khi Giám đốc bấm "Xác nhận từ chối". 4 phiếu trên bị từ chối bởi **script CLI kiểm thử** trong lúc phát triển. Ba lớp chặn: `@RequirePermissions('outbound:reject')` → `actor.role === 'DIRECTOR'` → `status === 'DRAFT'` + `version` khớp | Đã triển khai + kiểm chứng 2026-11-28 (FE `tsc` xanh, `vitest` 278/279 — 1 lỗi baseline có sẵn xác nhận qua `git stash`; test mới `polling.test.ts` 12/12; `MutationObserver` trên `<tbody>`: **0 DOM mutation / 40s** ở cả GĐ và KTT trong khi poll vẫn chạy đúng chu kỳ; API thật: KTT reject → 403, rỗng → 400, hợp lệ → REJECTED; UI: bấm "Xác nhận từ chối" khi chưa nhập lý do → bị chặn, modal không đóng, phiếu không đổi) | UAT 2026-11-28: dựt dựt + lỗi kí tự + hiểu nhầm tự động từ chối |

| Dựt dựt — quét toàn hệ thống, vá 2 trang còn sót (UAT 2026-11-28 lần 3) | Sau khi vá `/outbound` + `/inventory` + `/inventory/journal`, đã quét **toàn bộ** FE bằng `rg "setInterval\("` → phát hiện **2 trang** vẫn dùng pattern poll cũ: (a) `InboundVoucherListPage.tsx` (bảng kê phiếu nhập) — `setInterval(refreshReceipts, 5000)` + `focus`/`visibilitychange` không debounce + `setApiVouchers`/`setSavedRows` vô điều kiện; (b) `SupplierPortalPage.tsx` (cổng NCC) — `setInterval(poll, 5000)` + `focus`/`visibilitychange` không debounce + `setSummary`/`setItems`/`setTotal`/`setPage` vô điều kiện. Sửa: chuyển cả 2 sang `useStablePolling` (chỉ poll khi tab hiển thị, debounce 800ms, bỏ qua request đang chạy) + so sánh **nội dung** trước khi `setState` (`sameVoucherList`, `sameReceiptRows`, `sameSummary`, `sameSupplierOrders`, so sánh `total`/`page` bằng giá trị) → giữ nguyên identity cũ, React bỏ qua lần render. Kênh realtime `subscribeInventoryChanged` (BroadcastChannel) **giữ nguyên** → NCC ↔ kế toán vẫn thấy dữ liệu mới tức thì. Sau khi sửa, `rg "setInterval\("` chỉ còn **1** kết quả — bên trong `polling.ts` (bản thân `useStablePolling`) → **không còn trang nào** tự poll thô | Đã triển khai + kiểm chứng 2026-11-28 (FE **50 file/292 test xanh**, thêm `pollingJitter.test.tsx` 2/2 chốt hàng rào "phải dùng `useStablePolling`"; `tsc` xanh; `MutationObserver` 25s: `/inbound-voucher` **0 mutation**, `/supplier-orders` (tài khoản NCC `ncc-abc01`) **0 mutation**, `/outbound` **0 mutation** — trong khi `performance.getEntriesByType('resource')` xác nhận poll **vẫn chạy**) | UAT 2026-11-28 lần 3: dựt dựt còn sót ở bảng kê phiếu nhập + cổng NCC |
| Giám đốc XÁC NHẬN + sửa lỗi "bấm 2 lần duyệt mới được" + dựt dựt (BA/UAT 2026-11-28 lần 2) | **(1) Quyền**: thêm `outbound:confirm` cho `DIRECTOR` → **Giám đốc tự duyệt + tự xác nhận** (không bắt buộc chờ KTT/KHO bấm "Xác nhận"); KTT/KHO **vẫn** xác nhận được phiếu Giám đốc duyệt (không đổi luồng cũ). Seed `MATRIX['DIRECTOR']` + migration `20261128010000_director_outbound_confirm` (idempotent, chỉ thêm 1 dòng `role_permissions`) + ma trận UI tab "Vai trò & phân quyền" (`boardOfDirectors: true`) + `docs/02-design/authorization-matrix.md`. **(2) "Bấm 2 lần duyệt"**: gốc rễ **KHÔNG phải** ở BE — (a) `approve()` **không idempotent**: bấm lần 2 trên phiếu đã duyệt → 409 `OUTBOUND_NOT_DRAFT` dù lần 1 đã thành công; (b) `loadVouchers()` **bỏ qua âm thầm** yêu cầu tải lại khi request đang chạy (`if (loadingRef.current) return;`) → danh sách giữ trạng thái cũ → nút "Duyệt" vẫn còn → user bấm tiếp; (c) nút không có trạng thái disabled → double-click gửi 2 request. Sửa: BE `approve()` **idempotent** (đã `APPROVED` + chính người này duyệt → trả nguyên trạng thái, không ghi audit lại); FE helper mới `frontend/src/features/notifications/reloadQueue.ts` (`createReloadQueue`) — yêu cầu tải lại **được giu lại và chạy lại ngay** khi request đang chạy xong (nhiều yêu cầu chen nhau chỉ chạy lại 1 lần); nút "Duyệt"/"Xác nhận" **disabled** khi `busyId === voucher.id` (hiện "Đang duyệt…"/"Đang xác nhận…"); **optimistic update** — đổi trạng thái trong state ngay khi API trả về → nút biến mất tức thì, không phải chờ round-trip. **(3) Dựt dựt**: `/inventory` + `/inventory/journal` dùng `setInterval(bump, 10000)` + bật/tắt spinner mỗi lần poll + `setState` vô điều kiện → **tái hiện đúng lỗi dựt**. Sửa: chuyển sang `useStablePolling` (chỉ poll khi tab hiển thị, debounce 800ms, không chồng request), tách **lần tải đầu** (có spinner) vs **lần đồng bộ nền** (KHÔNG spinner — `loadedOnceRef`), và so sánh **nội dung** trước khi `setState` (`sameStockRows` / `sameJournalItems` / `sameMap`) → giữ nguyên identity cũ, React bỏ qua lần render | Đã triển khai + kiểm chứng thật 2026-11-28 (BE **53 suite/495 test xanh**, thêm `outbound-voucher.director-confirm.spec.ts` 8/8; FE **49 file/290 test xanh**, thêm `outboundApproveConfirm.test.tsx` 7/7 + `reloadQueue.test.ts` 4/4; `tsc` xanh cả 2 vế; API thật: Giám đốc duyệt lần 2 → 200 **không 409**, xác nhận → `CONFIRMED`, xác nhận lần 2 → vẫn `CONFIRMED` **version không tăng** (không ghi sổ tồn kho 2 lần); trình duyệt: bấm "Duyệt" **1 lần** → thông báo "Đã duyệt phiếu PX2026000031", trạng thái đổi ngay sang "Đã duyệt", nút "Duyệt" biến mất, nút "Xác nhận" xuất hiện → bấm "Xác nhận" → "Hoàn thành" + "ghi sổ tồn kho"; `MutationObserver` 28–35s: `/outbound` **0 mutation**, `/inventory` **0 mutation**, `/inventory/journal` **1 mutation** (trước: 0/6/9); Nhật ký hoạt động ghi đúng "Giám đốc 01 · Xác nhận · Phiếu xuất PX2026000031 · Đã duyệt → Đã xác nhận", ký tự tiếng Việt đúng; ma trận tab "Vai trò & phân quyền" hiện ✓ cho cột Giám đốc) | BA 2026-11-28: "giám đốc vẫn có thể bấm xác nhận và duyệt như bên kế toán"; UAT 2026-11-28: "bấm 2 lần duyệt mới được" + "màn hình giám đốc dựt dựt" |

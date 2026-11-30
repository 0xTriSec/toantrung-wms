# Ma trận phân quyền

Trạng thái: Bản nháp, đã cập nhật theo câu trả lời của BA (xem `docs/01-business/open-questions.md`). Nguồn: Chương 5, BPMN, câu trả lời của BA.

Ký hiệu: Có = được phép. Trống = không được phép. "(chờ xác nhận)" = còn điểm chưa rõ với BA, số trong ngoặc là số câu hỏi.

## 1. Khái niệm

| Khái niệm | Ý nghĩa trong hệ thống |
|---|---|
| User (Account) | Tài khoản đăng nhập. Mỗi tài khoản có đúng một vai trò |
| Role | Vai trò. Có 5 vai trò cố định, nạp bằng seed |
| Permission | Quyền thực hiện một hành động trên một chức năng, đặt tên `resource:action` |
| Resource | Chức năng hoặc nhóm dữ liệu được kiểm soát (nhật ký, danh mục, tồn kho...) |

## 2. Năm vai trò

| Mã vai trò | Tên | Đối tượng trong doanh nghiệp | Căn cứ |
|---|---|---|---|
| `WAREHOUSE_ACCOUNTANT` | Kế toán kho | Nhân viên kế toán kho | Chương 5 |
| `GENERAL_ACCOUNTANT` | Kế toán tổng hợp | Kế toán tổng hợp | Chương 5 |
| `DIRECTOR` | Giám đốc | Ban giám đốc: xem báo cáo, đồng duyệt lệnh xuất | Chương 5, câu 8, 19 |
| `SALES` | Bộ phận kinh doanh | Nhân viên kinh doanh: xem đơn xuất + (BA 2026-11-30) danh mục, nhật ký/bảng kê, tồn kho/thẻ kho — **chỉ đọc** | Câu 18; BA 2026-11-30 |
| `SUPPLIER` | Nhà cung cấp (đối tượng nhập kho) | Bên ngoài công ty, mỗi nhà cung cấp một tài khoản, chỉ xem đơn của mình | Chương 5, câu 17, 22 |

Không có vai trò Quản trị viên: việc quản lý tài khoản thuộc về Kế toán tổng hợp.

Bộ phận kỹ thuật và thủ kho chưa được xác nhận có tài khoản (câu 18, 27), nên chưa tạo vai trò. Vì vai trò là dữ liệu seed, thêm vai trò sau này chỉ cần thêm dữ liệu, không phải sửa kiến trúc.

## 3. Ma trận quyền

| Permission | Ý nghĩa | Kế toán kho | Kế toán tổng hợp | Giám đốc | Kinh doanh | Nhà cung cấp | Căn cứ |
|---|---|---|---|---|---|---|---|
| `catalog:view` | Xem danh mục vật tư, lô, thành phẩm | Có | Có | Có | Có | | UC01; BA 2026-11-30 (Kinh doanh được xem danh mục) |
| `catalog:manage` | Thêm, sửa, xóa danh mục | Có | Có | | | | UC01 |
| `inbound:manage` | Tạo đơn nhập, ghi nhập, cập nhật trạng thái đơn nhập | Có | Có | | | | UC02, câu 5 |
| `outbound:view` | Xem đơn và phiếu xuất | Có | Có | Có | Có (chờ xác nhận, câu 27) | | UC03, câu 18 |
| `outbound:create` | Tạo phiếu xuất (trường hợp tự tạo) | Có | Có | | | | Câu 6 |
| `outbound:confirm` | Xác nhận xuất kho theo phiếu (ghi sổ tồn kho). Chỉ xác nhận được phiếu đã ở trạng thái `APPROVED` | Có | Có | Có (Giám đốc tự duyệt thì tự xác nhận, không bắt buộc chờ Kế toán) | | | UC03, câu 8; quyết định vận hành 2026-11-28: Giám đốc xác nhận được như Kế toán tổng hợp |
| `outbound:approve` | Duyệt lệnh xuất | | Có | Có (song duyệt full quyền cùng Kế toán tổng hợp, được duyệt cả phiếu do chính mình tạo) | | | Quyết định vận hành 2026-11-18: Kế toán tổng hợp và Giám đốc đều duyệt được mọi phiếu nháp |
| `outbound:reject` | Từ chối phiếu xuất kèm lý do (bắt buộc ≥5 ký tự). Chuyển `DRAFT → REJECTED`, ghi `rejectedReason`, sinh thông báo nội bộ tới chuông của Kế toán tổng hợp và Kế toán kho, ghi nhật ký `OUTBOUND_REJECT` | | | Có (chỉ Giám đốc) | | | Quyết định vận hành 2026-11-28: Giám đốc từ chối phiếu xuất; Kế toán tổng hợp và Kế toán kho chỉ nhận thông báo, không được từ chối |
| `journal:view` | Xem và tra cứu nhật ký, bảng kê phiếu nhập và xuất | Có | Có | Có | Có | | UC04, UC05; BA 2026-11-30 (Kinh doanh được xem nhật ký/bảng kê) |
| `journal:update` | Sửa dòng nhật ký | | Có | | | | UC09 |
| `journal:cancel` | Hủy dòng nhật ký, bắt buộc lý do | | Có | | | | UC09, câu 13 |
| `history:view` | Xem lịch sử thay đổi | | Có | Có | | | UC09, câu 13 |
| `stock:view` | Xem tồn kho, giá trị tồn, thẻ kho | Có | Có | Có | Có | | UC04; BA 2026-11-30 (Kinh doanh được xem tồn/thẻ kho) |
| `stocktake:manage` | Nhập thực kiểm, truy dòng lệch, xác nhận chênh lệch, gửi yêu cầu | Có | Có | Có | | | UC06, câu 10, 11 |
| `stocktake:approve` | Duyệt yêu cầu giải quyết chênh lệch | | Có | Có | | | Câu 11 |
| `recovery:manage` | Tiếp nhận và quản lý vật tư thu hồi — GĐ hiện tại: `GET /recovery/returns`, `GET /recovery/returns/summary`, `GET /recovery/returns/:id`, `GET /recovery/returns/material-suggestions`, `GET /recovery/returns/project-materials` (đọc); `POST /recovery/returns` (tạo phiếu thu hồi, **ghi tồn kho kho `RETURNS`**); `PATCH /recovery/returns/:id` (điều chỉnh **tại chỗ**, giữ nguyên số chứng từ, đảo bút toán cũ rồi ghi bút toán mới, ghi `audit_logs` action `RECOVERY_RETURN_UPDATE`); `PATCH /recovery/returns/:id/cancel` (hủy **tại chỗ**, giữ nguyên số chứng từ, đảo bút toán `RETURN`, **giữ lại dòng vật tư** để phiếu vẫn hiện với nhãn "Đã hủy", ghi `audit_logs` action `RECOVERY_RETURN_CANCEL`); gợi ý tái sử dụng ở `GET /ai-report/reuse-suggestions` | Có | Có | | | | UC07, câu 15 |
| `ccdc:manage` | Quản lý công cụ dụng cụ, cấp phát đồng phục | Có | Có | | | | UC08, câu 15 |
| `costing:adjust` | Điều chỉnh giá cuối tháng — GĐ hiện tại: API chỉ-đọc `GET /costing/overview`, `GET /costing/preview` (preview only, không ghi sổ, chờ BA chốt câu 14, 29 + Fast) | | Có | | | | UC10 |
| `supplier-order:view-own` | Xem đơn nhập của chính mình | | | | | Có | UC11 |
| `report:export` | Xuất báo cáo ra Excel | Có | Có | Có | | | UC12, câu 19 |
| `user:manage` | Quản lý tài khoản: tạo, sửa, đổi vai trò, khóa, mở khóa, ngừng sử dụng, kích hoạt lại, duyệt/từ chối yêu cầu quên mật khẩu, **xem lịch sử yêu cầu cấp lại mật khẩu kèm lý do từ chối** (`GET /users/password-reset-requests`, bộ lọc `status` ∈ ALL/PENDING/APPROVED/REJECTED), xem lịch sử đăng nhập, xem và đánh dấu đã đọc cảnh báo an ninh đăng nhập thất bại theo IP (`GET/PATCH /security-alerts`, chỉ Kế toán tổng hợp) | | Có | | | | UC13, câu 20 |
| `ai:use` | Hỏi đáp và gợi ý bằng AI | Có | Có | Có | | | UC14 |

Tổng cộng 22 quyền. Kế toán tổng hợp có toàn bộ quyền của Kế toán kho (Chương 5), triển khai bằng cách gán đủ danh sách quyền trong seed, không làm cơ chế thừa kế vai trò.

Đã loại khỏi ma trận so với bản trước:

| Nội dung | Lý do |
|---|---|
| Quyền xuất dữ liệu sang Asia | Câu 21: hệ thống chạy song song, độc lập với Asia |
| Lập và duyệt yêu cầu nhập bổ sung (`replenishment:*`) | Câu 24: Kế toán tổng hợp không phê duyệt. BPMN TO-BE nhập kho cần được BA chỉnh lại |

## 4. Quy tắc theo phạm vi dữ liệu

Phân quyền theo vai trò chưa đủ cho các trường hợp sau.

| Vai trò | Quy tắc | Nơi thực thi |
|---|---|---|
| Nhà cung cấp | Tài khoản gắn với đúng một đối tượng nhập kho (`partnerId`, tương ứng Mã KH), và mỗi đối tượng chỉ có một tài khoản. Supplier Portal MVP (DESIGN DECISION, đã triển khai 2026-11-18): `GET /supplier-orders` + `GET /supplier-orders/:id`, lọc bắt buộc `supplier.code = user.partnerId`, bỏ qua mọi ID do client gửi (chống IDOR); response chỉ có số CT/ngày/kho/NCC/trạng thái/ghi chú + dòng vật tư (mã/tên/đơn vị/lô/số lượng), KHÔNG giá vốn/tồn nội bộ/kế toán; truy cập đơn NCC khác trả 404 | Tầng truy vấn của module Supplier Portal, bắt buộc, không dựa vào giao diện |
| Bộ phận kinh doanh | DESIGN DECISION (Q27 chưa chốt, đã triển khai 2026-11-18): chỉ xem phiếu xuất đã qua duyệt (`APPROVED`/`CONFIRMED`), ẩn `DRAFT` nội bộ và `CANCELLED`; response đã không trả giá/digest nên không lộ giá vốn. Khi BA chốt Q27 (scope theo hợp đồng phụ trách) thay filter bằng quan hệ hợp đồng cụ thể | Guard + `OutboundApprovalPolicy.salesReadScope()` ở backend |
| Kế toán kho hủy phiếu nháp do mình tạo | DESIGN DECISION (đã triển khai 2026-11-18): `POST /inbound-vouchers/:id/cancel` mở endpoint `inbound:manage`; service kiểm tra `journal:cancel` (KTT hủy mọi DRAFT) hoặc `inbound:manage + createdBy === actor.id` (KHO chỉ hủy DRAFT do mình tạo); chỉ DRAFT chưa ghi sổ, lý do ≥5 ký tự, idempotent khi gọi lặp, ghi `INBOUND_CANCEL` | `InboundVoucherService.cancel()` ở backend (nơi thực thi cuối cùng), FE chỉ ẩn nút theo chủ sở hữu |
| Kế toán tổng hợp hủy phiếu nhập ở mọi trạng thái | DESIGN DECISION 2026-11-18 (đã triển khai, chờ kiểm chứng API thật): KTT (`journal:cancel`) hủy cả DRAFT lẫn CONFIRMED đã ghi sổ — CONFIRMED được đảo tồn bằng bút toán `REVERSE_IN` trong cùng transaction (`INVENTORY_QUERY_POLICY` phải ánh xạ `REVERSE_IN -> OUT`), chuyển `CONFIRMED -> CANCELLED`, lý do ≥5 ký tự, ghi `INBOUND_CANCEL` nên nhật ký/thẻ kho/báo cáo đều hiện vết; hết tồn để đảo thì 409 `INSUFFICIENT_STOCK`; KHO vẫn chỉ tự hủy DRAFT của mình | `InboundVoucherService.cancel()` + `reverseConfirmedPostings()` ở backend, FE mở nút Hủy mọi trạng thái cho KTT |
| Giám đốc | Đọc mở rộng (quyết định vận hành 2026-11-18): xem danh mục (`catalog:view`), nhật ký (`journal:view`), lịch sử (`history:view`), tồn kho/thẻ kho (`stock:view`), quản lý đợt kiểm kê + duyệt chênh lệch (`stocktake:manage`, `stocktake:approve`), duyệt lệnh xuất (`outbound:approve`), xuất báo cáo (`report:export`), dùng AI (`ai:use`); các endpoint ghi khác vẫn 403. Quyết định vận hành 2026-11-28: thêm `outbound:reject` — Giám đốc từ chối được phiếu xuất nháp kèm lý do bắt buộc; hệ thống tự sinh thông báo nội bộ tới chuông của Kế toán tổng hợp + Kế toán kho và ghi nhật ký `OUTBOUND_REJECT` (lọc được ở `/audit-log` bằng bộ lọc "Từ chối"). Quyết định vận hành 2026-11-28 (lần 2): thêm `outbound:confirm` — **Giám đốc xác nhận được phiếu xuất đã duyệt** để tự hoàn tất vòng duyệt + ghi sổ tồn kho, không bắt buộc chờ Kế toán tổng hợp/Kho bấm | Guard phân quyền ở backend + `OutboundVoucherService.reject()` + `InternalNotificationService.notifyOutboundRejected()` + `OutboundVoucherService.confirm()` |

#### Luồng từ chối phiếu xuất — LUÔN thủ công (chốt 2026-11-28)

Từ chối phiếu xuất là hành động **bắt buộc do con người thực hiện**. Hệ thống **không** có bất kỳ đường tự động nào (không scheduler, không `@Cron`/`@Interval`, không job nền). Chuỗi bảo vệ 4 lớp:

| Lớp | Nơi thực thi | Điều kiện bắt buộc |
|---|---|---|
| 1. Quyền | `@RequirePermissions('outbound:reject')` trên `POST /outbound-vouchers/:id/reject` | Chỉ vai trò có quyền này (`DIRECTOR`) |
| 2. Vai trò | `OutboundVoucherService.reject()` — `authorize(actor, 'outbound:reject')` **và** `actor.role !== 'DIRECTOR'` → `denied()` | Phòng trường hợp bảng quyền bị chỉnh tay ngoài ý muốn |
| 3. Trạng thái | `status !== 'DRAFT'` → 409 `OUTBOUND_NOT_DRAFT` | Chỉ phiếu **nháp** mới từ chối được (đã duyệt/ghi sổ thì phải dùng luồng hủy/điều chỉnh) |
| 4. Lý do | `rejectReason` 5..500 ký tự, phải có ký tự không trắng (`class-validator` + kiểm tra lại trong service) | Không có lý do → không được từ chối |

Ngoài ra có khóa lạc quan `version` (đọc kèm `SELECT … FOR UPDATE` trong transaction) để chặn ghi đè khi phiếu đã bị người khác sửa/duyệt trong lúc Giám đốc đang nhập lý do.

**Giao diện bắt buộc:** nút "Từ chối" → modal yêu cầu lý do → chỉ khi lý do hợp lệ mới gọi API. Bấm "Xác nhận từ chối" khi textarea rỗng bị chặn ở FE (hiện lỗi inline, modal **không** đóng, phiếu **không** đổi trạng thái) và ở BE (400 `VALIDATION_ERROR`).

**Ghi chú vận hành:** nếu thấy phiếu tự nhiên ở trạng thái "Đã từ chối" mà không có thao tác bấm → đó là dữ liệu do **script kiểm thử CLI** tạo, không phải hành vi hệ thống. Mọi script CLI ghi dữ liệu tiếng Việt phải ép UTF-8 (`[System.Text.Encoding]::UTF8.GetBytes($json)`), nếu không sẽ ghi thẳng ký tự `?` vào DB (lỗi kí tự trên chuông + nhật ký hoạt động).
| Nhà cung cấp | Không dùng AI, không lọc thêm, không xuất Excel | Guard phân quyền ở backend |

### Phạm vi quyền của Kế toán tổng hợp

Tài liệu BA mô tả Kế toán tổng hợp có "toàn bộ quyền của Kế toán kho" cộng thêm sửa và hủy dòng nhật ký, xem lịch sử, điều chỉnh giá, quản lý tài khoản (Chương 5, mục 5.1.3 và sơ đồ Đăng nhập), cộng thêm duyệt lệnh xuất theo quyết định song duyệt. Ma trận cho Kế toán tổng hợp 20 trên 22 quyền, chỉ không có `supplier-order:view-own` (của Nhà cung cấp) và `outbound:reject` (dành riêng cho Giám đốc). Giám đốc mở rộng đọc + duyệt + từ chối + xác nhận (quyết định vận hành 2026-11-18 và 2026-11-28): `catalog:view`, `journal:view`, `history:view`, `stock:view`, `stocktake:manage`, `stocktake:approve`, `outbound:view`, `outbound:approve`, `outbound:reject`, `outbound:confirm`, `report:export`, `ai:use` — đủ dùng Nhật ký, Tồn kho, Thẻ kho, Danh mục, Duyệt xuất, Xác nhận xuất, Từ chối xuất, Kiểm kê, Báo cáo mà không trắng trang 403.

#### Giám đốc tự XÁC NHẬN phiếu đã duyệt (chốt 2026-11-28)

Trước đây vai trò `DIRECTOR` chỉ có `outbound:approve` + `outbound:reject`. Hệ quả: Giám đốc duyệt phiếu xuất xong, phiếu rơi vào trạng thái `APPROVED` và **phải chờ** Kế toán tổng hợp hoặc Kế toán kho bấm "Xác nhận" thì mới ghi sổ tồn kho — vòng nghiệp vụ bị đứt ở giữa.

Quyết định vận hành: cấp thêm `outbound:confirm` cho `DIRECTOR`. Giám đốc **duyệt và xác nhận độc lập**, giống hệt Kế toán tổng hợp — vẫn cho phép KTT/KHO xác nhận phiếu do Giám đốc duyệt (song duyệt, không loại trừ ai).

| Lớp | Nơi thực thi | Điều kiện bắt buộc |
|---|---|---|
| 1. Quyền | `@RequirePermissions('outbound:confirm')` trên `POST /outbound-vouchers/:id/confirm` | Vai trò có quyền này: KTT, KHO, **Giám đốc** |
| 2. Trạng thái | `status !== 'APPROVED'` → 409 `OUTBOUND_NOT_APPROVED` | Chỉ xác nhận phiếu **đã duyệt** |
| 3. Vết duyệt | `OutboundApprovalPolicy.canConfirm()` — `approvedById` phải là KTT hoặc Giám đốc, có quyền `outbound:approve`, `approvalDigest` phải khớp nội dung hiện tại | Phiếu bị sửa sau khi duyệt → không xác nhận được (409 `APPROVAL_UNVERIFIED`) |
| 4. Idempotent | `status === 'CONFIRMED'` → trả về nguyên trạng thái, **không** ghi sổ tồn kho lần 2 | Xác nhận lặp không tạo giao dịch tồn kho trùng |

**Ghi chú hành vi:** vì `outbound:confirm` là quyền *thực thi*, không phải quyền *xem*, nên Kế toán tổng hợp vẫn xác nhận được phiếu Giám đốc duyệt (không thay đổi luồng cũ), còn Giám đốc giờ có thể tự hoàn tất vòng duyệt của mình.

Quản lý tài khoản (UC13) được hiểu như sau:

| Việc | Được phép | Căn cứ |
|---|---|---|
| Tạo, sửa họ tên, khóa, mở khóa tài khoản | Có | UC13, mục 5.1.3 |
| Đổi vai trò của một tài khoản | Có, có kiểm soát (lý do, xác nhận mật khẩu với vai trò nhạy cảm, không tự đổi, không đổi giữa Nhà cung cấp và vai trò nội bộ) | UC13 "phân quyền", câu 34 |
| Ngừng sử dụng và kích hoạt lại tài khoản | Có | Câu 13, câu 36 |
| Xóa cứng tài khoản | Không | Câu 13: phải lưu vết người thực hiện |
| Sửa quyền của từng vai trò từ giao diện | Không, vai trò cố định bằng seed | Chương 5, mục 5.1.3 |

Rủi ro kiểm soát nội bộ: Kế toán tổng hợp vừa tạo được phiếu xuất vừa gán được vai trò Giám đốc, nên về lý thuyết có thể tự lập người duyệt cho mình. Vì vậy việc gán vai trò Giám đốc và Kế toán tổng hợp được xếp vào nhóm nhạy cảm, cần xác nhận mật khẩu và ghi lý do. Câu 35 hỏi BA có chấp nhận hay cần tách riêng.

## 5. Điểm còn chờ xác nhận

| STT | Nội dung | Câu hỏi |
|---|---|---|
| 1 | Giám đốc duyệt lệnh xuất | Quyết định vận hành 2026-11-18: giữ `outbound:approve` cho cả Kế toán tổng hợp và Giám đốc, được duyệt mọi phiếu nháp kể cả phiếu do chính mình tạo; vết duyệt đầy đủ để truy vết | Đã chốt |
| 2 | Lệnh xuất tự tạo (Kế toán kho, Kế toán tổng hợp) ai duyệt | Kế toán tổng hợp hoặc Giám đốc duyệt mọi phiếu nháp kể cả phiếu do chính mình tạo (quyết định vận hành 2026-11-18) | Đã chốt |
| 3 | Phạm vi Bộ phận kinh doanh xem đơn xuất, có thấy giá không. Bộ phận kỹ thuật và thủ kho có tài khoản không | 27 |
| 4 | Điều chỉnh giá: cách phối hợp với công cụ Fast | 14, 29 |
| 5 | "Phân quyền" trong UC13 chỉ là gán vai trò hay còn chỉnh quyền của từng vai trò. Ma trận giả định chỉ gán vai trò | 34 |
| 6 | Kế toán tổng hợp có được gán vai trò Giám đốc và Kế toán tổng hợp không. Ma trận giả định được, kèm lý do và xác nhận mật khẩu | 35 |
| 7 | Xóa người dùng là xóa hẳn hay ngừng sử dụng. Ma trận giả định ngừng sử dụng | 36 |

Chương 5 (sơ đồ hoạt động Đăng nhập) cần BA chỉnh lại để khớp: bỏ quyền xuất dữ liệu sang Asia của Kế toán kho, thêm vai trò Bộ phận kinh doanh, và giữ quyền duyệt lệnh xuất cho cả Kế toán tổng hợp và Giám đốc theo mô hình song duyệt.

## 6. Đối chiếu mã UC — repo vs outline của tester (2026-11-22)

Trong repo, mã UC chuẩn duy nhất là ở `authorization-matrix.md` §3 (UC01→UC14, không có UC15).
Outline của nhóm tester đang dùng một bảng UC khác (đánh số theo luồng nghiệp vụ),
nên cùng con số nhưng khác tên — **không phải thiếu code**, chỉ lệch cách đánh số:

| Mã UC bên tester | Tên tester gọi | Tương ứng trong repo | Trạng thái code để test |
|---|---|---|---|
| UC07 (tester) | Xem báo cáo cấp phát | UC03 (`outbound:view`) + UC12 (`report:export`) + UC04 (`stock:view`): màn `/outbound` (Danh sách phiếu xuất) + `/reports` (Báo cáo nhập – xuất – tồn, lọc theo công trình/đối tượng ở `/inventory/journal?q=` + `projectCode`) | Đã có, viết test case được ngay |
| UC10 (tester) | Tester báo "không giống" — cần gửi định nghĩa | Trong repo UC10 = `costing:adjust` (điều chỉnh giá cuối tháng, `GET /costing/overview|preview`) | Chờ tester gửi tên UC10 bên họ để map |
| UC11 (tester) | Tester báo "không giống" — cần gửi định nghĩa | Trong repo UC11 = `supplier-order:view-own` (NCC xem đơn mình, `GET /supplier-orders`, `/supplier-portal/orders`) | Chờ tester gửi tên UC11 bên họ để map |
| UC14 (tester) | Gợi ý nhập kho | Một nửa của UC14 (`ai:use`) trong repo — tab 2 `/ai-report`: `GET /ai-report/restock-suggestions` (+ `POST /ai/reports/low-stock`) | Đã có, test được |
| UC15 (tester) | Gợi ý xuất kho | Nửa còn lại của UC14 (`ai:use`) trong repo — tab 3 `/ai-report`: `GET /ai-report/reuse-suggestions` (+ `POST /ai/reports/reusable`) | Đã có, test được (repo gộp cả 2 gợi ý vào 1 UC14, tester tách thành 2 UC) |

Kết luận gửi tester: giữ nguyên code; khi viết TC thì ghi cả 2 mã
(vd "UC14-tester / UC14-repo-tab2", "UC15-tester / UC14-repo-tab3") để không nhầm.
Nhóm dev cần file/bảng UC mà tester đang dùng để map nốt UC10/UC11.

## 7. Ghi chú UC15 (cho nhóm tester)

Danh mục UC của hệ thống kết thúc ở **UC14** (AI Mela). **Không tồn tại UC15** trong BRD/SRS, `authorization-matrix` và seed quyền — nếu outline test case của tester có UC15 thì đó là dòng thừa, xóa hoặc gộp vào UC14. Không code thêm gì cho UC15.
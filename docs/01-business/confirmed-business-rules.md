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

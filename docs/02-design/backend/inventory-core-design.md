# Inventory Core: posting, movement và balance

> 2026-11-24 (BA): frontend gộp nhật ký thành 1 trang duy nhất `Nhật Ký Nhập - Xuất`
> (`/inventory/journal`); 2 route cũ `/inventory/journal-in` và `/inventory/journal-out`
> chỉ còn là redirect tương thích. Không đổi API/BE/số liệu trong tài liệu này.

## Contract

`backend/src/modules/inventory-core/interfaces/inventory-posting.interface.ts` là contract dùng chung cho inbound, outbound và return:

- `postInbound(tx, input)`: ghi tăng kho.
- `postOutbound(tx, input)`: ghi giảm kho; từ chối nếu tồn không đủ.
- `postReturn(tx, input)`: ghi tăng kho từ nguồn trả hàng.
- `getBalance(tx, dimension)` và `assertAvailable(tx, dimension, quantity)`: đọc tồn và kiểm tra khả dụng.

Input bao gồm `sourceType`, `sourceId`, `warehouseId`, ngày giao dịch, actor, công trình và các dòng `materialId`, `lotId`, số lượng decimal dưới dạng chuỗi. ID hoặc mã kho/vật tư/lô/công trình được resolve ở backend. `lineKey` nên là ID dòng chứng từ ổn định; nếu module chưa có ID dòng, Core dùng vị trí dòng trong chứng từ đã khóa.

## Transaction flow

1. Module chứng từ mở transaction và khóa chứng từ/version.
2. Module kiểm tra quyền và catalog trước khi gọi Core.
3. Core xác thực kho, actor, vật tư, lô, công trình và số lượng; lấy advisory transaction lock theo nguồn để serialize lần xác nhận trùng.
4. Core kiểm tra nguồn đã ghi trước đó. Cùng payload là replay idempotent; payload khác trả `409 INVENTORY_SOURCE_ALREADY_POSTED`.
5. Core ghi movement và cập nhật balance trong transaction truyền vào. Outbound dùng conditional SQL update để không thể đưa tồn xuống âm kể cả khi hai phiếu xuất chạy đồng thời.
6. Module chứng từ đánh dấu confirmed và ghi audit trong chính transaction đó. Lỗi bất kỳ làm toàn bộ thao tác rollback.

Core không tự mở transaction/commit. Không chuyển decimal qua `Number`. `InventoryTransaction.transactionType` dùng `IN`, `OUT` hoặc `RETURN`; bảng lưu `sourceType/sourceId/sourceLineKey` và unique index chống duplicate line. `Inventory.batchKey` dùng chuỗi rỗng cho dòng không có lô để unique key áp dụng được cả khi `batchId` null.

## Adapter của module

Repository phải truyền `InventoryTransactionContext` với `context` là Prisma transaction client. Adapter module lấy `InventoryCoreService` từ `InventoryCoreModule` và chỉ map DTO sang posting input; không tự cập nhật `inventories` hoặc `inventory_transactions`.

Inbound voucher có `warehouseId` bắt buộc. Outbound cũng phải xác định kho; không dùng kho mặc định ngầm. Nhóm nghiệp vụ cần chốt warehouse selection/authorization trước khi endpoint production được bật.

Giá vốn/đơn giá chưa thuộc phạm vi đã xác nhận; Core hiện ghi `unitPrice` và `totalAmount` bằng 0. Không dùng các trường này làm báo cáo tài chính cho đến khi có rule giá từ BA/Fast.

## Migration

Migration `20261104000000_inventory_core_posting` backfill khóa nguồn cho movement cũ, thêm unique source-line key và chuẩn hóa các dòng tồn không lô. Nếu dữ liệu tồn có nhiều dòng cùng kho/vật tư/lô null, migration cộng các số dư/counters vào một dòng giữ lại trước khi tạo unique key.

## Tích hợp còn phụ thuộc

- Inbound repository adapter thật phải lưu `warehouseId` và thực hiện khóa/transaction PostgreSQL.
- Outbound voucher module cần gọi `postOutbound` sau khi được duyệt theo nghiệp vụ.
- Warehouse scope trong permission chưa được mô hình hóa; khi nhiều kho có quyền tách biệt, phải kiểm tra quyền kho trước khi post.
- PostgreSQL concurrency/integration verification, migration rehearsal trên bản sao dữ liệu và CI là điều kiện trước khi bật production.

## Giai đoạn 2: sửa và hủy phiếu xuất (P0.1)

`goods_issue_notes.version` là khóa lạc quan cho vòng đời phiếu xuất:

| Thao tác | Điều kiện | Khi từ chối |
|----------|-----------|------------|
| `PUT /outbound-vouchers/:id` | `status = DRAFT` và `version` khớp phiên bản client đọc | `OUTBOUND_NOT_DRAFT` (đã duyệt) · `OUTBOUND_CHANGED` (đã bị sửa) |
| `POST /outbound-vouchers/:id/cancel` | `status ∈ {DRAFT, APPROVED}` và chưa có movement `OUTBOUND_VOUCHER` | `OUTBOUND_ALREADY_POSTED` (đã ghi sổ) · `OUTBOUND_CHANGED` |

Quy tắc bất di bất dịch:

- Phiếu đã `CONFIRMED` **không hủy trực tiếp** — đã làm thay đổi tồn, phải qua phiếu điều chỉnh/nhập lại.
- Lý do hủy bắt buộc (≥ 5 ký tự) và lưu vào `cancelReason`.
- `version` tăng 1 ở **mọi** lần đổi trạng thái (sửa, hủy, duyệt, xác nhận) để client luôn biết mình đang xem phiên bản nào.
- Dòng phiếu được khoá `SELECT ... FOR UPDATE` xuyên suốt transaction.

Số phiếu sinh ở server từ sequence PostgreSQL `next_goods_issue_number()` (`PX` + năm + 6 chữ số), không do client khai báo, để bảo đảm duy nhất kể cả khi tạo đồng thời.


## Nhật ký nhập – xuất GĐ2: nối API thật `GET /api/v1/inventory-journals`

- Frontend `InventoryJournalPage.tsx` gọi `journalApi.ts` tới `GET /api/v1/inventory-journals` khi tài khoản có `journal:view`.
- Tham số gửi lên: `from`, `to`, `warehouseCode`, `materialCode`, `lotCode`, `projectCode`, `stockType`, `operationType`, `page`, `pageSize` (20 dòng/trang).
- Backend chỉ trả dòng đã ghi sổ (`status = POSTED`), sắp xếp theo ngày chứng từ và `sequence`, phân trang ở service.
- Khi API lỗi 503/403/401 hoặc chưa cấu hình `INVENTORY_QUERY_POLICY`, giao diện tự rơi về dữ liệu mẫu và hiện cảnh báo tiếng Việt, không chặn thao tác lọc.
- Bộ lọc trên giao diện luôn giữ mọi lựa chọn ở trạng thái chọn được (kể cả khi rơi về dữ liệu mẫu): không disable option theo dữ liệu mẫu, để con trỏ chuột luôn đi qua hết danh sách. Mỗi lựa chọn hiển thị kèm số dòng sẽ khớp để người dùng biết trước khi chọn; số đếm tính theo dữ liệu mẫu, khi có nguồn thật thì số 0 được hiển thị cho lựa chọn chưa có phát sinh.
- Khi bộ lọc không khớp dòng nào, bảng hiển thị thông báo nêu rõ tiêu chí đang lọc thay vì để trống im lặng.
- Nút `Xóa lọc` hiển thị trạng thái nổi bật (nền đỏ) khi đang có ít nhất một tiêu chí lọc, và trở về nền trắng khi không còn tiêu chí nào.
- Cột trạng thái: dữ liệu trực tiếp hiện `Đã ghi sổ`; dữ liệu mẫu hiện `—`. Chi tiết dòng trực tiếp hiện `performedById` rút gọn, `lotCode`, `partnerCode`, `spctCode` từ nguồn sổ cái.
- Song duyệt lệnh xuất (GĐ1–GĐ2): cả `GENERAL_ACCOUNTANT` và `DIRECTOR` đều có `outbound:approve`; người duyệt phải khác người tạo (`doc.createdById !== actor.id`).

# Đặc tả API — Phiếu xuất kho và Thông báo nội bộ

Trạng thái: Đặc tả hiện hành, cập nhật 2026-11-28 (Giai đoạn 2 — P0.1: Giám đốc từ chối & xác nhận phiếu xuất). Tiền tố chung `/api/v1`. Định dạng lỗi dùng chung với [auth-api.md](./auth-api.md).

## 1. Định dạng lỗi

```json
{
  "statusCode": 409,
  "code": "OUTBOUND_NOT_DRAFT",
  "message": "Phiếu không còn ở trạng thái nháp"
}
```

| Mã HTTP | `code` | Khi nào |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Thiếu hoặc sai định dạng dữ liệu (kể cả lý do từ chối ngắn hơn 5 ký tự) |
| 401 | `TOKEN_EXPIRED`, `TOKEN_INVALID` | Access token hết hạn hoặc không hợp lệ |
| 403 | `FORBIDDEN` | Không đủ quyền (`@RequirePermissions`) hoặc sai vai trò |
| 404 | `OUTBOUND_NOT_FOUND` | Không tìm thấy phiếu xuất |
| 409 | `OUTBOUND_NOT_DRAFT` | Phiếu không còn ở trạng thái `DRAFT` (đã duyệt / đã ghi sổ / đã hủy) |
| 409 | `OUTBOUND_NOT_APPROVED` | Xác nhận phiếu chưa được duyệt |
| 409 | `APPROVAL_UNVERIFIED` | Vết duyệt không còn khớp nội dung phiếu (phiếu bị sửa sau khi duyệt) |
| 409 | `APPROVAL_CONTEXT_MISSING` | Thiếu ngữ cảnh duyệt: người nhận đang hoạt động, ngày chứng từ, công trình có hợp đồng |
| 409 | `OUTBOUND_CHANGED` | Phiếu đã bị người khác sửa (khóa lạc quan `version` không khớp) |
| 409 | `INVALID_REJECT_REASON` | Lý do từ chối không hợp lệ |
| 409 | `INSUFFICIENT_STOCK` | Không đủ tồn kho để ghi sổ |
| 409 | `TRANSACTION_CONFLICT` | Xung đột giao dịch khi ghi sổ tồn kho |

## 2. Quyền truy cập

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /outbound-vouchers` | `outbound:view` | Bộ phận kinh doanh chỉ thấy phiếu đã qua duyệt |
| `POST /outbound-vouchers` | `outbound:create` | Tạo phiếu nháp |
| `PUT /outbound-vouchers/:id` | `outbound:create` | Chỉ sửa được phiếu `DRAFT` |
| `POST /outbound-vouchers/:id/approve` | `outbound:approve` | Kế toán tổng hợp **hoặc** Giám đốc |
| `POST /outbound-vouchers/:id/reject` | `outbound:reject` | **Chỉ Giám đốc** (service kiểm tra lại `actor.role === 'DIRECTOR'`) |
| `POST /outbound-vouchers/:id/confirm` | `outbound:confirm` | Kế toán tổng hợp, Kế toán kho **hoặc Giám đốc** |
| `POST /outbound-vouchers/:id/cancel` | `outbound:create` | Hủy phiếu chưa ghi sổ |
| `GET /internal-notifications` | `outbound:view` | Chỉ trả thông báo **dành cho tài khoản đang gọi** |
| `PATCH /internal-notifications/:id/read` | `outbound:view` | Chỉ đánh dấu được thông báo của mình |
| `PATCH /internal-notifications/read-all` | `outbound:view` | Đánh dấu toàn bộ thông báo của mình |

## 3. Vòng đời phiếu xuất

```
DRAFT ──approve──▶ APPROVED ──confirm──▶ CONFIRMED
   │
   ├──reject (Giám đốc, có lý do)──▶ REJECTED
   │
   └──cancel──▶ CANCELLED
```

| Trạng thái | Ý nghĩa | Ai được chuyển sang |
|---|---|---|
| `DRAFT` | Phiếu nháp, chưa ghi sổ tồn kho | — |
| `APPROVED` | Đã được duyệt, chờ ghi sổ tồn kho | KTT / Giám đốc (`outbound:approve`) |
| `CONFIRMED` | Đã ghi sổ tồn kho | KTT / KHO / Giám đốc (`outbound:confirm`) |
| `REJECTED` | Giám đốc đã từ chối kèm lý do | Chỉ Giám đốc (`outbound:reject`) |
| `CANCELLED` | Đã hủy | Người tạo hoặc KTT (`outbound:create`) |

## 4. POST /outbound-vouchers/:id/approve

Duyệt phiếu nháp. Quyền: `outbound:approve` (Kế toán tổng hợp hoặc Giám đốc).

Request: không có body.

Response 200:
```json
{
  "id": "3c0e5926-a39a-42a6-9388-86f5752ae0d1",
  "documentNumber": "PX2026000031",
  "status": "APPROVED",
  "version": 2,
  "approvedById": "98dd3602-101e-4ace-be4a-13406043abd4",
  "approvedAt": "2026-11-28T02:34:48.000Z"
}
```

**Idempotent (chốt 2026-11-28):** nếu phiếu đã ở `APPROVED` **và do chính người gọi duyệt**, API trả về **nguyên trạng thái hiện tại** (HTTP 200) thay vì lỗi `409 OUTBOUND_NOT_DRAFT`. Hệ quả:

- Bấm "Duyệt" hai lần **không** báo lỗi và **không** ghi thêm vết duyệt trong nhật ký hoạt động.
- `version` **không** tăng ở lần gọi lặp.
- Phiếu đã `APPROVED` nhưng do **người khác** duyệt → vẫn `409 OUTBOUND_NOT_DRAFT` (giữ nguyên luồng song duyệt).

Lỗi: 400, 401, 403, 404, 409 (`OUTBOUND_NOT_DRAFT`, `APPROVAL_CONTEXT_MISSING`).

## 5. POST /outbound-vouchers/:id/reject

Giám đốc từ chối phiếu nháp kèm lý do bắt buộc. Quyền: `outbound:reject` (chỉ Giám đốc).

Request:
```json
{
  "rejectReason": "Số lượng xuất vượt quá biên bản kiểm kê, đề nghị đối chiếu lại trước khi ghi sổ",
  "version": 1
}
```

| Trường | Ràng buộc | Ý nghĩa |
|---|---|---|
| `rejectReason` | Chuỗi, 5..500 ký tự, phải có ký tự không trắng | Lý do từ chối; bắt buộc |
| `version` | Số nguyên ≥ 1 | Khóa lạc quan — chặn ghi đè khi phiếu đã bị người khác sửa |

Response 200: giống hình dạng `OutboundVoucherResponseDto`, với `status = "REJECTED"` và `rejectedReason` chứa lý do.

**Hiệu ứng phụ (cùng transaction):**

1. `goods_issue_notes.status = 'REJECTED'`, ghi `rejected_reason`.
2. Ghi nhật ký hoạt động `OUTBOUND_REJECT` (hiển thị ở `/audit-log`, lọc được bằng bộ lọc "Từ chối").
3. Sinh **2** bản ghi `internal_notifications` (`type = 'OUTBOUND_REJECTED'`) — một cho `recipientRole = 'GENERAL_ACCOUNTANT'`, một cho `recipientRole = 'WAREHOUSE_ACCOUNTANT'` — nên chuông của Kế toán tổng hợp và Kế toán kho hiện lý do từ chối.

Lỗi: 400 (`VALIDATION_ERROR`), 401, 403, 404, 409 (`OUTBOUND_NOT_DRAFT`, `OUTBOUND_CHANGED`, `INVALID_REJECT_REASON`).

## 6. POST /outbound-vouchers/:id/confirm

Xác nhận phiếu đã duyệt → ghi sổ tồn kho. Quyền: `outbound:confirm` (KTT, KHO **hoặc Giám đốc**).

Request: không có body.

Response 200: `OutboundVoucherResponseDto` với `status = "CONFIRMED"` và `version` tăng 1.

**Điều kiện bắt buộc:**

1. `status === 'APPROVED'` — nếu không → `409 OUTBOUND_NOT_APPROVED`.
2. `OutboundApprovalPolicy.canConfirm()` — `approvedById` phải là KTT hoặc Giám đốc có `outbound:approve`, và `approvalDigest` phải khớp nội dung hiện tại của phiếu — nếu không → `409 APPROVAL_UNVERIFIED`.
3. Đủ tồn kho — nếu không → `409 INSUFFICIENT_STOCK`.

**Idempotent (chốt 2026-11-28):** nếu phiếu đã ở `CONFIRMED`, API trả về **nguyên trạng thái hiện tại** (HTTP 200) và **không** ghi sổ tồn kho lần 2. `version` không tăng ở lần gọi lặp.

**Quyết định vận hành 2026-11-28 — Giám đốc tự xác nhận:** trước đây vai trò `DIRECTOR` chỉ có `outbound:approve` + `outbound:reject`, nên phiếu Giám đốc duyệt phải **chờ** KTT/KHO bấm "Xác nhận" mới ghi sổ tồn kho. Nay `outbound:confirm` được cấp thêm cho `DIRECTOR` → Giám đốc **duyệt và xác nhận độc lập**, giống hệt Kế toán tổng hợp. KTT/KHO **vẫn** xác nhận được phiếu do Giám đốc duyệt (song duyệt, không loại trừ ai) → luồng cũ không thay đổi.

## 7. GET /internal-notifications

Danh sách thông báo nội bộ **dành cho tài khoản đang gọi** (chuông thông báo). Quyền: `outbound:view`.

Query:

| Tham số | Kiểu | Mặc định | Ý nghĩa |
|---|---|---|---|
| `status` | chuỗi | — | `UNREAD` hoặc `READ`; bỏ trống = tất cả |
| `page` | số | 1 | Số trang (≥ 1) |
| `pageSize` | số | 20 | Số bản ghi mỗi trang (1..100) |

Response 200:
```json
{
  "total": 3,
  "unreadCount": 2,
  "page": 1,
  "pageSize": 20,
  "items": [
    {
      "id": "b1c2...",
      "type": "OUTBOUND_REJECTED",
      "title": "Phiếu xuất PX2026000031 bị Giám đốc từ chối",
      "body": "Lý do từ chối: Số lượng xuất vượt quá biên bản kiểm kê, đề nghị đối chiếu lại trước khi ghi sổ",
      "entity": "outbound-voucher",
      "entityId": "3c0e5926-a39a-42a6-9388-86f5752ae0d1",
      "reason": "Số lượng xuất vượt quá biên bản kiểm kê, đề nghị đối chiếu lại trước khi ghi sổ",
      "actorId": "98dd3602-101e-4ace-be4a-13406043abd4",
      "status": "UNREAD",
      "createdAt": "2026-11-28T02:34:48.000Z"
    }
  ]
}
```

**Quy tắc phạm vi nhận (bắt buộc):** mọi truy vấn đều gắn điều kiện `recipientId = <id của tôi> HOẶC recipientRole = <vai trò của tôi>`. `actorId` (người gây ra thông báo) **không** nằm trong điều kiện nhận → Giám đốc không tự thấy thông báo do chính mình tạo.

Lỗi: 401, 403.

## 8. PATCH /internal-notifications/:id/read

Đánh dấu **một** thông báo của mình là đã đọc. Quyền: `outbound:view`.

Response 200:
```json
{ "updated": 1 }
```

`updated = 0` nghĩa là thông báo không tồn tại **hoặc** không thuộc về tài khoản đang gọi (không phân biệt, tránh lộ tồn tại của thông báo người khác).

Lỗi: 401, 403.

## 9. PATCH /internal-notifications/read-all

Đánh dấu **toàn bộ** thông báo chưa đọc của mình là đã đọc. Quyền: `outbound:view`.

Response 200:
```json
{ "updated": 2 }
```

Lỗi: 401, 403.

## 10. Mô hình realtime

Hệ thống **không** dùng WebSocket/SSE. Mô hình đang chạy:

| Kênh | Chu kỳ | Mục đích |
|---|---|---|
| Chuông `NotificationBell` poll `GET /internal-notifications` | 10s | Hiện lý do từ chối trên chuông KTT + KHO |
| Chuông cảnh báo an ninh / quên mật khẩu | 10s | Chuông nhớ mật khẩu, cảnh báo đăng nhập |
| Danh sách `/outbound` | 15s | Phiếu mới của KTT hiện trên máy Giám đốc trong ≤ 15s |
| `BroadcastChannel('inventory-changed')` | tức thì | Cùng máy, nhiều tab → cập nhật ngay, không phải chờ chu kỳ poll |

Chi tiết cơ chế chống "giao diện rung/dựt" (debounce, so sánh nội dung trước khi `setState`) xem [inventory-core-design.md](../backend/inventory-core-design.md).

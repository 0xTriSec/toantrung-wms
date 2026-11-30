# Đặc tả API — Phiếu thu hồi vật tư công trình

Trạng thái: Đặc tả hiện hành, cập nhật 2026-11-30 (BA 2026-11-29 lần 6: điều chỉnh phiếu thu hồi **sửa tại chỗ, giữ nguyên số chứng từ**). Tiền tố chung `/api/v1`. Định dạng lỗi dùng chung với [auth-api.md](./auth-api.md).

Nguyên tắc nghiệp vụ cốt lõi: **vật tư thu hồi đến từ CÔNG TRÌNH, không phải từ nhà cung cấp** → phiếu thu hồi **không có** `supplierId`, **bắt buộc có** `projectId` (Mã SPCT), và kho nhận phải là kho thu hồi (`warehouse_type = 'RETURNS'`).

## 1. Danh mục endpoint

| Method | Path | Mô tả | Quyền |
|---|---|---|---|
| `GET` | `/recovery/returns` | Danh sách phiếu thu hồi (phân trang + lọc) | `recovery:manage` |
| `GET` | `/recovery/returns/summary` | Tổng quan phiếu thu hồi (tổng + theo trạng thái + 5 phiếu mới) | `recovery:manage` |
| `GET` | `/recovery/returns/material-suggestions` | Gợi ý vật tư có thể thu hồi (theo kho/từ khóa) | `recovery:manage` |
| `GET` | `/recovery/returns/project-materials` | Gợi ý vật tư thu hồi **theo một công trình** (kèm số lượng còn thu hồi được) | `recovery:manage` |
| `GET` | `/recovery/returns/:id` | Chi tiết một phiếu thu hồi | `recovery:manage` |
| `POST` | `/recovery/returns` | Tạo phiếu thu hồi (ghi tồn kho thu hồi) | `recovery:manage` |
| `PATCH` | `/recovery/returns/:id` | **Điều chỉnh phiếu thu hồi — sửa tại chỗ, giữ nguyên số chứng từ** | `recovery:manage` |

Tất cả endpoint đều yêu cầu `Authorization: Bearer <accessToken>`.

> ⚠ **Thứ tự khai báo route (BE)**: `returns/summary`, `returns/material-suggestions`, `returns/project-materials` PHẢI khai báo **trước** `returns/:id`, nếu không NestJS sẽ khớp các route tĩnh này vào `:id` và trả `400` (ParseUUIDPipe).

## 2. Định dạng lỗi

```json
{
  "statusCode": 409,
  "code": "RECOVERY_RETURN_CANCELLED",
  "message": "Phiếu thu hồi đã hủy, không thể điều chỉnh"
}
```

| Mã HTTP | `code` | Khi nào |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Thiếu/sai định dạng dữ liệu (kể cả `quantity` không phải số > 0, `materialCondition` ngoài `usable\|repair\|discard`) |
| 401 | `TOKEN_EXPIRED`, `TOKEN_INVALID` | Access token hết hạn hoặc không hợp lệ |
| 403 | `FORBIDDEN` | Không đủ quyền `recovery:manage` |
| 404 | `NOT_FOUND` | Không tìm thấy phiếu thu hồi |
| 400 | `RECOVERY_RETURN_CANCELLED` | Phiếu đã `CANCELLED` → không thể điều chỉnh |
| 409 | `INVENTORY_UPDATE_FAILED` | Không thể đảo/ghi bút toán tồn kho để điều chỉnh (phiếu thu hồi bị hỏng dữ liệu) |

## 3. Vòng đời phiếu thu hồi

```
PENDING_PROCESSING ──(điều chỉnh)──▶ PENDING_PROCESSING   (giữ nguyên số chứng từ)
        │
        └──cancel──▶ CANCELLED
```

| Trạng thái | Nhãn hiển thị ở UI | Ý nghĩa |
|---|---|---|
| `PENDING_PROCESSING` | **Thu hồi** | Phiếu đã ghi tồn kho thu hồi, đang hiệu lực |
| `CANCELLED` | Đã hủy | Phiếu bị hủy, không còn hiệu lực, **không điều chỉnh được** |

> Quy ước đồng bộ UI: nhãn hiển thị là **"Thu hồi"** (không phải "Thu hồi Mới"), dùng chung cho `/inbound-voucher`, `/inventory/journal` và `/audit-log` để kế toán đối chiếu được cùng một phiếu trên mọi trang.

## 4. `POST /recovery/returns` — Tạo phiếu thu hồi

### Body

| Field | Kiểu | Bắt buộc | Ràng buộc | Mô tả |
|---|---|---|---|---|
| `returnNumber` | string | không | ≤ 50 ký tự | Số phiếu thu hồi (do người dùng nhập) |
| `warehouseId` | string | **có** | ≤ 128 ký tự | Mã kho; phải là kho `warehouse_type = 'RETURNS'` |
| `returnDate` | string | **có** | `YYYY-MM-DD` | Ngày chứng từ (nghiệp vụ) |
| `projectId` | string | **có** | ≤ 128 ký tự | Mã công trình (Mã SPCT) — bắt buộc để truy vết vật tư thu hồi |
| `note` | string | không | ≤ 2000 ký tự | Diễn giải |
| `lines` | array | **có** | 1–200 phần tử | Danh sách vật tư thu hồi |

### Dòng vật tư (`lines[]`)

| Field | Kiểu | Bắt buộc | Ràng buộc | Mô tả |
|---|---|---|---|---|
| `materialCode` | string | **có** | ≤ 128 ký tự | Mã vật tư |
| `lotCode` | string | không | ≤ 100 ký tự | Mã lô |
| `quantity` | string | **có** | `Decimal(18,3)`, > 0 | Số lượng thu hồi (chuỗi, không phải số) |
| `materialCondition` | string | không | `usable` \| `repair` \| `discard` | Tình trạng vật tư thu hồi |
| `note` | string | không | ≤ 500 ký tự | Ghi chú dòng |

### Ví dụ

```json
{
  "returnNumber": "TH2026000001",
  "warehouseId": "THUHOI",
  "returnDate": "2026-11-29",
  "projectId": "CT_DEMO_001",
  "note": "Thu hồi vật tư sau khi hoàn thành hạng mục",
  "lines": [
    { "materialCode": "R_Q2HI_DEMO", "quantity": "10", "materialCondition": "usable" }
  ]
}
```

### Ảnh hưởng tồn kho

Phiếu thu hồi ghi tồn kho **trực tiếp** vào kho `RETURNS`: tăng `inventories.total_imported` và `inventories.closing_stock` theo cặp `warehouse_id` + `material_code` + `batch_key`, kèm `inventory_transactions` có `transaction_type = 'RETURN'`, `source_type = 'MATERIAL_RETURN'`.

## 5. `PATCH /recovery/returns/:id` — Điều chỉnh phiếu thu hồi (endpoint mới)

### Vì sao không lập phiếu mới

Số chứng từ là **định danh nghiệp vụ** của chứng từ đã ghi sổ. Lập phiếu điều chỉnh mới (nguyên tắc "bút toán đỏ") làm bảng kê lệch với sổ cái và khiến kế toán không xác định được phiếu nào còn hiệu lực. Vì vậy điều chỉnh **sửa tại chỗ** phiếu gốc:

- giữ nguyên `returnNumber` (`TH12345` không đổi, không sinh `TH12346`/`TH12347`);
- **đảo bút toán tồn kho cũ** rồi ghi lại bút toán mới → sổ cái luôn khớp;
- ghi `audit_logs` action `RECOVERY_RETURN_UPDATE` → hiển thị ở `/audit-log`.

### Body

| Field | Kiểu | Bắt buộc | Ràng buộc | Mô tả |
|---|---|---|---|---|
| `returnDate` | string | không | `YYYY-MM-DD` | Ngày chứng từ; **mặc định giữ nguyên** ngày của phiếu gốc |
| `warehouseId` | string | không | ≤ 128 ký tự | Kho nhận; phải là kho `RETURNS` |
| `projectId` | string | không | ≤ 128 ký tự | Mã công trình |
| `note` | string | không | ≤ 2000 ký tự | Diễn giải |
| `lines` | array | **có** | 1–200 phần tử | Danh sách vật tư **sau khi** điều chỉnh (thay thế toàn bộ dòng cũ) |

> ⚠ Body **cố ý không có** `returnNumber`. Việc đổi số chứng từ qua API bị chặn ở tầng DTO — số chứng từ chỉ có thể đổi bằng thao tác hủy + lập phiếu mới.

### Ví dụ

```json
{
  "returnDate": "2026-11-29",
  "warehouseId": "THUHOI",
  "projectId": "CT_DEMO_001",
  "note": "Điều chỉnh số lượng sau kiểm kê thực tế",
  "lines": [
    { "materialCode": "R_Q2HI_DEMO", "quantity": "18", "materialCondition": "usable" }
  ]
}
```

### Cơ chế xử lý (atomic — 1 transaction)

1. Kiểm tra phiếu tồn tại và `status !== 'CANCELLED'` → nếu hủy: `400 RECOVERY_RETURN_CANCELLED`.
2. **Đảo bút toán cũ**: `UPDATE inventories SET total_imported = total_imported − qty, closing_stock = closing_stock − qty` theo đúng cặp kho / vật tư / lô của các bút toán `RETURN` → nếu không dòng nào được cập nhật: `409 INVENTORY_UPDATE_FAILED`.
3. Xoá `inventory_transactions` cũ (`source_type = 'MATERIAL_RETURN'`, `source_id = id`) và `material_return_details` cũ.
4. `material_return.update` — **giữ nguyên `return_number`**.
5. Ghi lại `material_return_details` theo `lines` mới.
6. **Ghi bút toán mới** qua `inventoryCore.postReturn` (tăng `total_imported` + `closing_stock`).
7. Ghi `audit_logs` action **`RECOVERY_RETURN_UPDATE`** với `before` / `after` (kèm `lines[]` số lượng từng dòng).

Toàn bộ 7 bước nằm trong **một** `prisma.$transaction` → không có trạng thái nửa vời giữa sổ cái và bảng kê.

### Response

Trả về `RecoveryReturnResponseDto` — **cùng shape** với `POST` và `GET`:

```json
{
  "id": "bcad1c0f-....",
  "returnNumber": "TH12345",
  "returnDate": "2026-11-29",
  "status": "PENDING_PROCESSING",
  "warehouseCode": "THUHOI",
  "warehouseName": "Kho Thu Hồi",
  "projectCode": "CT_UTH_Led",
  "projectName": "Công trình LED",
  "createdAt": "2026-11-30T02:10:00.000Z",
  "lines": [
    {
      "materialCode": "CABINET",
      "materialName": "Tủ cabinet",
      "unit": "cái",
      "lotCode": "LOT-A",
      "quantity": "18",
      "materialCondition": "usable"
    }
  ]
}
```

## 6. `GET /recovery/returns` — Danh sách

### Query

| Field | Kiểu | Mô tả |
|---|---|---|
| `page` | number | Trang, mặc định `1` (1–1 000 000) |
| `pageSize` | number | Số bản ghi/trang, mặc định `20` (1–100) |
| `status` | string | Lọc theo trạng thái phiếu thu hồi |
| `warehouseCode` | string | Lọc theo mã kho thu hồi |
| `q` | string | Tìm theo số phiếu thu hồi |

Response: `{ items: RecoveryReturnResponseDto[], total, page, pageSize }`.

> `createdAt` là **field bổ sung** (ISO-8601), lấy từ `audit_logs` vì bảng `material_returns` không có cột `created_at`. Field này cho phép FE sắp xếp "mới nhất luôn ở trên" theo **thời điểm tạo** thay vì theo số phiếu (số phiếu không theo thứ tự tạo). Mọi field cũ giữ nguyên → client cũ vẫn chạy.

## 7. `GET /recovery/returns/summary` — Tổng quan

```json
{
  "total": 4,
  "byStatus": [{ "status": "PENDING_PROCESSING", "count": 4 }],
  "recent": [ /* 5 phiếu mới nhất, cùng shape RecoveryReturnResponseDto */ ]
}
```

## 8. `GET /recovery/returns/material-suggestions` — Gợi ý vật tư (chung)

Query: `projectId` (tuỳ chọn), `q` (tìm theo mã/tên vật tư, tuỳ chọn).

```json
[
  {
    "materialCode": "R_Q2HI_DEMO",
    "materialName": "Ray quang hình",
    "unit": "cái",
    "warehouseCode": "THUHOI",
    "availableQuantity": "5",
    "suggestedCondition": "usable",
    "projectCode": "CT_DEMO_001",
    "projectName": "Công trình demo"
  }
]
```

## 9. `GET /recovery/returns/project-materials` — Gợi ý vật tư theo công trình

Query: `projectId` (**bắt buộc**).

Nguồn sự thật: vật tư đã **xuất** cho công trình (để thu hồi lại) và vật tư đã **nhập** cho công trình. Kèm số lượng còn thu hồi được = `issuedQuantity − returnedQuantity`, để kế toán không phải tự tính tay.

```json
[
  {
    "materialCode": "R_Q2HI_DEMO",
    "materialName": "Ray quang hình",
    "unit": "cái",
    "issuedQuantity": "100",
    "returnedQuantity": "30",
    "recoverableQuantity": "70",
    "availableQuantity": "5",
    "suggestedCondition": "usable",
    "suggestedLotCode": "LO-ABC-01"
  }
]
```

## 10. Nhật ký hoạt động (`/audit-log`)

Điều chỉnh phiếu thu hồi ghi vào `audit_logs` với `action = 'RECOVERY_RETURN_UPDATE'`, `entity = 'recovery-return'`, `entity_id = <material_returns.id>`.

| Trường audit | Giá trị |
|---|---|
| `action` | `RECOVERY_RETURN_UPDATE` |
| `entity` | `recovery-return` |
| `entity_id` | id phiếu thu hồi |
| `before` / `after` | Snapshot phiếu, **kèm `lines[]` số lượng** |
| `entity_number` | Số phiếu gốc (`TH12345`) |

Hiển thị ở `/audit-log`:

| Cột | Giá trị |
|---|---|
| Hành động | **Điều chỉnh** |
| Đối tượng | **Phiếu thu hồi** |
| Mã tham chiếu | Số phiếu gốc (`TH12345`) |
| Giá trị cũ / Giá trị mới | **So sánh SỐ LƯỢNG từng dòng** (ví dụ `CABINET: 15` → `CABINET: 18`) |

> Vì phiếu thu hồi giữ nguyên trạng thái `PENDING_PROCESSING` khi điều chỉnh, so sánh trạng thái sẽ ra "Thu hồi" ở cả hai bên → vô nghĩa. Vì vậy UI phải so **số lượng từng dòng vật tư**.

Bộ lọc: `/audit-log` có thêm lựa chọn **"Điều chỉnh phiếu thu hồi"** → ánh xạ tới `action = 'RECOVERY_RETURN_UPDATE'`.

## 11. Liên kết

- Nghiệp vụ đã chốt: [../01-business/confirmed-business-rules.md](../01-business/confirmed-business-rules.md) (mục "Điều chỉnh PHIẾU THU HỒI — SỬA TẠI CHỖ, GIỮ SỐ CHỨNG TỪ", BA 2026-11-29 lần 6).
- Ma trận quyền: [../authorization-matrix.md](../authorization-matrix.md) (`recovery:manage`).
- Thiết kế sổ cái tồn kho: [../backend/inventory-core-design.md](../backend/inventory-core-design.md).

### `PATCH /api/v1/recovery/returns/:id/cancel` — hủy phiếu thu hồi (BA 2026-11-30)

Quyền: `recovery:manage`. Body: `{ "reason"?: string }` (tối đa 500 ký tự).

Hủy **tại chỗ**, giữ nguyên `returnNumber`. Trong **một transaction**:

1. Đảo bút toán `RETURN`: trừ `closing_stock` và `total_imported` tại đúng kho/vật tư/lô.
2. Xoá `inventory_transactions` (`sourceType=MATERIAL_RETURN`, `sourceId=id`). **GIỮ LẠI `material_return_details`** — dòng vật tư là lịch sử đối chiếu; nếu xoá, `GET /recovery/returns` trả `lines: []` và bảng kê **mất hẳn phiếu** (xem `confirmed-business-rules.md`, BA 2026-11-30).
3. `materialReturn.update({ status: 'CANCELLED' })` — **không xoá header**.
4. Ghi `audit_logs` action `RECOVERY_RETURN_CANCEL` kèm `before`/`after`/`reason`.

Response: `RecoveryReturnResponseDto` (status `CANCELLED`). Lỗi: `404 RECOVERY_RETURN_NOT_FOUND`;
`400 RECOVERY_RETURN_CANCELLED` khi hủy lần 2; `409 INVENTORY_UPDATE_FAILED` nếu không đảo được tồn.

Khác `PATCH /returns/:id` (điều chỉnh nội dung, giữ trạng thái): endpoint này **không nhận** `lines`,
chỉ chuyển trạng thái.

**Hiển thị sau khi hủy (BA 2026-11-30)**: phiếu **vẫn xuất hiện** trong `/inbound-voucher`
với nhãn trạng thái **"Đã hủy"** — y hệt hủy phiếu nhập kho. FE gán `status: 'cancelled'`
cho dòng thu hồi đã hủy và tự clear bộ lọc trạng thái thu hồi sau khi hủy. Cả hai endpoint đều additive — client cũ không bị ảnh hưởng.

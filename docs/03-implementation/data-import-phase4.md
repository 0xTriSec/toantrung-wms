# Giai đoạn 4 — Hoàn tác, nhật ký kiểm toán, CI chế độ khô

Trạng thái: **HOÀN TẤT KỸ THUẬT — PHẦN CÒN LẠI CHỜ PHÊ DUYỆT CHỦ MODULE**

| Mục | Nội dung |
|---|---|
| Nhánh | `feature/data-import-phase4-demo-separation` (từ `origin/develop` @ `bf31fa5`) |
| Mã nguồn mới | `backend/scripts/data-import/rollback.ts`, `backend/scripts/data-import/audit-log.ts`, `backend/scripts/data-import/rollback.spec.ts` |
| CI | `.github/workflows/data-import-dry-run.yml` |
| Lệnh | `npm run import:real -- --rollback <scope>` (backend) |
| Kiểm thử | `npm run import:real:test` — 61 test, tất cả pass |
| Database thử nghiệm | `toantrung_wms_import_test` |

---

## 1. Bài toán thực sự giải quyết

Sau Giai đoạn 3, công cụ nhập đã **ghi được số thật**. Ba rủi ro vận hành còn lại:

| Rủi ro | Hậu quả nếu chưa xử lý | Cách xử lý ở Giai đoạn 4 |
|---|---|---|
| Nhập sai dữ liệu thật | Không có cách gỡ sạch — số liệu tồn kho bị bẩn, phải sửa tay | Lệnh `--rollback` xoá đúng phần đã nhập **và tính lại tồn kho** |
| Không biết ai nhập gì, lúc nào | Mất dấu vết khiếu trao đổi với BA/kế toán | Mỗi lần chạy ghi nhật ký đầy đủ vào bảng `audit_logs` |
| Import hỏng lặp lại trong CI | CI ghi bẩn database hoặc báo đỏ giả do dữ liệu Excel | CI chỉ chạy chế độ khô, không cần database, không ghi gì |

## 2. Hoàn tác (`--rollback`)

### 2.1 Cách dùng

```bash
# Toàn bộ lần chạy
npm run import:real -- --rollback all \
  --database toantrung_wms_import_test --confirm ROLLBACK --actor ketoantonghop_admin

# Một phiếu
npm run import:real -- --rollback voucher \
  --source-id "IN:2026-01-06:MH2601008:KCTY" \
  --database toantrung_wms_import_test --confirm ROLLBACK --actor ketoantonghop_admin
```

### 2.2 Bảo vệ an toàn

| Bảo vệ | Hành vi |
|---|---|
| Tên database | Bắt buộc kết thúc bằng `_test` — từ chối `toantrung_wms` |
| Xác nhận | Bắt buộc `--confirm ROLLBACK` (riêng biệt với `--confirm IMPORT`) |
| Người chạy | Bắt buộc `--actor`; tài khoản phải tồn tại và `ACTIVE` trong database đích |
| Nguyên tử | Mọi thao tác nằm trong **một transaction** — thất bại ở bước nào thì không xoá gì |
| Không lẫn dữ liệu thật | Chỉ xoá movement có `sourceId` theo định dạng của công cụ |

### 2.3 Nhận diện movement của công cụ

Thiết kế §10.3 ban đầu dựa trên `sourceType` tiền tố `IMPORT_`. Tiền tố đó **chưa được
phê duyệt** (thiết kế §14 mục 3/4 — cần chủ module `inventory-core`), nên Giai đoạn 4 nhận
diện theo **định dạng `sourceId`** thay thế:

```
IN:<yyyy-mm-dd>:<số phiếu>:<mã kho>
OUT:<yyyy-mm-dd>:<số phiếu>:<mã kho>
OPENING_BALANCE:<yyyy-mm-dd>:<mã kho>
```

Đây là quyết định có chủ đích: **không sửa `schema.prisma`, không sửa `inventory-core`** khi
chưa có phê duyệt, nhưng vẫn tách biệt được dữ liệu import khỏi dữ liệu vận hành thật
(movement thật có `sourceId` là UUID).

### 2.4 Tính lại tồn kho — điểm mấu chốt nghiệp vụ

Bảng `inventories` lưu số dư **được đọc lại**, không phải số dư phái sinh tự động:

| Cột | Ý nghĩa |
|---|---|
| `opening_stock` | Tồn đầu kỳ — giữ nguyên, không phải movement |
| `total_imported` | Tổng lượng nhập — **tính lại** từ movement còn lại |
| `total_exported` | Tổng lượng xuất — **tính lại** từ movement còn lại |
| `closing_stock` | `opening_stock + total_imported - total_exported` — **tính lại** |

Nếu chỉ xoá movement mà không tính lại tồn kho thì tồn sẽ sai — đây là lỗi nghiệp vụ
thường gặp. Rollback luôn thực hiện đủ ba việc trong cùng một transaction:

1. Gom movement cần xoá theo cặp `(kho, mã vật tư, lô)`.
2. Tính lại tồn kho cho các cặp bị ảnh hưởng.
3. Xoá movement.

## 3. Nhật ký kiểm toán

Dùng bảng `AuditLog` **có sẵn** trong schema (`action = 'data-import.run'`, `detail` kiểu
`Json`) — không cần migration.

| Chế độ | Nơi ghi |
|---|---|
| `apply` / `rollback` | Bảng `audit_logs` trong database đích |
| `dry-run` | File `qa/reports/import/import-audit-<timestamp>.json` |

Nội dung ghi: người chạy, thời điểm, database đích, cutoff, file mapping, số file checksum
đã xác minh, số dòng đọc/ghi/loại, số phiếu ghi/replay/thất bại, mã lỗi gom theo số lượng,
thời gian chạy, số movement đã xoá và số dòng tồn đã tính lại (với rollback).

## 4. CI chỉ chạy chế độ khô

`.github/workflows/data-import-dry-run.yml`:

- Kích hoạt: `pull_request` (khi đụng mã import / dữ liệu Excel / mapping) và `push` lên `develop`.
- **Không có PostgreSQL service** — chế độ khô không ghi gì vào database.
- Bước thực hiện: unit test → ESLint → chạy import ở chế độ khô với dữ liệu thật trong repo
  → upload báo cáo làm artifact.

Mục đích: bắt lỗi đọc Excel, lệch checksum, mapping thay đổi làm kế hoạch sai — trước khi
đụng tới database thật.

## 5. Kết quả kiểm chứng

Thực hiện trên `toantrung_wms_import_test` (đã backup trước khi chạy):

| Bước | Kết quả |
|---|---|
| Apply | 194 phiếu thử → **153 phiếu ghi mới, 156 dòng ghi**; 41 phiếu lỗi (40 `INSUFFICIENT_STOCK`, 1 `MATERIAL_NOT_FOUND`) |
| Nhật ký apply | Ghi đủ `readLines=6590`, `postedLines=156`, `rejectedLines=5969`, `postedVouchers=153`, `checksumFilesVerified=5`, `errorCodes` gom theo số lượng |
| Rollback `all` | Xoá đúng **156 movement**, tính lại **14 dòng tồn**; tổng tồn về `0.000`, **không còn tồn âm** |
| Rollback `voucher` | Xoá đúng **1 movement**, tính lại **1 dòng tồn** |
| Nhật ký rollback | Ghi đủ `mode=rollback`, `deletedTransactions`, `recalculatedBalances` |
| Chạy lại apply | Cho kết quả giống hệt lần trước (153 phiếu / 156 dòng) → **idempotent** |
| Dry-run + CI | Chạy thành công trên dữ liệu thật trong repo, xuất báo cáo + file nhật ký |
| Unit test | **61 test pass** |

## 6. Phần CHƯA làm — chờ phê duyệt

| Hạng mục | Vì sao chưa làm |
|---|---|
| `sourceType` tiền tố `IMPORT_` cho movement import | Thiết kế §14 mục 3/4 — cần chủ module `inventory-core` + BA duyệt schema |
| Quyền `import:run` (chỉ ADMIN + DIRECTOR) | Thiết kế §14 mục 7 — cần chủ module `authorization` duyệt |
| Cột `isCcdc`, `stockType` trên `materials` | Thiết kế §14 mục 1/2 — cần chủ module `inventory-core` + BA duyệt |

Nguyên tắc đã áp dụng xuyên suốt Giai đoạn 4 (thiết kế §14): **không tự sửa
`schema.prisma`, `inventory-core`, `seed.ts` hay `authorization-matrix.md` khi chưa có chấp
thuận của chủ module.** Nhánh này chỉ thêm công cụ vận hành và kiểm thử — không đụng vào
module nghiệp vụ lõi.

## 7. Câu hỏi còn mở cho BA

| # | Câu hỏi | Ảnh hưởng |
|---|---|---|
| Q1 | Cột *Tồn đầu* của báo cáo kiểm kho là tồn **01/01/2026** hay tồn **trước kỳ 24/09**? | Ngày hiệu lực `OPENING_BALANCE`, toàn bộ đối chiếu |
| Q9 | Kỳ vọng bao nhiêu mã map được trước khi import? | Điều kiện tiên quyết — hiện còn 930 mã chưa map |
| Q10 | Xác nhận bổ sung mã kho vào `sourceId` (127 phiếu xuất nhiều kho) | Bắt buộc để ghi được |
| Q11 | Có duyệt thêm `sourceType` `OPENING_BALANCE` + tiền tố `IMPORT_` không? | Mở khoá phần còn lại của Giai đoạn 4 |

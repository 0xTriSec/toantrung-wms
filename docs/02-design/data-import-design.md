# Thiết kế công cụ nhập dữ liệu thật (Data Import)

> **Trạng thái:** Bản nháp để BA và chủ module duyệt — **chưa đưa vào triển khai**.
> **Phạm vi:** Giai đoạn 2 (đặt dữ liệu + thiết kế) của quy trình nhập dữ liệu thật.
> **Nguồn dữ liệu:** `database/import-data/2026-09-24/` (5 file Excel gốc của BA, có `CHECKSUMS.txt`).

---

## 1. Nguyên tắc bất di bất dịch

| # | Nguyên tắc | Cơ sở |
|---|---|---|
| 1 | **Mọi ghi sổ đi qua `inventory-core`** (`postInbound`, `postOutbound`, …) | Giữ cơ chế chống ghi trùng và không xuất âm đã có |
| 2 | **Không ghi trực tiếp** vào bảng sổ cái hay tồn kho | Cùng lý do trên |
| 3 | **Không sửa file gốc** | File là bằng chứng; mọi biến đổi nằm ở mã |
| 4 | **Dữ liệu mẫu (demo) giữ nguyên** | Demo và thật tách biệt; demo phục vụ giao diện mẫu |
| 5 | **Mặc định chạy khô** (`--dry-run`) | Ghi sổ là thao tác khó hoàn tác |
| 6 | **Chỉ định rõ database đích** khi ghi | Tránh ghi nhầm database dev |
| 7 | **Idempotent** — chạy lại không ghi thêm | Chống ghi trùng ở tầng `sourceLineKey` |
| 8 | **Không tự quyết điều BA chưa chốt** | Dùng ánh xạ có phiên bản; phần chưa chốt ghi vào câu hỏi BA |

---

## 2. Quy trình nhập (thứ tự bắt buộc)

Các bước sau phải theo đúng thứ tự vì mỗi bước là điều kiện của bước sau.

| # | Bước | Nguồn | Ghi vào | Ghi chú |
|---|---|---|---|---|
| 1 | **Kiểm tra CHECKSUMS** | `CHECKSUMS.txt` | — | Dừng ngay nếu hash lệch |
| 2 | **Đọc danh mục** | `DANH MỤC VẬT TƯ.xlsx` | `materials` | Giữ 287 mã cũ, đánh dấu mã chưa dùng (A2) |
| 3 | **Đọc phân loại CCDC** | `PHAN_LOAI_CCDC…xlsx` | cờ `isCcdc` trên vật tư | Xem §5 |
| 4 | **Tạo/đối chiếu kho** | danh mục kho trong hệ thống | `warehouses` | Xem §6 |
| 5 | **Ánh xạ mã vật tư** | file ánh xạ của BA (A1) | bảng ánh xạ có phiên bản | Xem §4 |
| 6 | **Tồn đầu** | `BÁO CÁO KIỂM KHO…xlsx` cột *Tồn đầu* | movement `OPENING_BALANCE` | Ngày `2026-01-01` (A3) |
| 7 | **Nhập** | `BẢNG KÊ NHẬP.xlsx` | movement `IN` | Theo ngày nghiệp vụ |
| 8 | **Xuất** | `BẢNG KÊ XUẤT.xlsx` | movement `OUT` | Theo ngày nghiệp vụ |
| 9 | **Điều chỉnh** | dòng `CHENHLECH` | movement `ADJUSTMENT` | Xem §7 |
| 10 | **Báo cáo đối chiếu** | tự sinh | báo cáo | So với *Tồn cuối* báo cáo kiểm kho |

**Về trả hàng:** không có nguồn trả hàng trong 5 file → **bước này bỏ trống** ở giai đoạn này.
Chỉ khi BA cung cấp thêm bảng kê trả hàng mới thêm bước tương ứng.

---

## 3. Chính sách mã lô (lot) cho dữ liệu cũ

### 3.1 Quyết định của BA (D1)

> *"Giai đoạn này không dùng lô/batch."*

**Đo đạc thực tế đã xác nhận:**

| Nguồn | Cột *Mã lô* | Kết quả |
|---|---|---|
| `BẢNG KÊ NHẬP.xlsx` | **có cột** | **0 / 1366** dòng có giá trị → cột trống hoàn toàn |
| `BẢNG KÊ XUẤT.xlsx` | **không có cột** | không thể ghi lô |
| `BÁO CÁO KIỂM KHO…xlsx` | không có | tồn không gắn lô |

### 3.2 Quy tắc áp dụng

1. Mọi dòng nhập/xuất của dữ liệu cũ → `batchId = null`.
2. Dùng `Inventory.batchKey = ''` cho dòng không lô (đã được migration `20261104000000_inventory_core_posting` chuẩn hóa) → unique key vẫn áp dụng được.
3. Với dữ liệu mới có lô thật, `batchKey` khác → **tồn không lô** và **tồn có lô** tách bạch, không trộn.

### 3.3 Thuật toán FIFO (dành cho giai đoạn sau — nếu BA chọn chính sách mỗi dòng nhập là một lô)

> ⚠️ **Chưa được BA chốt.** Ghi ở đây để tham chiếu khi cần, **không triển khai** ở giai đoạn này.

| Vấn đề | Thuật toán đề xuất |
|---|---|
| **Ngày hiệu lực** | Lô có hiệu lực từ ngày nghiệp vụ của dòng nhập. Xếp lô theo ngày nhập tăng dần, cùng ngày thì theo `sourceLineKey`. |
| **Phân bổ khi xuất** | Xuất ở ngày *D* chỉ dùng được lô nhập có ngày ≤ *D*. Trong các lô đó, lấy **FIFO** theo ngày nhập. |
| **Khi lô không đủ** | Không được xuất âm. Tách phần thiếu thành dòng `SHORTAGE` (movement `OUT` với số lượng = phần còn thiếu) — hoặc **dừng cả phiếu** nếu BA chọn nghiêm. Cần BA chốt. |
| **Đánh dấu dữ liệu cũ** | Mọi movement sinh từ công cụ nhập có `sourceType` bắt đầu bằng `IMPORT_` (xem §8) → phân biệt được với dữ liệu vận hành thật. |

### 3.4 Đề xuất thêm cột cho giai đoạn sau

Sheet `ĐỀ XUẤT` của báo cáo kiểm kho gợi ý thêm cột ghi nguồn gốc. **Đề xuất:** thêm cột
`Nguồn gốc` = `IMPORT-2026-09-24` cho mọi dòng import, để sau này đối chiếu ngược về file Excel.

---

## 4. Ánh xạ mã vật tư

### 4.1 Quyết định của BA (A1)

> *"BA lập bảng ánh xạ; chỉ map mã có phát sinh; ưu tiên 156 mã kiểm kho 24/09."*

### 4.2 Bộ mã cần ánh xạ

| Tập mã | Số mã | File | Nguồn |
|---|---|---|---|
| Ưu tiên — có trong kiểm kho 24/09 | **156** | `qa/data/mapping-priority-stocktake.csv` | BA điền cột mã hệ thống |
| Còn lại — chỉ có giao dịch | **774** | `qa/data/mapping-rest.csv` | BA điền cột mã hệ thống |
| Tra cứu danh mục | **287** | `qa/data/catalog-lookup.csv` | BA tra cứu |
| **Tổng** | **930** | | |

### 4.3 Hai hệ mã

Dữ liệu Excel dùng **mã gốc** (ví dụ `A100`), hệ thống dùng **mã kho theo dự án** (tiền tố `N_`, `R_`, hậu tố `_1`…`_5`).

| Loại | Nguồn | Quy tắc chuẩn hóa | Số dòng khớp |
|---|---|---|---|
| Mã gốc | `DANH MỤC VẬT TƯ.xlsx` | cắt khoảng trắng cuối, chuẩn hóa Unicode, bỏ dấu cách thừa | 25 (`NORMALIZED`) |
| Mã kho theo dự án | bảng kê | `N_`/`R_` + hậu tố `_1`…`_5` | 20 (`LEGACY_PREFIX`) |
| **Chưa khớp** | | | **5906** |
| Mã dạng số hợp đồng / số báo giá | kho `KHOTP` | có dấu `/` hoặc ngày → **không phải mã vật tư** | 637 (bị loại) |
| CCDC giữ riêng | | `isCcdc = true` | |

> **Con số quan trọng:** nếu BA chưa điền bảng ánh xạ thì **5906 / 6628 dòng giao dịch bị loại**.
> Bảng ánh xạ là **điều kiện tiên quyết** để import được phần lớn dữ liệu.

### 4.4 Định dạng bảng ánh xạ (có phiên bản)

File ánh xạ phải có **cột phiên bản** để theo dõi thay đổi giữa các lần đối chiếu:

| Cột | Bắt buộc | Ý nghĩa |
|---|---|---|
| `mau_he_thong` | ✅ | Mã vật tư trong hệ thống |
| `mau_goc` | ✅ | Mã trong bảng kê Excel |
| `ten_vat_tu` | ✅ | Tên chuẩn theo danh mục (D2) |
| `kho` | | Kho áp dụng (nếu mã chỉ dùng ở một kho) |
| `loai_ton` | | `MATERIAL` / `TOOL` / `RECOVERED` (xem §6) |
| `is_ccdc` | | đánh dấu CCDC |
| `ghi_chu` | | lý do ánh xạ |
| `phien_ban` | ✅ | `v1`, `v2`… — tăng mỗi lần BA sửa |
| `nguoi_cap_nhat` | ✅ | người sửa |
| `ngay_cap_nhat` | ✅ | ngày sửa (ISO) |

**Quy tắc:** ánh xạ là **bổ sung**, không xóa mã danh mục cũ (A2). Mã có phát sinh nhưng chưa map → báo cáo `UNMATCHED_MATERIAL_CODE`, **không tự tạo vật tư mới**.

---

## 5. Phân loại CCDC

### 5.1 Quyết định của BA (E2)

> *"Material CCDC với `isCcdc = true`, tồn đầu = 0. Chờ đợt kiểm kê CCDC riêng sau."*

### 5.2 Yêu cầu schema cần có

| Trường | Bảng | Kiểu | Trạng thái |
|---|---|---|---|
| `isCcdc` | `materials` | `Boolean @default(false)` | ❌ **Cần thêm** — chưa có trong `schema.prisma` |
| `stockType` | `materials` | `String` | ❌ **Cần thêm** — xem §6 |

### 5.3 Tiêu chí phân loại

Nguồn: sheet `ĐỀ XUẤT` của `PHAN_LOAI_CCDC_THEO_MAU_KIEM_KHO_24.09.xlsx` — **4 nhóm**.
Số mã CCDC theo sổ sách và mã CCDC có nằm trong danh mục hay không: **xem báo cáo đối chiếu**
(`qa/reports/reconciliation/`) và `qa/questions-for-ba-phase2.md`.

**Cần BA xác nhận:** tiêu chí ghi ở sheet `ĐỀ XUẤT` có khớp với cách phân loại của hệ thống
(`inventory-query` ánh xạ `warehouseType` → `stockType`) không.

### 5.4 Vật tư xuất dùng nội bộ có tái sử dụng

Đã đo được ở Giai đoạn 1. Tác dụng: các vật tư này **không** được tính vào tồn
tiêu hao của kho hàng, và có thể cần trạng thái riêng. **Cần BA chốt cách xử lý.**

---

## 6. Kho và loại tồn

### 6.1 Danh sách kho trong dữ liệu

| Mã kho | Tên | Ghi chú |
|---|---|---|
| `KCTY` | Kho công ty | Kho chính — đối chiếu với biên bản kiểm kho 24/09 |
| `KHOTP` | Kho thành phẩm theo hợp đồng | Có mã vật tư dạng **số hợp đồng / số báo giá** |
| `KHAC` | Kho khác | Xem §6.4 |
| `THUHOI` | Kho thu hồi | Giữ riêng (B3) |
| `KHOBH` | Kho bán hàng | 1 dòng xuất |

### 6.2 Ánh xạ `warehouseType` → `stockType`

`inventory-query` ánh xạ `warehouseType` của kho sang `stockType` của vật tư: `MATERIAL`, `TOOL`, `RECOVERED`.

**Đã chốt theo BA (Q4, ngày 2026-11-16):** `KHOTP` / `KHAC` / `KHOBH` bản chất vẫn là
vật tư, chỉ khác nơi chứa — cùng `warehouseType = NORMAL` như `KCTY`. Kho thu hồi giữ
riêng theo B3.

| Kho | `warehouseType` (DB) | `stockType` | Trạng thái |
|---|---|---|---|
| `KCTY` | `NORMAL` | `MATERIAL` | ✅ đã chốt |
| `KHOTP` | `NORMAL` | `MATERIAL` | ✅ đã chốt (Q4) |
| `KHAC` | `NORMAL` | `MATERIAL` | ✅ đã chốt (Q4) |
| `THUHOI` | `RETURNS` | `RECOVERED` | ✅ theo B3 |
| `KHOBH` | `NORMAL` | `MATERIAL` | ✅ đã chốt (Q4) |

### 6.3 CCDC nằm trong cùng kho `KCTY`

Đây là điểm cần chốt: **CCDC cùng kho `KCTY` với vật tư thường** → phân loại thế nào?

Đề xuất: tách bằng **cờ `isCcdc` trên vật tư** (theo E2), không tách bằng kho.
→ `inventory-query` phải xét `isCcdc` **trước** `warehouseType`.
→ Tồn CCDC vẫn nằm trong kho `KCTY` nhưng báo cáo tách riêng, và **tồn đầu = 0**
(đợt kiểm kê CCDC riêng).

**Cần BA + chủ module `inventory-query` duyệt cách sửa bộ lọc này.**

### 6.4 Kho `KHAC` và `KHOBH`

| Kho | Dữ liệu | Xử lý đã chốt (Q3) |
|---|---|---|
| `KHAC` | nhập 23 dòng, xuất 199 dòng | Tạo kho `NORMAL`; **tồn đầu = 0**; cho import bình thường; xuất vượt tồn giữ lỗi `INSUFFICIENT_STOCK` đưa vào báo cáo thủ công, không tự tạo tồn âm |
| `KHOBH` | xuất 1 dòng | Tạo kho `NORMAL`; tồn đầu = 0; xử lý như `KHAC` |

> Quy tắc giữ nguyên: không tự tạo tồn âm, không tự sinh tồn đầu.

### 6.5 Kho `THUHOI`

Theo B3 + Q2 đã chốt: **giữ riêng, tồn đầu nhập tay có căn cứ, không đối chiếu với kiểm kho**.
Chỗ trống = 0, không yêu cầu thêm nguồn, không chặn import.

---

## 7. Ánh xạ loại chứng từ

### 7.1 Tiền tố số chứng từ

| Hướng | Tiền tố | Số phiếu | Loại chứng từ hệ thống |
|---|---|---|---|
| Nhập | `MH` | chính | `INBOUND_VOUCHER` |
| Nhập | `PN` | chính | `INBOUND_VOUCHER` |
| Xuất | `PX` | chính | `OUTBOUND_VOUCHER` |
| Xuất | `BH` | chính | `OUTBOUND_VOUCHER` |
| Xuất | `CH` | chính | `OUTBOUND_VOUCHER` |
| **Tiền tố lạ** | `00`, `0P`, `0B` | **10 dòng** | `OUTBOUND_VOUCHER` (giữ theo C2) |

### 7.2 Loại chứng từ điều chỉnh

Theo C3: 38 dòng có mã `CHENHLECH` → loại chứng từ **`ADJUSTMENT`**.

| Vấn đề | Chi tiết |
|---|---|
| `sourceType` hiện có | `INBOUND_VOUCHER`, `OUTBOUND_VOUCHER`, `RETURN` |
| Cần thêm | **`ADJUSTMENT`** — ❌ chưa có trong schema, cần migration |
| Ai duyệt | **Chủ module `inventory-core`** + BA |
| Ghi chú | Giữ `transactionType = 'IN'`/`'OUT'` theo chiều điều chỉnh; `ADJUSTMENT` chỉ là `sourceType` để phân loại |

### 7.3 Loại chứng từ `OPENING_BALANCE`

Theo A3: tồn đầu = movement `OPENING_BALANCE` ngày `2026-01-01`.

| Vấn đề | Chi tiết |
|---|---|
| Cần thêm | **`OPENING_BALANCE`** vào tập `sourceType` — ❌ chưa có, cần migration |
| Ai duyệt | Chủ module `inventory-core` + BA |

---

## 8. Khóa chống ghi trùng (idempotent)

### 8.1 Khóa hiện có

```prisma
@@unique([sourceType, sourceId, sourceLineKey], map: "uq_inventory_transactions_source_line")
```

### 8.2 Quyết định của BA (C1, C4)

| Trường | Công thức | Ví dụ |
|---|---|---|
| `sourceId` | `{IN\|OUT}:{yyyy-MM-dd}:{doc_no}` | `IN:2026-01-15:MH00123` |
| `sourceLineKey` | `{sheet}:{excel_row}` | `NHAP:42` |

**Vì sao cần ngày trong `sourceId`:** đã đo được **29 phiếu nhập + 13 phiếu xuất** trùng số chứng từ
ở nhiều ngày khác nhau. Nếu `sourceId` chỉ chứa số chứng từ → **ghi trùng mất dữ liệu**.

### 8.3 Thứ tự ghi an toàn

Vì `sourceId` có ngày và `sourceLineKey` có số dòng Excel, thứ tự ghi **không ảnh hưởng**
kết quả cuối cùng — nhưng vẫn phải ghi **theo thứ tự nghiệp vụ** (§2) để:

- outbound không bao giờ xảy ra trước inbound tương ứng → không âm tạm thời
- báo cáo đối chiếu kiểm kho có ý nghĩa

### 8.4 Chạy lại

- Cùng payload → **replay idempotent**, không ghi thêm (inventory-core đã hỗ trợ).
- Payload khác cùng `sourceId` → `409 INVENTORY_SOURCE_ALREADY_POSTED`.

---

## 9. Tham số `--cutoff`

| Giá trị | Ý nghĩa |
|---|---|
| `2026-10-31` (mặc định chạy thật) | Toàn kỳ 01/01 → 31/10 theo E1. Dùng giá trị này khi **chạy thật**. |
| `2026-09-24` | Đối chiếu với biên bản kiểm kho 24/09/2026. Dùng giá trị này khi **kiểm chứng**. |

**Số liệu đã đo (sẽ bị cắt nếu cutoff = 2026-09-24):**

| Hướng | Số dòng sau cutoff | Số phiếu | Tới ngày |
|---|---|---|---|
| Nhập | **87** | 68 | 2026-10-13 |
| Xuất | **364** | 70 | 2026-10-31 |

> Nguồn: `qa/questions-for-ba-phase2.md` câu E1, đã đo trực tiếp trên file gốc và
> được đối chiếu lại bằng bộ đọc của công cụ nhập (`backend/scripts/data-import/`).
> Phân bổ kho sau cutoff: KCTY = 311, KHOTP = 52, THUHOI = 1.

Theo E1 + Q8 đã chốt (2026-11-16): **mặc định chạy thật là `2026-10-31`** (toàn kỳ
01/01 → 31/10/2026), còn `2026-09-24` chỉ dùng cho **chế độ kiểm chứng** đối chiếu
kiểm kho.

---

## 10. Xử lý lỗi và hoàn tác

### 10.1 Nguyên tắc

1. **Mọi lỗi ở mức phiếu (voucher) → rollback toàn bộ phiếu**, không rollback cả lô.
2. **Lỗi ở mức dòng** → ghi nhận vào báo cáo, bỏ qua dòng đó, **tiếp tục** xử lý các dòng còn lại.
3. **Lỗi cấu hình** (checksum lệch, thiếu bảng ánh xạ, database sai) → **dừng toàn bộ**, không ghi dòng nào.

### 10.2 Bảng mã lỗi (đã dùng trong `build-import-plan.py`)

| Mã | Ý nghĩa | Xử lý |
|---|---|---|
| `UNMATCHED_MATERIAL_CODE` | Mã không có trong danh mục/ánh xạ | Bỏ qua dòng, ghi báo cáo |
| `CONTRACT_LIKE_CODE` | Mã dạng số hợp đồng / số báo giá ở `KHOTP` | Bỏ qua dòng, ghi báo cáo |
| `MISSING_MATERIAL_CODE` | Mã trống | Bỏ qua dòng |
| `LOW_CONFIDENCE_MATCH` | Khớp mờ (chuẩn hóa gần đúng) | **Vẫn ghi**, kèm cảnh báo |
| `HELD_PENDING_CONFIRMATION` | Mã tạm hoãn chờ kế toán kho (E3) | Bỏ qua, ghi danh sách tạm hoãn |

### 10.3 Hoàn tác

| Mành | Cách hoàn tác |
|---|---|
| Toàn bộ lần chạy | Xóa các movement có `sourceType` bắt đầu bằng `IMPORT_` + xóa balance dòng tương ứng, trong **một transaction** |
| Một phiếu | Xóa movement có `sourceId` = `{IN\|OUT}:{ngày}:{số}` |
| **Không dùng** | `DROP DATABASE` trên database thật — chỉ dùng cho database tạm |

**Khuyến nghị:** công cụ nên có lệnh `--rollback <scope>` riêng, chạy trong transaction,
và **luôn chạy trên database tạm trước**.

#### 10.3.1 Đã hiện thực (Giai đoạn 4)

Lệnh `--rollback` đã có trong `backend/scripts/data-import/rollback.ts`, gọi qua CLI:

```bash
npm run import:real -- --rollback all --database <db>_test --confirm ROLLBACK --actor <user>
npm run import:real -- --rollback voucher --source-id "IN:2026-01-06:MH2601008:KCTY" \
  --database <db>_test --confirm ROLLBACK --actor <user>
```

**Khác biệt quan trọng so với bản thiết kế ban đầu:** bản thiết kế dựa trên `sourceType`
tiền tố `IMPORT_`. Hiện tại tiền tố đó **chưa được phê duyệt** (xem §14 mục 3/4), nên
công cụ nhận diện movement của mình theo **định dạng `sourceId`**:

- `IN:<yyyy-mm-dd>:<số phiếu>:<mã kho>`
- `OUT:<yyyy-mm-dd>:<số phiếu>:<mã kho>`
- `OPENING_BALANCE:<yyyy-mm-dd>:<mã kho>`

Cách này an toàn hơn vì không cần thay đổi schema, và vẫn **không lẫn** với dữ liệu vận
hành thật (movement thật có `sourceId` là UUID, không theo định dạng trên).

**Tính lại tồn kho — điểm mấu chốt nghiệp vụ:** bảng `inventories` lưu số dư được
*đọc lại* (`opening_stock`, `total_imported`, `total_exported`, `closing_stock`), không
phải số dư phái sinh tự động. Nếu chỉ xóa movement mà không tính lại tồn kho thì tồn sẽ
sai. Vì vậy rollback luôn:

1. Gom các movement cần xóa theo cặp `(kho, mã vật tư, lô)`.
2. **Tính lại** `total_imported` / `total_exported` / `closing_stock` từ toàn bộ movement
   còn lại (giữ nguyên `opening_stock`).
3. Xóa movement.

Toàn bộ ba bước nằm trong **một transaction** — thất bại ở bước nào thì không xóa gì.

**Đã kiểm chứng** trên `toantrung_wms_import_test`: apply 153 phiếu / 156 dòng →
rollback `all` xóa đúng 156 movement, tính lại 14 dòng tồn, tổng tồn về `0.000`,
không còn tồn âm; rollback `voucher` xóa đúng 1 movement và tính lại 1 dòng tồn.

---

## 11. Quyền và nhật ký kiểm toán

| Mục | Yêu cầu | Trạng thái |
|---|---|---|
| **Ai chạy được** | Chỉ vai trò có quyền import (đề xuất: `ADMIN` + `DIRECTOR`) — cần chủ module `authorization` duyệt | ❌ Chờ phê duyệt (§14 mục 7) |
| **Nhật ký** | Mỗi lần chạy ghi: người chạy, thời điểm, tham số (`--cutoff`, `--mapping`, checksum đã xác minh), số dòng ghi, số dòng lỗi, database đích | ✅ Đã hiện thực |
| **Không chạy tự động** | Công cụ nhập **không** chạy trong CI với chế độ ghi. CI chỉ chạy `--dry-run` | ✅ Đã hiện thực |
| **Tách biệt demo/thật** | Mọi movement import có `sourceType` tiền tố `IMPORT_` → lọc được, không lẫn với dữ liệu mẫu | ❌ Chờ phê duyệt (§14 mục 3/4) |

### 11.1 Nhật ký kiểm toán — đã hiện thực

Dùng bảng `AuditLog` **có sẵn** trong schema (`action = 'data-import.run'`, `detail` kiểu
`Json`) — không cần migration, không cần sửa `schema.prisma`.

| Chế độ | Nơi ghi | Nội dung |
|---|---|---|
| `apply` / `rollback` | Bảng `audit_logs` trong database đích | Người chạy, thời điểm, database đích, cutoff, file mapping, số file checksum đã xác minh, số dòng đọc/ghi/loại, số phiếu ghi/replay/lỗi, mã lỗi gom theo số lượng, thời gian chạy |
| `dry-run` | File `qa/reports/import/import-audit-<timestamp>.json` | Cùng bộ thông tin ở dạng file, vì chế độ khô không kết nối database |

Ví dụ bản ghi sau khi apply:

```json
{
  "mode": "apply",
  "actorName": "ketoantonghop_admin",
  "database": "toantrung_wms_import_test",
  "cutoff": "2026-09-24",
  "checksumFilesVerified": 5,
  "readLines": 6590,
  "postedLines": 156,
  "rejectedLines": 5969,
  "postedVouchers": 153,
  "errorCodes": [
    { "code": "INSUFFICIENT_STOCK", "count": 40 },
    { "code": "MATERIAL_NOT_FOUND", "count": 1 }
  ]
}
```

### 11.2 CI chỉ chạy chế độ khô — đã hiện thực

Workflow `.github/workflows/data-import-dry-run.yml`:

- Chạy trên `pull_request` (khi đụng `backend/scripts/data-import/**`,
  `database/import-data/**`, `qa/data/mapping-*.csv`) và `push` lên `develop`.
- **Không có PostgreSQL service** — chế độ khô không ghi gì vào database.
- Các bước: unit test → ESLint → chạy import ở chế độ khô với dữ liệu thật trong repo →
  upload báo cáo làm artifact.

Mục đích: bắt lỗi khi đọc Excel, lệch checksum, mapping thay đổi làm kế hoạch sai —
**trước khi** đụng tới database thật.

---

## 12. Có nhập phiếu kiểm kê 24/09 như một bản ghi lịch sử không?

**Mặc định: KHÔNG.**

Lý do: biên bản kiểm kho là **ảnh chụp tồn tại một thời điểm**, không phải giao dịch.
Nhập nó thành movement sẽ:
- làm sai tồn (nhân đôi phần đã có trong bảng kê)
- vi phạm quy tắc kiểm kê hiện có

**Cách dùng đúng:** biên bản kiểm kho 24/09 chỉ là **đích đối chiếu** (§13) và
**nguồn của cột *Tồn đầu*** cho movement `OPENING_BALANCE` — nhưng cần xác nhận *Tồn đầu*
trong báo cáo là tồn đầu **01/01/2026** hay tồn cuối 24/09 (xem §13.2).

---

## 13. Kiểm chứng

### 13.1 Sáu hạng mục kiểm chứng (Giai đoạn 3)

| # | Hạng mục | Cách kiểm |
|---|---|---|
| 1 | Số chứng từ / số dòng đã ghi vs nguồn | Đối chiếu số dòng trong `import-plan` với số movement ghi |
| 2 | Tồn tại 24/09 theo sổ cái vs *Tồn cuối* báo cáo | Từng cặp `(kho, mã)`: số khớp, số lệch + nguyên nhân |
| 3 | Không tồn âm ở bất kỳ ngày nào | Kiểm balance từng ngày theo timeline movement |
| 4 | Chạy lần hai không ghi thêm | So số movement trước/sau, phải bằng nhau |
| 5 | Thời gian chạy | Đo `time` cho lần đầu và lần chạy lại |
| 6 | Ngưỡng cảnh báo nhập kho | Chạy được trên dữ liệu thật, so với `Nguong_canh_bao_nhap_kho.xlsx` |

### 13.2 Kỳ vọng đối chiếu (đã đo ở Giai đoạn 1/2b)

| Chỉ số | Giá trị đo được | Ghi chú |
|---|---|---|
| Mã trong biên bản kiểm kho (KCTY) | 157 | |
| Khớp cả nhập và xuất | **123** | |
| **Lệch — cần BA xác nhận** | **34** | → `qa/data/reconciliation-34-mismatch.csv` |
| Có giao dịch nhưng không kiểm kê | **406** | theo B5 vẫn nhập bình thường |
| Mã trong danh mục | 287 | |
| Mã cần ánh xạ | 930 | 156 + 774 |

**Cách ghép mã đã dùng:** khớp theo `(kho, mã đã chuẩn hóa)`, ưu tiên khớp chính xác rồi mới
đến khớp sau chuẩn hóa tiền tố/hậu tố. Vì cách ghép quyết định con số khớp, **nếu BA dùng
cách khác thì con số sẽ khác** — cần thống nhất trước khi kết luận.

**Tự nhất quán báo cáo kiểm kho:** đã kiểm `Tồn cuối = Tồn đầu + SL nhập − SL xuất` — kết quả
xem `qa/reports/data-quality/data-quality-report.md`.

### 13.3 Cột *Tồn đầu* trong báo cáo là gì?

**Cần BA xác nhận:** cột *Tồn đầu* của `BÁO CÁO KIỂM KHO…xlsx` là
- (a) tồn đầu **01/01/2026** (đầu năm, khớp với A3), hay
- (b) tồn **trước** kỳ kiểm kho 24/09?

Quyết định này quyết định ngày hiệu lực của movement `OPENING_BALANCE` và toàn bộ
đối chiếu tồn. **Chưa chốt — chặn Giai đoạn 3.**

---

## 14. Thay đổi schema / inventory-core cần có, và ai duyệt

| # | Thay đổi | Bảng/model | Loại | Ai duyệt | Trạng thái |
|---|---|---|---|---|---|
| 1 | Thêm cột `isCcdc` | `materials` | migration | **Chủ `inventory-core`** + BA | ❌ Chưa |
| 2 | Thêm cột `stockType` | `materials` | migration | **Chủ `inventory-core`** + BA | ❌ Chưa |
| 3 | Thêm `sourceType` `ADJUSTMENT` | `inventory_transactions` | migration + enum | **Chủ `inventory-core`** + BA | ❌ Chưa |
| 4 | Thêm `sourceType` `OPENING_BALANCE` | `inventory_transactions` | migration + enum | **Chủ `inventory-core`** + BA | ❌ Chưa |
| 5 | Lọc CCDC trước `warehouseType` | `inventory-query` | logic | **Chủ `inventory-query`** + BA | ❌ Chưa |
| 6 | Cho phép ngày nghiệp vụ trong quá khứ | module chứng từ | kiểm tra | **Chủ module chứng từ** | ❌ Chưa |
| 7 | Quyền `import:run` | `authorization-matrix.md` | tài liệu + code | **Chủ `authorization`** | ❌ Chưa |
| 8 | Xác nhận bổ sung mã kho vào `sourceId` (quyết định C1) | tài liệu + code | **BA** + **Chủ `inventory-core`** | ❌ Chưa |

> **Nguyên tắc:** không tự sửa `schema.prisma`, `inventory-core`, `seed.ts` hay
> `authorization-matrix.md` khi chưa có chấp thuận của chủ module.
> Tất cả 8 mục trên đều **chưa** được sửa.

### 14.1 Thư viện đọc Excel

| Thư viện | Vị trí | Tình trạng |
|---|---|---|
| `xlsx` (SheetJS) | `backend` | ✅ **đã có** trong `devDependencies` — dùng luôn, **không thêm thư viện** |
| `openpyxl` | Python | ✅ đã dùng cho công cụ `qa/` |

**Rủi ro đã biết của `xlsx` (SheetJS):** bản npm community **không còn được bảo trì**;
lỗi bảo mật CVE đã được sửa ở bản `0.20.2`+ (repo dùng bản nào cần kiểm tra lại trước
khi chốt). Nếu cần nâng cấp → đề xuất dùng `exceljs` hoặc đọc trực tiếp OOXML.
**Chưa cần nâng cấp** — công cụ `qa/` đọc bằng `openpyxl`, backend chỉ cần đọc nếu
đưa nhập vào trong NestJS.

---

## 15. Chiến lược chia lô nhỏ và giao dịch

Với 6628 dòng giao dịch:

| Bước | Quy mô | Lý do |
|---|---|---|
| Batch theo **ngày nghiệp vụ** | ~300 ngày | Giữ đúng thứ tự nghiệp vụ trong phạm vi ngày |
| Transaction theo **ngày** | 1 transaction/ngày | Rollback được khi lỗi, không mất dữ liệu ngày khác |
| Commit theo **nhóm kho** trong ngày | 3 nhóm | Tách lỗi theo kho, dễ đối chiếu |

**Không** ghi tất cả trong một transaction — 6628 dòng là quá lớn và rollback sẽ mất toàn bộ.

---

## 16. Câu hỏi còn mở, cần BA / chủ module trả lời

### 16.1 Cho BA — đã chốt 2026-11-16 (xem `docs/03-implementation/ba-final-answers.md`)

| # | Câu hỏi | Đáp án đã chốt |
|---|---|---|
| Q1 | Cột *Tồn đầu* của báo cáo kiểm kho là tồn **01/01/2026** hay tồn trước kỳ 24/09? | Tồn 01/01/2026; `OPENING_BALANCE` giữ ngày 2026-01-01 |
| Q2 | Tồn đầu kho `THUHOI` lấy từ đâu? | Giữ số nhập tay hiện có làm tồn 01/01/2026; kho giữ riêng, không đối chiếu |
| Q3 | Xử lý kho `KHAC` và `KHOBH` thế nào? | Tạo kho, tồn đầu = 0, cho import bình thường, xuất vượt tồn giữ lỗi `INSUFFICIENT_STOCK` |
| Q4 | `warehouseType` → `stockType` cho `KHOTP`, `KHAC`, `KHOBH`? | Cả 3 + `KCTY` là `NORMAL` → `MATERIAL`; `THUHOI` là `RETURNS` → `RECOVERED` |
| Q5 | Tiêu chí phân loại CCDC ở sheet `ĐỀ XUẤT` có khớp với hệ thống không? | Chấp nhận 4 nhóm của BA; cờ `isCcdc`, tồn đầu CCDC = 0, chờ kiểm kê riêng |
| Q6 | Vật tư xuất dùng nội bộ có tái sử dụng xử lý thế nào? | Ghi như xuất thường, giữ thông tin ở diễn giải; chưa tách trạng thái |
| Q7 | Có chấp nhận hậu tố `(1)` trong tên file báo cáo kiểm kho không? | Chấp nhận, nội dung đã khớp CHECKSUMS |
| Q8 | Chốt `cutoff` mặc định khi chạy thật? | `2026-10-31` (toàn kỳ 01/01 → 31/10); `2026-09-24` chỉ kiểm chứng đối chiếu |
| Q9 | Bảng ánh xạ mã: kỳ vọng bao nhiêu mã map được trước khi import? | Chốt đợt 1 với số map được hiện tại; 729 mã trống = `UNMATCHED`, bỏ qua có báo cáo |
| Q10 | Xác nhận bổ sung mã kho vào `sourceId` (127 phiếu xuất nhiều kho) | Đồng ý, bắt buộc `{IN\|OUT}:{ngày}:{số}:{kho}` |

### 16.2 Cho chủ module

| # | Câu hỏi | Module |
|---|---|---|
| Q11 | Duyệt thêm `sourceType` `ADJUSTMENT` và `OPENING_BALANCE`? | `inventory-core` |
| Q12 | Duyệt thêm `isCcdc`, `stockType` vào `materials`? | `inventory-core` |
| Q13 | Sửa bộ lọc `inventory-query` để xét `isCcdc` trước `warehouseType`? | `inventory-query` |
| Q14 | Vai trò nào được quyền chạy import? | `authorization` |
| Q15 | Backend đặt ngày nghiệp vụ trong quá khứ đã an toàn chưa? | module chứng từ |
| Q16 | Bản `xlsx` đang dùng là bao nhiêu? Có cần nâng cấp không? | backend |

---

## 17. Trạng thái hiện tại

| Hạng mục | Trạng thái |
|---|---|
| 5 file Excel đặt trong `database/import-data/2026-09-24/` | ✅ có `README.md` + `CHECKSUMS.txt` |
| `.gitattributes` (`*.xlsx binary`) | ✅ |
| Tài liệu thiết kế này | ✅ bản nháp |
| Công cụ `qa/build-import-plan.py` (kế hoạch, read-only) | ✅ 67 test pass |
| Công cụ `qa/generate-reconciliation-report.py` | ✅ |
| Công cụ `qa/generate-mapping-table.py` | ✅ |
| Bảng ánh xạ do BA điền (930 mã) | ⏳ **chờ BA** |
| 34 mã lệch — BA ghi nguyên nhân | ⏳ **chờ BA** |
| Schema change (8 mục §14) | ⏳ **chờ chủ module** |
| Chế độ `--apply` + kiểm chứng DB tạm | ✅ **đã làm** — xem `docs/03-implementation/data-import-phase3.md` |
| Hoàn tác `--rollback all` / `--rollback voucher` | ✅ **đã làm** — §10.3.1 |
| Nhật ký kiểm toán mỗi lần chạy | ✅ **đã làm** — §11.1 |
| CI chạy chế độ khô (`--dry-run`) | ✅ **đã làm** — §11.2 |
| Tách demo/thật bằng `sourceType` tiền tố `IMPORT_` | ⏳ **chờ chủ module `inventory-core`** — §14 mục 3/4 |

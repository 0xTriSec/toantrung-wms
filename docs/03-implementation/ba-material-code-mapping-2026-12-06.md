# Đối chiếu mã vật tư — file BA vs danh mục hệ thống

Ngày rà soát: 2026-12-06. Nguồn BA: `E:\UTH-2026\HKDN\DSCV\`.
Phạm vi: H1 (số thập phân), H3 (ngưỡng cảnh báo), H4 (vật tư thu hồi tái sử dụng).

## 1. Tóm tắt

| Tập tin BA | Số dòng | Khớp trực tiếp với `materials.code` | Kết luận |
|---|---|---|---|
| `data/DANH MỤC VẬT TƯ.xlsx` | 287 mã | **287 / 287** | Đây là bộ mã chuẩn, đã nằm trong hệ thống |
| `Nguong_canh_bao_nhap_kho.xlsx` (sheet `Ngưỡng cảnh báo`) | 180 mã | **0 / 180** | Dùng bộ mã ERP khác (`N_*`, `R_*`) |
| `Vat_tu_thap_phan.xlsx` (sheet `Vật tư thập phân`) | 20 mã | **0 / 20** | Dùng bộ mã ERP khác + tham chiếu `VTxxx` |

Không có mã nào của 2 file sau trùng trực tiếp với mã hệ thống. Tuy nhiên
cả hai đều **truy xuất được** về bộ 287 mã nhờ quy tắc chuẩn hoá (mục 3).

## 2. Vì sao trùng trực tiếp = 0

BA dùng **mã ký hiệu ERP (Fast/Asia)**, khác hệ thống dùng **mã đã chuẩn hoá**:

| ERP (BA) | Hệ thống | Quy tắc |
|---|---|---|
| `N_A35` | `A35` | bỏ prefix `N_` / `R_` |
| `N_KLS2C_5` | `KLS2C` | bỏ prefix + bỏ hậu tố lô `_5` |
| `N_ACG7508_1` | `C-COL-ACG7508` | bỏ prefix + hậu tố + đổi quy ước nhóm |
| `R_Q2.5PI_8` | `C-COL-Q2.5PI` | bỏ prefix `R_` + hậu tố lô |

Tiền tố `N_` = nhập mới, `R_` = hàng thu hồi. Hậu tố `_1`, `_2` = **số lô**,
không phải một phần của mã vật tư.

## 3. Quy tắc ánh xạ đã kiểm chứng

Áp dụng theo thứ tự, dừng ở kết quả đầu tiên:

1. Chuẩn hoá mã: bỏ dấu tiếng Việt, bỏ ký tự đặc biệt, upper-case.
2. Thử khớp trực tiếp với `materials.code`.
3. Thử bỏ prefix `N_` / `R_`.
4. Thử bỏ hậu tố lô `_` + chữ số ở cuối.
5. Khớp theo tên vật tư chuẩn hoá (bỏ dấu, bỏ ký tự đặc biệt).
6. Khớp theo **model token** trong tên (ví dụ `Colorlight A35` → token `A35`),
   chỉ khi token đó duy nhất trong danh mục.

Kết quả trên 180 mã ngưỡng: **58 / 180** map tự động
(`code` 10, `token` 20, `name-token` 24, `name` 4). 122 mã còn lại cần BA
xác nhận, phần lớn là vật tư cơ khí/điện (`CAP2.5*`, `DAYMANG*`, `DAYRUT*`)
chưa có trong bộ 287 mã.

Kết quả trên 20 mã thập phân: **9 / 20** map tự động — và 6 mã trong số đó
trỏ về nhóm `VTxxx` (xem mục 4).

## 4. Nhóm `VTxxx` — mã vật tư cơ khí / điện (đã có sẵn trong hệ thống)
Cột "Mã VT" của file thập phân trỏ về nhóm `VTxxx`, và nhóm này **đã tồn tại**
trong bảng `materials` (24 mã, `category` = `Vật tư cơ khí` / `Vật tư điện`):

| Mã | Tên | Mã | Tên |
|---|---|---|---|
| `VT002` | Sắt 20x20 | `VT012` | Nhôm |
| `VT004` | Tole ốp viền 1mm | `VT006` | Sơn tĩnh điện |
| `VT008` | Màn PE | `VT020` | Alu |

Bảng đầy đủ 24 mã: `VT001`–`VT027` (không liên tục).

Điểm quan trọng: **1 mã `VTxxx` có thể gồm nhiều mã thập phân**. Ví dụ `VT006`
(Sơn tĩnh điện) bị tách thành `BSTDDEN`, `BSTDTRANG`, `BSTDXAM` — 3 biến thể
màu. `VT004` (Tole) tách thành `TOL1MM_1`, `TOLE0.6MM`, `TOLE1MM`.

Hệ quả cho H1: cột `quantity_type` không nên gắn cứng vào mã `VTxxx`,
mà phải gắn vào **mã vật tư chi tiết** (mã thập phân), vì mỗi mã thập phân là
một dòng vật tư riêng.

## 5. Hệ quả cho từng hạng mục

### H1 — Số thập phân

- Cần **20 mã vật tư mới** trong `materials` (đúng 20 dòng của file thập phân),
  vì 0/20 mã hiện tại tồn tại.
- 9/20 đã xác định được mã đích `VTxxx`; 11/20 cần BA điền mã hệ thống
  hoặc xác nhận tạo mã mới.
- Cột `quantity_type` (additive) sẽ được set `decimal` cho đúng 20 mã này.

### H3 — Ngưỡng cảnh báo

- `material_thresholds` đã có sẵn và công thức A–H trong `threshold-rules.ts`
  đã khớp BA. Chỉ cần nạp 180 dòng ngưỡng.
- 58/180 mã map tự động; **122 mã cần BA xác nhận** trước khi nạp.
- Nhóm A–H trong file BA = **nhóm ngưỡng**, không phải nhóm kho.

### H4 — Vật tư thu hồi tái sử dụng

- 39 mã `R_*` trong file ngưỡng đều trỏ tới kho thu hồi.
- File `data/PHAN_LOAI_CCDC_THEO_MAU_KIEM_KHO_24.09.xlsx` (sheet `Kho thu hồi`)
  liệt kê vật tư thu hồi kèm **mã ERP `R_*`**, ví dụ `R_P10DIP_1`,
  `R_Q2.5PI_DEMO`, `R_Q2HI_DEMO`.
- Lỗi đã biết (**đã sửa ở H4**): điều kiện lọc trong
  `listReusableRecovered` so `TOT|TAI_SU_DUNG|GOOD`, trong khi DTO chỉ nhận
  `usable|repair|discard` → điều kiện không bao giờ khớp. Nay đã dùng chung
  chuẩn `usable|repair|discard` từ `backend/src/common/recovery-condition.ts`
  cho cả BE và FE; chỉ `usable` là đủ điều kiện tái sử dụng.

## 6. Việc BA cần làm

Tệp ánh xạ dùng chung đã có sẵn: `qa/data/mapping-proposal.csv`
(cột `ledger_code` = mã ERP, cột `catalog_code` = mã hệ thống).
Hiện **cột `catalog_code` còn trống toàn bộ** — đây chính là việc còn dở
từ giai đoạn import (729 dòng `can_ba_dien`).

Việc cần làm cho H1/H3/H4:

1. Điền `catalog_code` cho các dòng `ledger_code` khớp 180 mã ngưỡng
   và 20 mã thập phân.
2. Với 11 mã thập phân chưa có mã hệ thống: xác nhận tạo mã mới
   (đề xuất `VTxxx` + hậu tố, ví dụ `VT020-A0.07`) hay gộp vào mã `VTxxx` sẵn có.
3. Với 122 mã ngưỡng chưa map: xác nhận tên vật tư tương ứng.

## 7. Cấu trúc cột chính xác của 2 file (đầu vào cho H1/H3)

### 7.1 `Vat_tu_thap_phan.xlsx` → sheet `Vật tư thập phân` (24 dòng, header ở dòng 4)

| STT | Mã vật tư | Tên vật tư | ĐVT | Trong file Danh mục vật tư |
|---|---|---|---|---|
| 1 | `ALU 0.07` | Alu lưng 0.07 | Tấm | `VT020 – Alu` |
| 2 | `BSTDDEN` | Bột sơn tĩnh điện màu đen | Kg | `VT006 – Sơn tĩnh điện` |
| 3 | `BSTDTRANG` | Bột sơn tĩnh điện màu trắng | Kg | `VT006 – Sơn tĩnh điện` |
| … | … | … | … | … |
| 20 | `TOLE1MM` | Tole 1 ly | Tấm | *(trống)* |

Ghi chú trong file: *"Tổng hợp số liệu từ file Nhập và Xuất. So sánh mã vật tư
với file Danh mục vật tư để đưa ra kết quả này."* — tức BA đã tự đối chiếu và
xác nhận 9 mã nằm trong danh mục (qua nhóm `VTxxx`), 11 mã còn lại thì không.

Cột `ĐVT` dùng `Tấm` / `Kg` — **khác** đơn vị đang lưu trong DB
(`materials.unit` = `Cai`). Khi tạo 20 mã mới cần chốt ĐVT.

### 7.2 `Nguong_canh_bao_nhap_kho.xlsx` → sheet `Ngưỡng cảnh báo` (header ở dòng 4)

23 cột, theo thứ tự:

    10|STT | Kho | Nhóm vật tư | Mã VT | Tên vật tư | ĐVT | Tồn đầu | SL nhập | SL xuất |
    11|Tồn cuối (sổ) | Thực kiểm 24/09 | Chênh lệch (TK − sổ) | Tồn thực tế |
    12|Nguồn tồn thực tế | Xuất TB/tháng | Nhóm ngưỡng | Tháng dự phòng |
    13|Ngưỡng tính toán | Ngưỡng nhập tay | Ngưỡng áp dụng | Tình trạng cảnh báo |
    14|Thiếu so với ngưỡng | Ghi chú / lưu ý dữ liệu

Cột `Nhóm ngưỡng` mang giá trị dạng `"E – Tiêu hao rất chậm"`,
`"F – Không xuất trong kỳ"` — khớp đúng nhóm A–H trong `threshold-rules.ts`.

Cột `Nguồn tồn thực tế` = `"Thực kiểm"` — tức tồn dùng để tính ngưỡng là
**tồn thực kiểm 24/09/2026**, không phải tồn sổ. Điều này khác với
`threshold-rules.ts` hiện tại (đang dùng `closing_stock` của `inventories`).
→ Cần BA chốt: ngưỡng tính trên **tồn thực kiểm** hay **tồn sổ**?

Ghi chú đầu file: *"Cột vàng 'Ngưỡng nhập tay' dùng để ghi đè khi kế toán kho
có số liệu riêng."* — cột `Nguưỡng nhập tay` = `manual_threshold` trong
`material_thresholds` (đã có sẵn cột).

## 8. Đối chiếu chéo đã thực hiện

- `qa/data/catalog-lookup.csv` (288 dòng = header + 287 mã) khớp **100 %** với
  `data/DANH MỤC VẬT TƯ.xlsx` và với `materials` trong DB.
- DB `toantrung_wms_qa_test`: 642 `materials`, trong đó 287 mã danh mục BA
  + 24 mã `VTxxx` + 331 mã test (`QA-*`, `QAAI*`, `QAL*`).
- DB production `toantrung_wms`: 287 `materials` — khớp đúng danh mục BA.

## 9. Bước A — kết quả chạy (2026-12-06, sau khi sửa theo yêu cầu BA)

### 9.1. Các sửa đổi so với lần chạy đầu

| Vấn đề | Xử lý |
|---|---|
| `ledger-units.ts` bị hỏng cú pháp (chuỗi lạ) | Viết lại sạch; kiểm tra bằng `rg "minimax"` (0 kết quả) + `tsc` + `eslint` (xanh) |
| Đường dẫn cứng `E:/UTH-2026/...` | Bỏ. Nhận qua `--data-dir` → `BA_DATA_DIR` → mặc định. Bỏ biến `ROOT` không dùng. |
| "Giá trị gặp đầu tiên" cho ĐVT | Gom **tập** ĐVT theo mã (`Map<string, Set<string>>`); mã có ≥ 2 ĐVT khác nhau → `g-dvt-xung-dot.csv` + `can_ba_xac_nhan = co`. |
| `normalizeUnit` chưa xử lý `²` và `Ð` | `²` → `2`; `Ð` (U+00D0) → `Đ` (U+0110) trước khi bỏ dấu. Cùng hàm cho cả CSV và bảng kê. |
| Tokenizer làm hỏng `commonTokenRatio` | `tokenizeName` nay tách trên **chuỗi gốc** (giữ khoảng trắng) thay vì trên `catalogKey` (đã bỏ dấu cách → gộp thành 1 khối). Bỏ token thuần số. |
| Dòng header lọt vào dữ liệu file BA | Tìm header bằng **so khớp chính xác** (`=== 'mã vt'`), không dùng `includes` (dòng mô tả dạng văn bản cũng chứa cụm "mã vật tư"). |
| Đường dẫn mặc định trỏ nhầm thư mục | `resolveLedgerDir()` tự dò `<dataDir>` hoặc `<dataDir>/data`. |

### 9.2. Số liệu Bước A

| Chỉ số | Giá trị |
|---|---|
| Tổng dòng ánh xạ | 930 |
| `can_ba_dien` | 424 |
| `loai_tru_chung_tu` (R4) | 319 |
| `ten_lech` (R7) | 136 |
| `de_xuat` | 33 |
| `ung_vien_gop` (R6) | 18 |
| Mã ánh xạ tự động (R1, có thật trong DB) | 46 |
| Mã thập phân khớp / chưa khớp | 8 / 13 |
| Số nhóm ứng viên gộp (39 mã) | 16 nhóm |
| Mã có ĐVT từ bảng kê | 884 / 930 |
| Mã có ≥ 2 ĐVT khác nhau (cần BA chọn) | **0** |

### 9.3. Đối chiếu ĐVT (không lệch)

| Nguồn | Số mã | Khớp | Lệch | Không có trong bảng kê |
|---|---|---|---|---|
| `Nguong_canh_bao_nhap_kho.xlsx` | 180 | 121 | **0** | 59 |
| `Vat_tu_thap_phan.xlsx` | 20 | 20 | **0** | 0 |

883 mã đọc được từ bảng kê, **mỗi mã đúng 1 ĐVT** (kiểm cả giá trị thô trước chuẩn hóa) → không có xung đột nào cần BA chọn.

59 mã "không có trong bảng kê" là mã chỉ tồn tại trong **BÁO CÁO KIỂM KHO 24/09** (`N_KLS4U_2`, `N_DH7516_1`, `R_P4I_3`…) — nguồn khác, không phải lỗi.

### 9.4. Chênh lệch R6 so với lần chạy trước

Lần trước dùng **tên vật tư làm ĐVT** (sai) → 17 nhóm / 41 mã. Lần này dùng **ĐVT thật từ bảng kê** → 16 nhóm / 39 mã.

| Loại | Số | Chi tiết |
|---|---|---|
| Giữ nguyên | 14 nhóm | — |
| **Thêm mới** | 2 nhóm | `CONTACTOR3P18A` + `KĐT3P18A` (cùng tên "Khởi động từ 3P 18A", cùng ĐVT `CAI`); `N_HD-C08L` + `N_HDC08L` (cùng tên "Card HD-C08L", cùng ĐVT `CAI`) |
| **Bị loại** | 3 nhóm | `HDMI70M` (`CAI`) vs `HDMICAT5E` (`SOI`); `NAPCHUPQUAT` (`CAI`) vs `NCQUAT` (`BO`); `SAT20X20X1` (`CAY`) vs `SH20X20X1` (`MET`) — **ĐVT khác nhau → không được gộp** |

Cả 5 thay đổi đều đúng: nhóm mới có cùng tên + cùng ĐVT thật; nhóm bị loại có ĐVT khác nhau.

### 9.5. Kiểm chứng

- `npx jest --config scripts/jest.config.material-mapping.js` → **59/59 pass** (2 suite).
- `npx tsc --noEmit` (riêng `scripts/material-mapping/**`) → 0 lỗi. Lỗi `TS6059 rootDir` là **có sẵn** của toàn bộ `scripts/**` (kể cả `ai-eval.ts`, `data-import/*`), không do thay đổi này.
- `npx eslint scripts/material-mapping --ext .ts` → 0 lỗi.
- **Không ghi DB.** Tool chỉ `SELECT` bảng `materials`; kết quả ghi ra file CSV.

### 9.6. Test bằng fixture tự tạo (không phụ thuộc đường dẫn ngoài repo)

`ledger-units.spec.ts` tạo file xlsx nhỏ trong thư mục tạm (`mkdtempSync`) rồi kiểm tra:

- Mã có 2 ĐVT khác nhau → vào danh sách xung đột, **không** trả về giá trị duy nhất.
- `m²` vs `m2` → một ĐVT (`M2`).
- `Cai` / `cai` / `cái` → một ĐVT (`CAI`).
- `mét` / `Mét` / `MÉT` → một ĐVT (`MET`).
- `Ð` (U+00D0) → `Đ` (U+0110) trước khi bỏ dấu.
- `"Bàn phím , chuột"` vs `"Bàn phím + Chuột"` → tên chuẩn hóa bằng nhau.
- Thư mục không có file → trả rỗng, không ném lỗi.

---

## 10. Làm rõ 4 điểm BA nêu (2026-12-06, lần 2)

### 10.1. Thập phân: 8 khớp + 13 chưa = 21, nhưng BA chỉ nêu 20 mã

**Không có mã thừa.** File `Vat_tu_thap_phan.xlsx` đúng **20 dòng** (STT 1–20).
File sinh ra có **21 dòng** vì bảng kê nhập có **hai mã khác nhau cùng trỏ về một vật tư**:

| Mã trong bảng kê | Tên trong bảng kê | Chuẩn hoá | Mã trong file BA |
|---|---|---|---|
| `NHOMTHANH` | Nhôm thanh | `NHOMTHANH` | `NHOMTHANH` (STT 15) |
| `NHÔMTHANH` | Nhôm thanh 96 | `NHOMTHANH` | *(không có trong file BA)* |

`NHÔMTHANH` (có dấu ổ) là **mã thứ hai trong bảng kê** cho cùng một vật tư —
nhập 49 / xuất 69 (so với `NHOMTHANH` nhập 156 / xuất 168). Sau khi chuẩn hoá
mã (bỏ dấu) nó trùng `NHOMTHANH`.

→ **21 dòng = 20 mã BA + 1 mã viết khác trong bảng kê.** Cần BA xác nhận:
`NHÔMTHANH` có phải cùng vật tư với `NHOMTHANH` không (tên "Nhôm thanh 96"
gợi ý là kích thước 96 — nếu vậy phải tách riêng, **không** gộp).

### 10.2. `ten_lech`: quy tắc R7 bắt quá rộng → đã siết lại

**Nguyên nhân gốc:** tokenizer bỏ token thuần số, nên `KP4HC` và `KP2HC` đều
còn lại `{KP, HC}` — **không phân biệt được 2 model khác nhau**. Tương tự
`KR7516` vs `KR7512` → cùng `{KR}`.

**Đã sửa (2 thay đổi):**

1. `tokenizeName` **giữ nguyên mã model chứa chữ + số** (`KP4HC`, `KR7512`, `EX902D`)
   thay vì tách rồi bỏ phần số.
2. Thêm `hasModelConflict()` — nếu hai tên đều có model code mà **không model nào
   trùng nhau** → là **khác sản phẩm**, không phải "tên lệch" → **không báo R7**.

**Kết quả:** `ten_lech` **136 → 126** (bỏ 10 dòng báo nhầm).
Ngoài ra R7 **không còn phủ** dòng mà R1 đã khớp mã danh mục — tên khác ở đó
chỉ là **biet danh (alias)**, không phải việc BA phải chọn mã.

**Phân loại 126 dòng `ten_lech` còn lại** (cột `kieu_lech` trong `d-ten-lech.csv`):

| Kiểu lệch | Số | Ý nghĩa |
|---|---|---|
| `khac_san_pham` | 108 | Khác sản phẩm thật (model khác, màu khác, thêm/bớt thành phần) — BA phải xác nhận |
| `chi_khac_cach_viet` | 47 | Cùng một vật tư, chỉ khác cách viết / dấu / hậu tố lô |
| `khac_kich_thuoc` | 27 | Cùng vật tư, khác quy cách (kích thước, số lượng) |

> Lưu ý: `d-ten-lech.csv` có **182 dòng** (toàn bộ ứng viên R7 trước khi lọc);
> **126 dòng** mới mang trạng thái `ten_lech` sau khi bỏ các dòng R1 đã khớp mã.

### 10.3. R4 loại 319 dòng — đã thêm chốt an toàn

**Yêu cầu BA:** dòng nào có tồn cuối > 0, thực kiểm > 0, hoặc nhập ≠ xuất thì
**KHÔNG được tự loại**.

**Đã sửa:** thêm `coPhatSinh` guard — tính `ton_cuoi`, `thuc_kiem`, `ton_dau`,
`so_luong_nhap != so_luong_xuat`. Nếu có phát sinh → chuyển `can_ba_dien`
(thay vì `loai_tru_chung_tu`), áp dụng cho **cả 2 nhánh** R4
(mã khớp mẫu + mã gắn nhãn tay từ lần sinh proposal trước).

**Kết quả:** trong 319 dòng R4, **2 dòng có phát sinh** → đã chuyển sang rà soát:

| Mã | Tên | Lý do |
|---|---|---|
| `BG 11.01.2026` | Bảng điện tử phòng khám da liễ | nhập 2 ≠ xuất 1 |
| `BGSC 05.01.2026` | Thay modul Du Thuyền Bến Nhà R | nhập 2 ≠ xuất 1 |

**Không có dòng nào** có tồn cuối > 0 hay thực kiểm > 0.

File `c-chung-tu-hop-dong.csv` (319 dòng) giờ có cột `ly_do_phat_sinh` để BA kiểm.
Kèm **30 dòng ngẫu nhiên đã loại** (seed cố định `20261206`) để BA đối chiếu —
xem mục 11.

### 10.4. Chênh lệch 46 (R1 tự ánh xạ) vs 33 (`de_xuat`)

**46** = số dòng R1 khớp được mã danh mục. Trong đó **13 dòng bị quy tắc sau ghi đè**
(nên không còn đếm ở `de_xuat`):

| Trạng thái | Số | Quy tắc ghi đè | Mã |
|---|---|---|---|
| `ung_vien_gop` | 4 | R6 (cùng tên + cùng ĐVT) | `HOPCARD`, `N_A35`, `N_A60_1`, `N_A60_2` |
| `can_ba_dien` | 9 | R5 (thiết bị bán thẳng theo dự án) | `N_KLS24_1`, `N_KLS6C_3`, `N_KP1_10`, `N_KP2HC_5`, `N_KP4HC_1`, `N_KP4HC_4`, `N_X20_1`, `N_X6_1`, `N_X7_1` |

→ 46 − 13 = **33 `de_xuat`**. Không có sai lệch dữ liệu, chỉ là thứ tự áp dụng quy tắc.

### 10.5. Số liệu Bước A mới (sau 4 chỉnh sửa)

| Chỉ số | Cũ | **Mới** |
|---|---|---|
| Tổng dòng | 930 | 930 |
| `can_ba_dien` | 424 | **432** |
| `loai_tru_chung_tu` (R4) | 319 | **317** |
| `ten_lech` | 136 | **126** |
| `de_xuat` | 33 | 33 |
| `ung_vien_gop` | 18 | **22** |
| Mã ánh xạ tự động (R1) | 46 | 46 |
| Mã thập phân khớp / chưa khớp | 8 / 13 | 8 / 13 |
| Số nhóm ứng viên gộp | 16 nhóm / 39 mã | 16 nhóm / 39 mã |

Thêm 2 file xuất:
- `i-de-xuat-ma-moi.csv` / `.xlsx` — **332 mã** đề xuất tạo mới (nhóm 1: **118**, nhóm 2: **214**)
- `j-alias-ten-so.csv` — **180 dòng** tên sổ → tên danh mục chuẩn (biet danh)

### 10.6. Kiểm chứng

- `npx jest --config scripts/jest.config.material-mapping.js` → **77/77 pass** (3 suite).
- `npx tsc --noEmit` (riêng `scripts/material-mapping/**`) → 0 lỗi.
- `npx eslint scripts/material-mapping --ext .ts` → 0 lỗi.
- **Không ghi DB.** Toàn bộ Bước A vẫn chỉ đọc.

---

## 11. Làm rõ lần 3 (2026-12-06, sau khi BA chấp nhận 3 chốt)

BA chấp nhận 3 chốt: **R4 (guard phát sinh)**, **46 vs 33 (chênh lệch do R5/R6)**, **NHOMTHANH / NHÔMTHANH**.
Yêu cầu làm rõ thêm 5 việc → đã xử lý xong.

### 11.1. Phân loại `ten_lech` cộng đủ 182 dòng

`d-ten-lech.csv` có **182 dòng ứng viên R7** (trước khi lọc theo trạng thái).
Mỗi dòng **chỉ thuộc 1 loại** — thứ tự ưu tiên:

| Ưu tiên | Loại | Điều kiện | Số |
|---|---|---|---|
| **1** | `khac_san_pham` | Model code khác nhau (`KP4HC` vs `KP2HC`) **HOẶC** thêm/bớt thành phần khác nhau | **69** |
| **2** | `chi_khac_cach_viet` | Chỉ khác ký tự "phụ" (màu, đơn vị, hành trình, thương hiệu) hoặc tiều tố loại hàng | **86** |
| **3** | `khac_kich_thuoc` | Chỉ còn số kích thước / model | **27** |
| | | **Tổng** | **182** |

**Tiền tố loại hàng được bỏ trước khi so sánh** (`stripTypePrefix`): "Bộ xử lý ", "Máy xử lý ",
"Máy xử lý dữ liệu hình ảnh tự động ", "Thay ", "Sửa ", "Lắp ", "Theo ", "Đầu ".
→ "Bộ xử lý Colorlight A35" và "Colorlight A35" là **cùng vật tư** (`chi_khac_cach_viet`),
không phải "khác sản phẩm".

**Phân bố 182 dòng theo trạng thái cuối:**

| Trạng thái | Số | Ý nghĩa |
|---|---|---|
| `ten_lech` | 126 | Còn lại — BA phải xác nhận |
| `de_xuat` | 35 | R1 đã khớp mã → chỉ là **biet danh**, tự động ghi alias |
| `loai_tru_chung_tu` | 15 | Chứng từ hợp đồng / báo giá (R4) — không phải vật tư |
| `ung_vien_gop` | 4 | R6 — chờ kế toán kho xác nhận gộp |
| *(không có trong mapping)* | 2 | `BG`/`BGSC` không vào bảng kê |

### 11.2. 69 dòng `khac_san_pham` — **không còn dòng nào có `catalog_code`**

Câu hỏi của BA: đây có phải dòng **đã khớp mã chuẩn** nhưng tên sổ khác hẳn?

**Trước khi sửa: 38/108 dòng có `catalog_code`** (28 `de_xuat`, 3 `ung_vien_gop`, 7 `can_ba_dien`).

**Sau khi sửa: 0/69 dòng có `catalog_code`.**

Lý do: 38 dòng đó thực ra **không khác sản phẩm** — chỉ khác ở tiều tố loại hàng
("Bộ xử lý Colorlight A35" vs "Colorlight A35"). Sau khi bỏ tiều tố, chúng là
`chi_khac_cach_viet` → giữ nguyên `de_xuat` + ghi alias, **không** chuyển `can_ba_dien`.

Để chắc chắn, đã thêm chốt an toàn: **nếu một dòng có `catalog_code` mà phân loại là
`khac_san_pham` → chuyển `can_ba_dien`** (không để là `de_xuat`).
Hiện tại **0 dòng** rơi vào nhánh này → 0 dòng bị chuyển.

**10 ví dụ `khac_san_pham` còn lại (đều là khác sản phẩm thật):**

| Mã sổ | Tên sổ | Tên danh mục |
|---|---|---|
| `BG 16.02.2026` | Bán bộ KPB12 BG 16.02.2026 | KPB12 |
| `BG 42.04.2026` | Bộ điều khiển KP2HC_Arrmani | KP2HC |
| `BG 48.05.2026` | BỘ KP2HC - PHÚ LỘC VŨNG TÀU | KP2HC |
| `BGSC 53.06.2026` | Thay module MHL Indoor_Bột giặt LIX | Module indoor P1.53 P |
| `BGSC 59.07.2026` | Thay dây bus module_MHL indoor | Module indoor P1.53 P |
| `BGSC 66.07.2026` | Sửa MHL indoor Q2.5 Pro_Trường Canada | Indoor Q2.5 PRO |
| `BGSC 77.08.2026` | Thay Module MHL Outdoor P5 | Module outdoor P3.0 P |
| `BSTDDEN` | Bột sơn tĩnh điện màu đen | Sơn tĩnh điện |
| `BSTDTRANG` | Bột sơn tĩnh điện màu trắng | Sơn tĩnh điện |
| `BSTDXAM` | Bột sơn tĩnh điện màu xám | Sơn tĩnh điện |

### 11.3. 408 mã đề xuất vs 423 `can_ba_dien` — 16 dòng còn lại theo nguyên nhân

Đối chiếu theo `ma_so_goc` (mã sổ) giữa `mapping-proposal.filled.csv` và
`i-de-xuat-ma-moi.csv` → **423 = 407 + 12 + 2 + 2**:

| | Số |
|---|---|
| `can_ba_dien` | **423** |
| ✔ Có trong file đề xuất (`i-de-xuat-ma-moi.xlsx`) | **407** |
| ✘ **Không có trong file đề xuất** | **16** |

> 408 mã đề xuất phủ **407 dòng** `can_ba_dien` vì có 2 mã đề xuất được sinh ra từ
> cùng một mã sổ (mã sổ chứa nhiều dòng bảng kê). Mã đề xuất **không trùng lặp**:
> 408/408 unique `de_xuat_ma_moi`, 408/408 unique `ma_so_goc`.

| Nguyên nhân | Số | Mã |
|---|---|---|
| **R5** — thiết bị bán thẳng theo dự án (màn hình LED / tivi / máy tính) | **12** | `86UL5Q-E`, `GLHCMC-8.04-2026-DNL`, `GSPB039-CA_C5`, `LESCC015-GZ`, `LSBC019-DD`, `LSCC015-GZ_GĐ_3A`, `LSCC015-GZ_GĐ_P410`, `MAYTINH-DELL`, `MHLQ1.5PIHIENLINTHUE`, `MHLQ1.5PIHTECHTHUE`, `MHLQ2HITAYBACA`, `MTB-VNTINH HOA` |
| **R4 (có phát sinh)** — chứng từ hợp đồng nhưng nhập ≠ xuất | **2** | `BG 11.01.2026`, `BGSC 05.01.2026` |
| **Va chạm mã** — 2 mã chờ BA xác nhận (mục 11.4/11.5) | **2** | `NHOMTHANH`, `NHÔMTHANH` |

**Phát hiện quan trọng:** quy tắc R5 cũ ("nhập 1 – xuất 1 – không tồn") **gán nhầm 86 dòng
vật tư thật** làm "thiết bị bán thẳng" — chỉ vì chúng có số lượng 1
(`ALU 0.01`, `Dây HDMI 5m`, `Chụp cos V3.5`…). Một vật tư có số lượng 1 **vẫn là vật tư thường**.

**Đã sửa R5:** phải có **dấu hiệu dự án** mới coi là bán thẳng:
1. Tên là thiết bị bán thẳng theo dự án (màn hình led, tivi, máy tính, đầu thu, ampli), **HOẶC**
2. Tên có mã/ten dự án (`MHL`, `BG`, `BGSC`, `HĐCCTB`, `HĐKT`, `CĐ`, `PCCC`, `GDT`, `HDT`)
   **VÀ** nhập 1 – xuất 1 – không tồn.

Kết quả: **97 → 12 dòng**.

File đề xuất mới: **408 mã** (nhóm 1: **118**, nhóm 2: **290**).

### 11.4. Va chạm mã (`va_cham_ma`) — áp cho **MỌI** mã

Hai mã sổ khác nhau nhưng chuẩn hoá về cùng một mã → **KHÔNG coi là cùng vật tư**,
phải báo cho BA.

Đã thêm `findCodeCollisions()` — dùng khoá chuẩn hoá **bỏ mọi ký tự phân tách**
(dấu gạch, dấu chấm, khoảng trắng) vì người đọc coi `A1` và `A-1` là một mã.

**Kết quả trên toàn bộ 930 dòng: 2 nhóm va chạm / 4 dòng.**

| Mã chuẩn hoá | Mã sổ gốc | Tên |
|---|---|---|
| `NHOMTHANH` | `NHOMTHANH` | Nhôm thanh |
| `NHOMTHANH` | `NHÔMTHANH` | Nhôm thanh 96 |
| `NHDC08L` | `N_HD-C08L` | Card HD-C08L |
| `NHDC08L` | `N_HDC08L` | Card HDC08L |

- File riêng: `qa/data/review/k-va-cham-ma.csv`
- Cột mới trong `mapping-proposal.filled.csv`: **`va_cham_ma`** (ghi mã va chạm kèm)
- Cả 4 dòng đều có trạng thái `can_ba_dien` → **chưa tự gộp, chờ BA**

### 11.5. Câu hỏi cho BA về `NHÔMTHANH`

> **"Nhôm thanh 96" (`NHÔMTHANH`) có phải cùng vật tư với "Nhôm thanh"
> (`NHOMTHANH`, mã thập phân) không?**
>
> - **Nếu CÓ** (chỉ khác cách viết) → gộp về `NHOMTHANH`, giữ làm **biet danh**.
> - **Nếu KHÁC** (96 là kích thước riêng) → tách thành mã mới `NHOMTHANH96`,
>   **và cho biết mã mới có cần là thập phân không** — vì:
>   - `NHOMTHANH` (đơn vị **CÂY**) → đã có trong 20 mã thập phân của BA.
>   - `NHÔMTHANH` (nhập 49 / xuất 69) → **hiện chưa được đánh dấu thập phân**.

### 11.6. Số liệu Bước A (cập nhật)

| Chỉ số | Lần 2 | **Lần 3** |
|---|---|---|
| Tổng dòng | 930 | 930 |
| `can_ba_dien` | 432 | **423** |
| `loai_tru_chung_tu` (R4) | 317 | 317 |
| `ten_lech` | 126 | 126 |
| `de_xuat` | 33 | **42** |
| `ung_vien_gop` | 22 | 22 |
| Mã ánh xạ tự động (R1) | 46 | 46 |
| Mã thập phân khớp / chưa khớp | 8 / 13 | 8 / 13 |
| Mã đề xuất tạo mới | 332 | **408** (nhóm 1: 118, nhóm 2: 290) |
| Dòng R5 (thiết bị bán thẳng) | 97 | **12** |
| Nhóm va chạm mã | *(chưa có)* | **2** |
| File `ten_lech` — ứng viên R7 | 182 | 182 (phân loại đủ) |

### 11.7. Kiểm chứng

- `npx jest --rootDir . --testRegex "material-mapping.*\.spec\.ts$"` → **91/91 pass** (3 suite).
- `npx tsc --noEmit` (riêng `scripts/material-mapping/**`) → 0 lỗi.
- `npx eslint scripts/material-mapping --ext .ts` → 0 lỗi.
- **Không ghi DB.**

---

## 12. Bước B — H2: Nhật ký hoạt động (nhánh `feature/h2-audit-log-activity`)

Bước B **không phụ thuộc BA** → đã làm ngay trên nhánh riêng.

### 12.1. Tách `INBOUND_STATUS_CHANGE` khỏi `INBOUND_UPDATE`

Nguồn sự thật duy nhất cho hằng số audit action:
- `backend/src/common/audit-actions.ts`
- `frontend/src/features/audit-log/auditActions.ts`

```typescript
export const INBOUND_AUDIT_ACTIONS = {
  CREATE: 'INBOUND_CREATE',
  UPDATE: 'INBOUND_UPDATE',
  STATUS_CHANGE: 'INBOUND_STATUS_CHANGE',
  CONFIRM: 'INBOUND_CONFIRM',
  CANCEL: 'INBOUND_CANCEL',
} as const;
```

- `prisma-inbound-repository.adapter.ts` + `inbound-voucher.service.ts`: khi `transition()`
  đổi trạng thái → ghi **một** audit action `INBOUND_STATUS_CHANGE` (thay vì ghi
  `INBOUND_UPDATE` chung chung).
- Metadata giàu thông tin nằm ở `detail.statusChange`:
  `{ fromStatus, toStatus, reason, changedFields }`.

### 12.2. Bộ lọc `actionGroup` trong `/audit-logs`

`ListAuditLogsDto` thêm `actionGroup?: 'inbound' | 'outbound' | 'recovery' | 'stocktake'`.
Service sinh SQL `action IN (...)` — với `inbound` gom **cả** `INBOUND_UPDATE` (legacy)
**và** `INBOUND_STATUS_CHANGE` (mới) → dữ liệu cũ vẫn xem được, không mất lịch sử.

### 12.3. Tab "Lịch sử hoạt động" trong chi tiết phiếu

Component dùng chung: `frontend/src/features/audit-log/ActivityHistoryTab.tsx`
- Bảng lịch sử, **mở rộng dòng** để xem chi tiết (`fromStatus → toStatus`, lý do,
  trường đã đổi).
- Đã nhúng vào:
  - `inbound-voucher/ReceiptDetailModal.tsx` (modal phiếu nhập)
  - `inbound-voucher/InboundVoucherDetailPage.tsx` (trang chi tiết phiếu nhập)
  - `outbound-voucher/OutboundList.tsx` (modal phiếu xuất) — tab "Lịch sử hoạt động"
    dùng `actionGroup="outbound"`.

### 12.4. Lỗi phát hiện khi build production (đã sửa)

`npx tsc --noEmit` trên `backend/tsconfig.json` bị **che** bởi 33 lỗi `TS6059`
(`rootDir: ./src` vs `include: ["scripts/**/*"]`) → lỗi thật bị giấu.
`npx nest build` (dùng `tsconfig.build.json`, đã `exclude` scripts) mới lộ ra lỗi thật:

| Lỗi | Nguyên nhân | Đã sửa |
|---|---|---|
| `TS2304: Cannot find name 'current' / 'target'` | Block `statusChange` bị đặt nhầm vào hàm `update()` (sửa nội dung) thay vì `transition()` (đổi trạng thái) — 2 biến này chỉ tồn tại trong `transition()` | Chuyển block audit sang đúng `transition()`; `update()` giữ `UPDATE` |
| `TS2304: Cannot find name 'IsOptional'` | Thiếu import `IsOptional` trong `inbound-voucher.dto.ts` (DTO `TransitionInboundVoucherDto.reason`) | Thêm `IsOptional` vào import `class-validator` |

**Bài học → đã bổ sung test mức service** (`inbound-audit-h2.service.spec.ts`):
test mức adapter (`inbound-audit-h2.spec.ts`) **không** bắt được lỗi này vì adapter
không biết hàm nào gọi nó. Test mức service gọi thẳng `create()` / `update()` /
`transition()` rồi assert action ghi ra → chặn đúng lớp lỗi "gắn nhầm hành động".

### 12.5. Kiểm chứng

| Hạng mục | Kết quả |
|---|---|
| BE build production (`npx nest build`) | **0 lỗi** |
| BE unit test (`npx jest`) | **604/604 pass** (64 suite) |
| BE H2 riêng (`inbound-audit-h2.spec.ts`, `inbound-audit-h2.service.spec.ts`, `audit-log.action-group.spec.ts`) | **17/17 pass** |
| FE build production (`npm run build`) | **0 lỗi** |
| FE typecheck (`npx tsc --noEmit`) | **0 lỗi** |
| FE test (`npm test` → vitest) | **505/509 pass** — 4 lỗi là **flaky do timeout khi chạy song song 75 file**, không liên quan H2 (3 file đó pass khi chạy riêng: 16/16) |
| Ghi DB | **Không** — chỉ dry-run/unit test |

> ⚠️ Lưu ý kỹ thuật: `backend/tsconfig.json` có `rootDir: "./src"` nhưng
> `include: ["src/**/*", "scripts/**/*"]` → `npx tsc --noEmit` **luôn** báo 33 lỗi
> `TS6059`. Lỗi này **có sẵn từ trước** (do `scripts/ai-eval.ts`), không phải do
> H2. Cần dùng `npx nest build` hoặc `tsc -p tsconfig.build.json` để kiểm tra
> đúng phần code chạy production.

### 12.6. Bước C, D, E — chỉ viết mã + dry-run

Đã ghi nhận trạng thái: **chưa viết mã, chưa nạp dữ liệu**. Các bước này chỉ tiến hành
sau khi BA chốt câu hỏi `NHÔMTHANH` (mục 11.5) và duyệt file đề xuất mã mới
(`i-de-xuat-ma-moi.xlsx`).

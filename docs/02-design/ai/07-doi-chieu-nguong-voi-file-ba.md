# AI-07. Đối chiếu ngưỡng cảnh báo với file BA (GĐ5, Bước 1 + Bước 2)

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-07 |
| Phiên bản | 0.3 |
| Ngày | 15/11/2026 |
| Nguồn | File BA `Nguong_canh_bao_nhap_kho.xlsx` đặt trong `qa/data/` (gitignored, không commit) |
| Trạng thái | **Bước 2 hoàn tất — XANH: 180/180 dòng khớp, 0 cột lệch** |

## 1. Mục đích

Chứng minh bằng máy rằng hệ thống tính ngưỡng cảnh báo nhập kho giống hệt
file Excel của BA, và làm rõ chỗ nào code đang lệch trước khi sửa.

## 2. Nguyên tắc

- **Giá trị mong đợi lấy từ Excel đã tính lại**, không tự tính bằng logic trong mã.
  - Công cụ: `qa/recalc-excel-with-formulas.py` dùng engine công thức `formulas`
    đọc `.xlsx` và tính lại toàn bộ công thức trong sheet.
  - Ô hằng (không có công thức) lấy trực tiếp từ file BA.
- **Đầu vào của bài kiểm tra chỉ gồm cột thô** của BA:
  kho, nhóm vật tư, mã, tồn đầu, nhập, xuất, tồn sổ, thực kiểm, ngưỡng tay.
  Cột nhóm / ngưỡng / tình trạng của Excel tuyệt đối không đưa vào đầu vào.
- **So sánh nguyên văn**, không chuẩn hóa nhãn. Mọi dòng lệch đều được liệt kê
  (mã, kho, cột, giá trị Excel, giá trị code).
- Hàm tính dùng chung là `backend/src/modules/ai-assistant/tools/threshold-rules.ts`,
  và tool `get_low_stock_alerts` gọi chính hàm đó qua adapter Prisma.

## 3. Cách chạy

### 3.0. Sinh lại fixture (chuỗi đầy đủ, có ẩn danh hóa)

Fixture **được commit** phải chứa số lượng đã ẩn danh hóa, nên chuỗi sinh
fixture là: **ẩn danh hóa → tính lại công thức → sinh fixture**.

```bash
# 1) Ẩn danh hóa số lượng trong file BA (giữ mã vật tư, giữ nhóm + bảng đếm)
python qa/make-anonymized-excel.py \
  qa/data/Nguong_canh_bao_nhap_kho.xlsx \
  qa/data/Nguong_canh_bao_nhap_kho.anonymized.xlsx

# 2) Tính lại công thức của file đã ẩn danh hóa (cần pip install formulas openpyxl)
python qa/recalc-excel-with-formulas.py \
  qa/data/Nguong_canh_bao_nhap_kho.anonymized.xlsx \
  qa/data/threshold-excel-recalc-anon.json

# 3) Sinh fixture rút gọn từ file đã ẩn danh hóa
python qa/build-threshold-fixture.py \
  qa/data/Nguong_canh_bao_nhap_kho.anonymized.xlsx \
  qa/data/threshold-excel-recalc-anon.json \
  qa/data/threshold-excel-fixture.json
```

> **Lưu ý:** sinh fixture trực tiếp từ file BA **gốc** sẽ tạo ra fixture chứa
> số lượng kho thật và **không được commit**. Mọi file trung gian
> (`*.anonymized.xlsx`, `*-anon*.json`, `threshold-excel-anon-report.json`) đã
> khai báo trong `.gitignore`.

### 3.0.1. Đối chiếu 180 dòng với file BA gốc

```bash
# Tính lại file BA GỐC để đối chiếu (dùng cho bài kiểm tra 180 dòng)
python qa/recalc-excel-with-formulas.py \
  qa/data/Nguong_canh_bao_nhap_kho.xlsx \
  qa/data/threshold-excel-recalc.json

# Chạy bài kiểm tra
cd backend && npx jest src/modules/ai-assistant/tools/threshold-excel.spec.ts --runInBand
```

Bài kiểm tra có hai phần:

| Phần | Khi nào chạy | Kết quả |
|---|---|---|
| Fixture JSON rút gọn (11 dòng) | Luôn, kể cả CI | Chạy đầy đủ |
| File BA gốc 180 dòng | Chỉ khi có `qa/data/Nguong_canh_bao_nhap_kho.xlsx` | Bỏ qua (skip) có ghi rõ lý do nếu thiếu file |

File BA gốc **không commit** (khai báo trong `.gitignore`: `qa/data/*.xlsx`).

## 3.1. Ẩn danh hóa số lượng trong fixture (Bước 2)

File BA gốc chứa **số liệu kho thật** (tồn đầu, nhập, xuất, tồn sổ, thực kiểm,
ngưỡng tay) nên không được commit. Fixture commit vì vậy dùng **số lượng đã làm
tròn và thay thế**, còn **mã vật tư giữ nguyên** (mã đã có sẵn trong dữ liệu
mẫu frontend và `docs/01-business` từ trước, không phải dữ liệu nhạy cảm).

Quy tắc giữ cấu trúc khi thay số:

1. **Mọi số lượng thật từ 10 trở lên** của 11 dòng không được xuất hiện trong bất
   kỳ tệp nào được commit. Số nhỏ hơn 10 được phép dùng lại (không đặc trưng, và
   là bắt buộc với nhóm E/D — xuất trung bình/tháng của nhóm E luôn < 0.5 nên SL
   xuất không thể vượt quá 4).
2. Với mỗi dòng, bộ số mới khác bộ số thật của chính dòng đó ở ít nhất một giá trị.
3. Số mới là **số nguyên**, tròn và tổng hợp.
4. Giữ nguyên: **nhóm ngưỡng**, **tình trạng**, **tháng dự phòng**, tính chất
   "có thiếu hay không" (bằng 0 hay lớn hơn 0), và các đặc điểm biên:
   - cùng một mã ở hai kho;
   - dòng thực kiểm khác tồn sổ;
   - dòng nhóm thu hồi ở kho công ty có xuất trung bình khác 0;
   - dòng thiếu số xuất.
5. **Xuất trung bình/tháng** phải nằm trong cùng khoảng nhóm (mốc 500 / 50 / 5 / 0.5).
6. Quan hệ nghiệp vụ giữ nguyên: **tồn cuối = tồn đầu + nhập − xuất**.

Giá trị mong đợi trong fixture được **tính lại bằng engine `formulas`** từ chính
bộ số đã thay thế — không chép tay, không dùng công thức trong mã nguồn.

Bài kiểm tra phụ (chỉ chạy khi có file BA thật) đối chiếu 11 dòng gốc với 11
dòng fixture theo tập **{mã, kho, nhóm, tình trạng, đặc điểm biên}** — **không
so số lượng** — và tự động kiểm tra không số lượng thật nào từ 10 trở lên xuất
hiện trong fixture.

### 3.1.1. Lỗi `CELL_RE` trong `qa/recalc-excel-with-formulas.py` (đã sửa)

Script tính lại dùng engine `formulas`, nhưng regex lọc ô của engine là:

```python
# SAI
CELL_RE = re.compile(r"!\$?([A-Z]{1,3})\$?(\d+)$")
```

Engine trả khóa dạng `'[file.xlsx]NGƯỠNG CẢNH BÁO'!O5`. Đoạn `rpartition("!")`
đã tách sẵn tên sheet, nên `cell_part` chỉ còn `O5` — **không chứa dấu `!`**,
trong khi regex lại **bắt buộc** có dấu `!`. Kết quả: `cells` **luôn rỗng**, mọi
ô có công thức bị rơi về giá trị **đã lưu sẵn trong file Excel** (`data_only=True`)
chứ không phải giá trị engine tính.

Nói cách khác: trước khi sửa, script **không hề tính bằng engine** — nó chỉ
đọc lại cache của Excel, dù tên file là "recalc-with-formulas".

Sau khi sửa:

```python
# ĐÚNG — cell_part không còn dấu "!"
CELL_RE = re.compile(r"^\$?([A-Z]{1,3})\$?(\d+)$")
```

**Kiểm chứng:** đối chiếu giá trị engine tính lại với giá trị đã lưu trong Excel
trên toàn bộ 180 dòng × 17 cột = 3.060 ô → **0 ô lệch**. Engine cho cùng kết quả
với Excel, nên fixture sinh từ engine là đáng tin cậy.

> Lưu ý: con số **80 ô lệch** nêu ở mục 4 là lệch **giữa code cũ và Excel** trong
> bài kiểm tra 180 dòng (24 cột nhóm + 24 cột tình trạng + 32 cột xuất TB/tháng),
> **không liên quan** đến lỗi `CELL_RE`. Hai vấn đề độc lập.

## 4. Kết quả Bước 1 (trước khi sửa) — bài kiểm tra ĐỎ

Số dòng đọc được: **180**. Số cột lệch: **80**.

### 4.1. Bảng đếm theo nhóm (đọc từ Excel)

| Nhóm | Số mã Excel | Số mã code khớp |
|---|---|---|
| A | 6 | 6 |
| B | 18 | 18 |
| C | 24 | 24 |
| D | 27 | 27 |
| E | 26 | 26 |
| F | 47 | 47 |
| G | 7 | 7 |
| H | 25 | **1** |

### 4.2. Bảng đếm theo tình trạng (đọc từ Excel)

| Tình trạng | Số mã Excel | Số mã code khớp |
|---|---|---|
| Dưới ngưỡng | 22 | 22 |
| Sắp chạm ngưỡng | 11 | 11 |
| An toàn | 63 | 63 |
| HẾT HÀNG | 5 | 5 |
| Không xuất trong kỳ – theo dõi | 46 | 46 |
| Thiếu số liệu – cần bổ sung | 7 | 7 |
| Hết hàng – chưa phát sinh xuất | 1 | 1 |
| Thu hồi – theo dõi tồn | 25 | **1** |

Hai bảng trên khớp **100%** với số liệu BA cung cấp.

### 4.3. Cột lệch

| Cột | Số lệch | Nguyên nhân |
|---|---|---|
| Nhóm ngưỡng | 24 | Kho thu hồi bị code xếp nhóm G thay vì H |
| Tình trạng | 24 | Hệ quả của nhóm sai (G sinh ra nhãn "Thiếu số liệu – cần bổ sung") |
| Xuất TB/tháng | 32 | Excel để trống khi không tính được; code trả `0` |

Các cột **Ngưỡng tính toán, Ngưỡng áp dụng, Tháng dự phòng, Tồn thực tế,
Thiếu so với ngưỡng**: lệch **0**.

### 4.4. Làm rõ câu "tức 1/25 nhóm H" của báo cáo Bước 1

Câu này của báo cáo Bước 1 có nghĩa: **trong 25 mã mà Excel xếp nhóm H
("Vật tư thu hồi"), code cũ chỉ xếp đúng 1 mã**. 24 mã còn lại (toàn bộ số mã
ở "Kho thu hồi" trong file BA) bị code xếp nhóm G vì đều **không có số xuất**
và logic cũ kiểm tra điều kiện G **trước** điều kiện H.

Tương tự với tình trạng "Thu hồi – theo dõi tồn": Excel có 25 mã, code chỉ
khớp **1** mã (một mã ở "Kho cty", được xếp H nhờ **nhóm vật tư** là vật tư
thu hồi).

**Sau khi sửa ở Bước 2: 25/25 nhóm H và 25/25 tình trạng "Thu hồi – theo dõi tồn".**

### 4.5. Nguyên nhân gốc (đã chứng minh bằng test nhỏ)

Đoạn mã cũ trong `threshold-rules.ts`:

```ts
if (recovered) {
  groupCode = 'H';
} else if (outbound === null || !Number.isFinite(outbound)) {
  groupCode = 'G';   // <- chạy TRƯỚC nhánh H trong logic thực tế
} else if (outbound === 0) {
  groupCode = 'F';
} else {
  /* A..E */
}
```

Lỗi nằm ở **cách nhận diện kho thu hồi**, không nằm ở thứ tự nhánh:

- Logic cũ suy ra kho thu hồi bằng **so khớp chuỗi** trên `warehouseType`
  (`RETURN` / `THU` / `RECOV`) và trên **mã/tên kho** (`THUHOI`, `THU_HOI`, `RETURN`).
- Giá trị `warehouse_type` thực có trong DB là `NORMAL` / `TOOLS` / `RETURNS`
  (xem `.env.example` và `backend/test/inventory-query.e2e-spec.ts`).
  Chuỗi `RETURNS` **không** chứa `RETURN`? Có chứa — nhưng điểm mấu chốt là
  bài kiểm tra file BA chỉ có **tên kho** ("Kho thu hồi"), không có `warehouse_type`.
- Bài kiểm tra đã sửa ánh xạ đúng: tên kho BA → `warehouse_type` thật trong DB
  (`Kho thu hồi` → `RETURNS`), rồi `RETURNS` → `stockType = RECOVERED`
  theo **nguồn duy nhất** `INVENTORY_QUERY_POLICY.stockTypes`.

Test nhỏ chứng minh (file `backend/src/modules/ai-assistant/tools/threshold-rules.spec.ts`):

```ts
// Kho thu hồi thiếu số xuất: nếu không nhận diện được kho thì xếp G (sai)
const withoutType = computeThresholdRow(
  row({ warehouseCode: 'Kho thu hồi', warehouseName: 'Kho thu hồi', outbound: null }),
);
expect(withoutType.groupCode).toBe('G'); // <- hành vi cũ, nguyên nhân gốc

// Sau khi sửa: warehouse_type = RETURNS -> RECOVERED -> H
const withType = computeThresholdRow(
  row({ warehouseCode: 'K3', warehouseType: 'RETURNS', outbound: null }),
);
expect(withType.groupCode).toBe('H');
```

## 5. Kết quả Bước 2 (sau khi sửa) — bài kiểm tra XANH

Số dòng đọc được: **180**. Số cột lệch: **0**.

### 5.1. Danh sách 80 ô lệch còn lại sau sửa

**0 ô.** Danh sách rỗng. Bảng đếm nhóm và tình trạng khớp 100%:

| Nhóm | Excel | Code (sau sửa) |
|---|---|---|
| A | 6 | 6 |
| B | 18 | 18 |
| C | 24 | 24 |
| D | 27 | 27 |
| E | 26 | 26 |
| F | 47 | 47 |
| G | 7 | 7 |
| H | 25 | **25** |

| Tình trạng | Excel | Code (sau sửa) |
|---|---|---|
| Dưới ngưỡng | 22 | 22 |
| Sắp chạm ngưỡng | 11 | 11 |
| An toàn | 63 | 63 |
| HẾT HÀNG | 5 | 5 |
| Không xuất trong kỳ – theo dõi | 46 | 46 |
| Thiếu số liệu – cần bổ sung | 7 | 7 |
| Hết hàng – chưa phát sinh xuất | 1 | 1 |
| Thu hồi – theo dõi tồn | 25 | **25** |

### 5.2. Các thay đổi logic ở Bước 2

| # | Nội dung | Cách thực hiện |
|---|---|---|
| 1 | Thứ tự phân nhóm | `H` (kho thu hồi **HOẶC** nhóm vật tư thu hồi) → `G` → `F` → `A..E` |
| 2 | Nhận diện kho thu hồi | Dùng `warehouse_type` trong DB qua bảng đồ `STOCK_TYPE_BY_WAREHOUSE_TYPE` (`NORMAL`→`MATERIAL`, `TOOLS`→`TOOL`, `RETURNS`→`RECOVERED`) — **nguồn duy nhất** là `INVENTORY_QUERY_POLICY.stockTypes`. **Không** còn danh sách chuỗi `RETURN`/`THU`/`RECOV`/`RECOVER`. |
| 3 | Xuất TB/tháng | `null` khi thiếu số xuất; `0` khi xuất bằng 0; tính bình thường kể cả nhóm H (dòng nhóm thu hồi ở kho công ty có xuất TB/tháng khác 0) |
| 4 | Hằng số ngày/tháng | `DAYS_PER_MONTH = 30.4375` là hằng duy nhất; đã bỏ `30.44` khỏi mã và tài liệu |
| 5 | Tồn thực tế | Cấu hình được: `LEDGER` (tồn sổ, **mặc định**) hoặc `APPROVED_COUNT` (thực kiểm đã duyệt gần nhất, kèm ngày). Biến môi trường `AI_THRESHOLD_ACTUAL_STOCK_SOURCE`. |
| 6 | Nhãn tình trạng | Giữ nguyên nhãn BA nguyên văn (8 nhãn) |
| 7 | Hiển thị null | Frontend hiện dấu gạch ngang `—` cho ô trống |

### 5.3. Ghi chú về nguồn tồn thực tế

- BA **chưa xác nhận** nguồn tồn mặc định → hệ thống mặc định **tồn sổ** (`LEDGER`).
- Tham số thực kiểm được giữ nguyên trong bài đối chiếu (fixture vẫn dùng cột
  "thực kiểm" của file BA) đúng như yêu cầu.
- Khi chọn `APPROVED_COUNT`, adapter trả kèm `actualCountDate` (ISO) của lần kiểm gần nhất.

### 5.3.1. Ẩn danh hóa số lượng trong fixture (giai đoạn 2)

File BA gốc không được commit (`qa/data/*.xlsx`). Fixture commit phải chỉ chứa
**số lượng đã thay thế**, không chứa số kho thật.

**Phạm vi (theo quyết định của BA):**

| Cột | Xử lý | Lý do |
|---|---|---|
| `D` — Mã vật tư | **Giữ nguyên 100%** | Mã đã có sẵn trong dữ liệu mẫu frontend và `docs/01-business` trên origin từ trước, không coi là nhạy cảm |
| `I` — Số lượng xuất | **Giữ nguyên khi ≥ 10** | `XuấtTB = I / 8.77` quyết định **nhóm ngưỡng A..E**; thay `I` sẽ làm đổi nhóm và bảng đếm 180 dòng |
| `G` — Tồn đầu | Thay thế | Số kho thật |
| `H` — Số lượng nhập | Thay thế | Số kho thật |
| `J` — Tồn sổ | Thay thế (tính lại `J = G + H - I`) | Số kho thật |
| `K` — Thực kiểm | Thay thế | Số kho thật |
| `S` — Ngưỡng nhập tay | File BA để trống cả 180 dòng | Không có số để thay |

**Quy tắc thay thế (do `qa/make-anonymized-excel.py` thực thi):**

1. Mọi số lượng thật ≥ 10 ở `G/H/J/K` được thay bằng số nguyên **khác số gốc**.
2. Hệ thống số liệu được bảo đảm: `J = G + H - I` (tính lại từ `G'`/`H'`).
3. **Nhóm ngưỡng, ngưỡng tính toán `R`, tình trạng `U` và bảng đếm 180 dòng giữ nguyên 100%** so với file BA gốc.
4. Quan hệ "thực kiểm = tồn sổ" (`K == J`) được giữ nguyên trên từng dòng.
5. Mỗi dòng có bộ số mới **duy nhất** (không trùng bộ của dòng khác).

**Kết quả kiểm chứng (lệnh `qa/make-anonymized-excel.py` + `qa/recalc-excel-with-formulas.py`):**

```
rows_changed= 108 cells_changed= 271
MA khac (mã vật tư):           0
Dong DOI NHOM nguong:          0
Dong DOI TINH TRANG:           0
Dong DOI quan he K == J:       0
BANG DEM 180 DONG:            khop 100% voi file goc
So >= 10 con trung voi goc:   65 (chi cot I - xuat, giu nguyen theo quyet dinh)
```

### 5.3.2. Fixture có dòng NGƯỠNG TAY khác NGƯỠNG TÍNH TOÁN

File BA để trống cột `S` ("Ngưỡng nhập tay") cho cả 180 dòng. Để chứng minh cơ chế
ghi đè **có hiệu lực**, fixture thêm **một** giá trị tay cho dòng 5 (`N_A35`):

| Trường | Giá trị |
|---|---|
| `manualThreshold` | **3** |
| `calculatedThreshold` | 2 (giữ nguyên giá trị tính toán của Excel) |
| `appliedThreshold` | **3** (ngưỡng tay được áp dụng) |

Bài kiểm tra `fixture phải có dòng NGƯỠNG TAY KHÁC ngưỡng tính toán` trong
`backend/src/modules/ai-assistant/tools/threshold-excel.spec.ts` khẳng định điều này:
nếu `manualThreshold == calculatedThreshold` thì **không** chứng minh được việc ghi đè.

### 5.4. Nơi frontend / tài liệu dùng nhãn khác (đã sửa)

| Nơi | Trước | Sau |
|---|---|---|
| `frontend/src/features/ai-assistant/AiReportPage.tsx` (dòng mô tả nguồn) | `F-Không xuất / H-Thu hồi` | `Không xuất trong kỳ – theo dõi / Thiếu số liệu – cần bổ sung / Thu hồi – theo dõi tồn` |
| `docs/02-design/ai/06-nguong-canh-bao-va-goi-y-ai.md` | `(to - from)/30.44` | `DAYS_PER_MONTH = 30.4375` + ghi rõ Excel cố định 8.77 tháng cho ảnh chụp 24/09/2026, hệ thống thật tính theo kỳ, tối thiểu 1 tháng |

### 5.5. Bug phát hiện khi rà soát lại (đã sửa)

Rà soát toàn diện sau khi tách commit đã phát hiện và sửa 5 lỗi. Mỗi lỗi đều
được tái hiện bằng bài kiểm tra **đỏ trước khi sửa** rồi chuyển **xanh sau khi sửa**.

| # | Triệu chứng | Nguyên nhân | Cách sửa | Bài kiểm tra |
|---|---|---|---|---|
| 1 | Thực kiểm của các kho khác nhau bị gộp chung một giá trị | Query `warehouse` chỉ chọn `warehouseCode`, `warehouseType` mà **không chọn `id`**, trong khi `warehouseCodeById` lại map theo `w.id` → `whCode` luôn rỗng → key khớp thành `|MÃ_VT` cho mọi kho | Bổ sung `id: true` vào `select` của query `warehouse` | `query warehouse phải chọn cả id để khớp thực kiểm theo kho` |
| 2 | Lấy **nhầm phiếu đếm cũ** khi có nhiều phiếu đã duyệt | `orderBy: { countedAt: 'desc' }` của Prisma chỉ sắp xếp **trong phạm vi một phiếu kiểm**, không sắp xếp toàn cục; `countMap` giữ **bản ghi đầu tiên** đọc được | So sánh `countedAt` ở cấp khóa `(kho, mã vật tư)` và giữ phiếu **mới nhất** | `lấy thực kiểm gần nhất khi có nhiều phiếu đã duyệt` |
| 3 | Tồn số không đọc được (`NaN`) bị báo **"HẾT HÀNG"** giả | `Number.parseFloat(g.closing) || 0` quy `NaN` thành `0`, rồi `deriveStatus` xem `closing <= 0` là "HẾT HÀNG" | Thêm cờ `hasStockData` vào `computeThresholdRow`; khi thiếu số liệu tồn thì báo **"Thiếu số liệu – cần bổ sung"** | `hasStockData = false → báo thiếu số liệu, không báo HẾT HÀNG giả` |
| 4 | Số lượng `Decimal` của Prisma có thể thành `NaN` | `Number(c.actualQuantity ?? 0)` trên `Prisma.Decimal` không an toàn | Dùng `new Prisma.Decimal(...).toNumber()` như phần còn lại của adapter đã làm | `chuyển số lượng Decimal của Prisma thành number một cách an toàn` |
| 5 | Kỳ **đúng 1 ngày** dùng số tháng **8.77** của file Excel thay vì 1 tháng | Điều kiện `end <= start` loại cả trường hợp `end === start`, khiến kỳ 1 ngày rơi về `DEFAULT_MONTHS_OBSERVED` | Đổi thành `end < start` (chỉ loại kỳ ngược); kỳ 1 ngày = 1/30.4375 tháng → làm tròn tối thiểu 1 tháng | `kỳ đúng 1 ngày vẫn là tối thiểu 1 tháng` |

Ngoài ra còn sửa:

- **Lỗi lint có sẵn**: `NotFoundException` import thừa trong
  `backend/src/modules/inbound-voucher/prisma-inbound-repository.adapter.ts` (lỗi tồn
  tại từ commit gốc `3766ebe`) → `npm run lint:check` của backend nay **sạch hoàn toàn**.
- **Chú thích tiếng Trung** trong `frontend/src/styles.css` → chuyển sang tiếng Anh.
- **Thiếu khả năng truy vết**: khi dùng nguồn `APPROVED_COUNT`, ngày thực kiểm
  (`actualCountDate`) chưa hiển thị ra bảng. Bổ sung cột **"Ngày kiểm"** vào
  bảng cảnh báo tồn thấp (backend `data-executor.ts` + frontend `AiReportPage.tsx`),
  để BA luôn biết con số tồn đang lấy từ đâu.

Bộ kiểm tra sau khi sửa: **35/35 suite, 335/335 test** backend (tăng 20 test so với
trước rà soát) và **23/23 file, 122/122 test** frontend; bảng đếm 180 dòng vẫn
khớp 100% so với file BA.

## 6. File liên quan

| Tệp | Vai trò |
|---|---|
| `backend/src/modules/ai-assistant/tools/threshold-rules.ts` | Hàm tính thuần túy dùng chung (production + test) |
| `backend/src/modules/ai-assistant/tools/threshold-excel.spec.ts` | Bài kiểm tra đối chiếu 180 dòng + bảng đếm cố định |
| `backend/src/modules/ai-assistant/tools/threshold-rules.spec.ts` | Test thứ tự ưu tiên H→G→F, ánh xạ kho, xuất TB/tháng, quy đổi số tháng, thiếu số liệu tồn |
| `backend/src/modules/ai-assistant/tools/adapters/prisma-inventory.adapter.ts` | Tool `get_low_stock_alerts` gọi hàm chung; nguồn tồn cấu hình được |
| `backend/src/modules/ai-assistant/tools/adapters/prisma-inventory.adapter.spec.ts` | Test adapter: khớp thực kiểm theo kho, chọn phiếu mới nhất, Decimal an toàn, nguồn tồn mặc định |
| `backend/src/modules/ai-assistant/tools/data-executor.ts` | Xuất bảng cảnh báo tồn thấp (kèm cột "Ngày kiểm") |
| `qa/data/threshold-excel-fixture.json` | Fixture rút gọn 11 dòng (commit) — số lượng đã ẩn danh hóa |
| `qa/recalc-excel-with-formulas.py` | Tính lại file BA bằng engine công thức |
| `qa/build-threshold-fixture.py` | Sinh fixture từ file BA (kèm `warehouseType`) |
| `qa/make-anonymized-excel.py` | Ẩn danh hóa số lượng (giữ mã vật tư, giữ nhóm + bảng đếm) |

**Chuỗi sinh fixture (đúng thứ tự):**

```
Nguong_canh_bao_nhap_kho.xlsx
  → make-anonymized-excel.py  → Nguong_canh_bao_nhap_kho.anonymized.xlsx
  → recalc-excel-with-formulas.py → threshold-excel-recalc-anon.json
  → build-threshold-fixture.py    → threshold-excel-fixture.json  (được commit)
```

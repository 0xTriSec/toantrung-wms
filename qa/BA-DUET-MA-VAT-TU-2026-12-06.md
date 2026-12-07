# Gửi BA — Đề xuất ánh xạ mã vật tư (Bước A) — 2026-12-06 (lần 3)

> **Trạng thái: NHÁP, chờ BA xác nhận.** Chưa ghi bất kỳ dữ liệu nào vào hệ thống.
> Toàn bộ kết quả nằm ở file `.csv` / `.xlsx` để BA mở kiểm tra.

**Ba chốt đã được BA chấp nhận:** R4 (guard phát sinh) · 46 vs 33 (chênh lệch do R5/R6) · NHOMTHANH/NHÔMTHANH.
**5 việc làm rõ thêm đã xử lý xong** (mục 2–6).

---

## 1. Tóm tắt

| Chỉ số | Số |
|---|---|
| Tổng dòng bảng kê | 930 |
| Mã khớp danh mục chuẩn (R1) | 46 → **42 dòng `de_xuat`** (4 bị R6 ghi đè) |
| Dòng cần BA điền mã | **423** (`can_ba_dien`) |
| Dòng loại (chứng từ hợp đồng/báo giá) | 317 (`loai_tru_chung_tu`) |
| Dòng tên lệch | 126 (`ten_lech`) |
| Ứng viên gộp mã | 16 nhóm / 39 mã |
| **Mã mới đề xuất tạo** | **408 mã** (nhóm 1: **118**, nhóm 2: **290**) |
| Mã thập phân khớp / chưa khớp | 8 / 13 |
| **Nhóm va chạm mã** | **2 nhóm / 4 dòng** |

---

## 2. Câu hỏi 1 — Thập phân: 8 + 13 = 21, nhưng BA nêu 20 mã

**Không có mã thừa.** File `Vat_tu_thap_phan.xlsx` đúng 20 dòng (STT 1–20).
21 dòng là do bảng kê nhập có **2 mã khác nhau cùng trỏ về 1 vật tư**:

| Mã bảng kê | Tên bảng kê | Chuẩn hoá | Có trong file BA? |
|---|---|---|---|
| `NHOMTHANH` | Nhôm thanh | NHOMTHANH | ✅ STT 15 |
| `NHÔMTHANH` | Nhôm thanh 96 | NHOMTHANH | ❌ (chỉ có trong bảng kê) |

`NHÔMTHANH` nhập 49 / xuất 69; `NHOMTHANH` nhập 156 / xuất 168.

> ⚠️ **Đây là 2 mã SỔ KHÁC NHAU** → đã báo `va_cham_ma` (mục 5), **KHÔNG coi là cùng vật tư**.

> **Câu hỏi cho BA:** `NHÔMTHANH` ("Nhôm thanh 96") có phải **cùng** vật tư với
> `NHOMTHANH` ("Nhôm thanh") không?
>
> - Nếu **CÓ** (chỉ khác cách viết) → gộp về `NHOMTHANH`, giữ làm **biet danh**.
> - Nếu **KHÁC** (96 là kích thước riêng) → tách thành mã mới `NHOMTHANH96`,
>   **và cho biết mã mới có cần là thập phân không**:
>   - `NHOMTHANH` (ĐVT **CÂY**) → đã nằm trong 20 mã thập phân của BA.
>   - `NHÔMTHANH` (nhập 49 / xuất 69) → **hiện chưa** được đánh dấu thập phân.

---

## 3. Phân loại `ten_lech` — **đủ 182 dòng**, mỗi dòng một loại

File `d-ten-lech.csv` có **182 dòng ứng viên R7** (trước khi lọc theo trạng thái).
Mỗi dòng **chỉ thuộc 1 loại**. Thứ tự ưu tiên:

| Ưu tiên | Loại | Điều kiện | Số |
|---|---|---|---|
| **1** | `khac_san_pham` | Model code khác nhau (`KP4HC` vs `KP2HC`) **HOẶC** thêm/bớt thành phần khác nhau | **69** |
| **2** | `chi_khac_cach_viet` | Chỉ khác ký tự "phụ" (màu, đơn vị, hành trình, thương hiệu) hoặc **tiều tố loại hàng** | **86** |
| **3** | `khac_kich_thuoc` | Chỉ còn số kích thước / model | **27** |
| | | **Tổng** | **182** ✅ |

**Tiều tố loại hàng được bỏ trước khi so sánh:** "Bộ xử lý ", "Máy xử lý ",
"Máy xử lý dữ liệu hình ảnh tự động ", "Thay ", "Sửa ", "Lắp ", "Theo ", "Đầu ".
→ "Bộ xử lý Colorlight A35" và "Colorlight A35" là **CÙNG vật tư**.

**Phân bố 182 dòng theo trạng thái cuối:**

| Trạng thái | Số | Ý nghĩa |
|---|---|---|
| `ten_lech` | **126** | Còn lại — BA phải xác nhận |
| `de_xuat` | **35** | R1 đã khớp mã → chỉ là **biet danh**, tự động ghi alias |
| `loai_tru_chung_tu` | **15** | Chứng từ hợp đồng / báo giá (R4) — không phải vật tư |
| `ung_vien_gop` | **4** | R6 — chờ kế toán kho xác nhận gộp |
| *(không có trong mapping)* | **2** | Mã `BG`/`BGSC` không nằm trong bảng kê |

---

## 4. 69 dòng `khac_san_pham` — có phải dòng đã khớp mã chuẩn không?

**Câu hỏi của BA:** nếu dòng đó có `catalog_code` thì chuyển về `can_ba_dien`, không để `de_xuat`.

**Trước khi sửa: 38/108 dòng có `catalog_code`** (28 `de_xuat`, 3 `ung_vien_gop`, 7 `can_ba_dien`).

**Sau khi sửa: 0/69 dòng có `catalog_code`** → **0 dòng bị chuyển**.

**Lý do:** 38 dòng đó thực ra **không khác sản phẩm** — chỉ khác ở **tiều tố loại hàng**
("Bộ xử lý Colorlight A35" vs "Colorlight A35"). Sau khi bỏ tiều tố → `chi_khac_cach_viet`
→ giữ `de_xuat` + ghi alias.

**Để chắc chắn, đã thêm chốt an toàn:** nếu một dòng có `catalog_code` mà phân loại là
`khac_san_pham` → **chuyển `can_ba_dien`** (không để là `de_xuat`).
Hiện **0 dòng** rơi vào nhánh này.

**10 ví dụ `khac_san_pham` còn lại (đều khác sản phẩm thật):**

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

---

## 5. Va chạm mã (`va_cham_ma`) — áp cho **MỌI** mã

Hai mã sổ khác nhau nhưng chuẩn hoá về cùng một mã → **KHÔNG coi là cùng vật tư**, báo cho BA.

Khoá chuẩn hoá dùng cho va chạm **bỏ mọi ký tự phân tách** (dấu gạch, dấu chấm, khoảng trắng),
vì người đọc coi `A1` và `A-1` là một mã.

**Kết quả trên toàn bộ 930 dòng: 2 nhóm va chạm / 4 dòng.**

| Mã chuẩn hoá | Mã sổ gốc | Tên | Trạng thái |
|---|---|---|---|
| `NHOMTHANH` | `NHOMTHANH` | Nhôm thanh | `can_ba_dien` |
| `NHOMTHANH` | `NHÔMTHANH` | Nhôm thanh 96 | `can_ba_dien` |
| `NHDC08L` | `N_HD-C08L` | Card HD-C08L | `can_ba_dien` |
| `NHDC08L` | `N_HDC08L` | Card HDC08L | `can_ba_dien` |

- File riêng: `qa/data/review/k-va-cham-ma.csv`
- Cột mới trong `mapping-proposal.filled.csv`: **`va_cham_ma`**
- Cả 4 dòng → `can_ba_dien` → **chưa tự gộp, chờ BA**

---

## 6. 408 mã đề xuất vs 423 `can_ba_dien` — 14 dòng còn lại

| | Số |
|---|---|
| `can_ba_dien` | **423** |
| ✔ Có trong file đề xuất | **409** |
| ✘ **Không có trong file đề xuất** | **14** |

| Nguyên nhân | Số | Mã |
|---|---|---|
| **R5** — thiết bị bán thẳng theo dự án (màn hình LED / tivi / máy tính) | **12** | `86UL5Q-E`, `GLHCMC-8.04-2026-DNL`, `GSPB039-CA_C5`, `LESCC015-GZ`, `LSBC019-DD`, `LSCC015-GZ_GĐ_3A`, `LSCC015-GZ_GĐ_P410`, `MAYTINH-DELL`, `MHLQ1.5PIHIENLINTHUE`, `MHLQ1.5PIHTECHTHUE`, `MHLQ2HITAYBACA`, `MTB-VNTINH HOA` |
| **R4 (có phát sinh)** — chứng từ hợp đồng nhưng nhập ≠ xuất | **2** | `BG 11.01.2026`, `BGSC 05.01.2026` |

> ⚠️ **Phát hiện quan trọng:** quy tắc R5 cũ ("nhập 1 – xuất 1 – không tồn") **gán nhầm 86 dòng
> vật tư thật** làm "thiết bị bán thẳng" — chỉ vì chúng có số lượng 1
> (`ALU 0.01`, `Dây HDMI 5m`, `Chụp cos V3.5`…). **Một vật tư có số lượng 1 vẫn là vật tư thường.**
>
> **Đã sửa R5:** phải có **dấu hiệu dự án** mới coi là bán thẳng:
> 1. Tên là thiết bị bán thẳng theo dự án (màn hình led, tivi, máy tính, đầu thu, ampli), **HOẶC**
> 2. Tên có mã/ten dự án (`MHL`, `BG`, `BGSC`, `HĐCCTB`, `HĐKT`, `CĐ`, `PCCC`, `GDT`, `HDT`)
>    **VÀ** nhập 1 – xuất 1 – không tồn.
>
> Kết quả: **97 → 12 dòng**.

---

## 7. Trả lời 4 điểm BA đã nêu (giữ nguyên)

### 7.1. 423 mã `can_ba_dien` — **không tự tạo**, sinh file để BA duyệt

File: `qa/data/review/i-de-xuat-ma-moi.xlsx` (bộ lọc, freeze header, sheet hướng dẫn)
+ `i-de-xuat-ma-moi.csv` (UTF-8 **có BOM**).

- **Mã** = mã sổ đã chuẩn hoá · **Tên & ĐVT** = từ bảng kê · **Nhóm gợi ý** = suy ra từ danh mục chuẩn

| Nhóm | Tiêu chí | Số mã |
|---|---|---|
| **1** | tồn cuối > 0 **hoặc** thuộc 180 mã ngưỡng **hoặc** thuộc 20 mã thập phân | **118** |
| **2** | còn lại | **290** |

Cột `trang_thai` để trống — BA điền `da_duyet` / `bo_qua`.
**Chỉ `da_duyet` mới được nạp vào DB.**

### 7.2. 16 nhóm ứng viên gộp — **chưa gộp**

Giữ cả hai mã, ghi quan hệ làm **alias**, chỉ gộp sau khi **kế toán kho xác nhận**.
File: `qa/data/review/b-ung-vien-gop.csv`.

### 7.3. `ten_lech` — **không sửa tên**

Giữ tên danh mục chuẩn làm tên chính, tên sổ ghi làm **biet danh (alias)**.
File: `qa/data/review/j-alias-ten-so.csv` (180 dòng, cột `kieu_lech` để BA lọc).

### 7.4. `SH20X20X1` (mét) vs `SAT20X20X1` (cây) — **không gộp**

Hai mã này **khác ĐVT** (`MET` vs `CAY`) → không đủ điều kiện gộp.
Trong 20 mã thập phân của BA chỉ có **`SH20X20X1`** là thập phân.

---

## 8. File đính kèm

| File | Nội dung |
|---|---|
| `i-de-xuat-ma-moi.xlsx` | **408 mã** đề xuất tạo mới — bộ lọc, cột `trang_thai` |
| `i-de-xuat-ma-moi.csv` | Bản CSV kèm BOM UTF-8 |
| `j-alias-ten-so.csv` | 180 dòng tên sổ → tên danh mục chuẩn (biet danh) |
| `k-va-cham-ma.csv` | **2 nhóm va chạm mã / 4 dòng** |
| `b-ung-vien-gop.csv` | 22 dòng / **16 nhóm** ứng viên gộp |
| `c-chung-tu-hop-dong.csv` | 319 dòng chứng từ + cột lý do phát sinh |
| `d-ten-lech.csv` | **182 dòng** + cột `kieu_lech` (đủ 3 loại) |
| `e-vat-tu-thap-phan.csv` | 21 dòng thập phân |
| `f-thiet-bi-ban-thang.csv` | **12 dòng** thiết bị bán thẳng (đã siết R5) |
| `mapping-proposal.filled.csv` | 930 dòng, đủ cột trạng thái + cột `va_cham_ma` |

Tất cả nằm trong `qa/data/` và `qa/data/review/`.

---

## 9. Trạng thái & bước tiếp theo

- ✅ Bước A — **xong**, chỉ đọc, **0 thay đổi DB**.
- ⏳ **Đang chờ BA xác nhận**: 2 câu hỏi ở mục 2 (về `NHÔMTHANH`) và mục 3–6.
- ⏭️ **Bước B (H2) — nhật ký hoạt động**: không phụ thuộc BA, đã bắt đầu trên nhánh riêng.
  `INBOUND_STATUS_CHANGE` + chi tiết mở rộng + tab lịch sử hoạt động.
- ⏭️ Bước C (H1), D (H3), E (H4): **chỉ viết mã + dry-run, chưa nạp dữ liệu**.

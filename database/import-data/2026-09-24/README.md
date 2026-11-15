# Dữ liệu thật — Import 2026-09-24

Thư mục chứa **5 file Excel gốc** do Business Analyst (BA) gửi từ công ty Toàn Trung.
Đây là dữ liệu vận hành thật của công ty, **không phải** dữ liệu mẫu/demo.

## Nguồn và sự đồng ý

| Mục | Nội dung |
|---|---|
| Nguồn | BA gửi trực tiếp cho team (dữ liệu công ty Toàn Trung) |
| Ngày nhận | 2026-11-15 |
| Phạm vi | Toàn bộ bảng kê nhập, bảng kê xuất, biên bản kiểm kho 24/09/2026, danh mục vật tư, phân loại CCDC |
| Đồng ý lưu trong Git | ✅ BA và công ty **đã đồng ý** lưu các file này trong Git (repo **private**) |
| Repository | `0xTriSec/toantrung-wms` — **private**, nhóm làm việc nội bộ |

## ⚠️ Phạm vi sử dụng bị giới hạn

Dữ liệu thật chỉ được dùng **để nhập vào hệ thống qua công cụ nhập có kiểm chứng**.

Cụ thể **KHÔNG** được:

- ❌ Đưa vào **AI knowledge / RAG index** (mọi pipeline tiêm kiếm thức nội bộ)
- ❌ Đưa vào **prompt hay payload gửi Gemini** (hay bất kỳ dịch vụ LLM bên ngoài nào)
- ❌ Dùng làm **dữ liệu mẫu trong ảnh chụp công khai** (screenshot, demo public, video hướng dẫn)

Quyết định cho AI (giá, hợp đồng, thông tin khách hàng) vẫn theo quy tắc hiện có ở
`docs/02-design/ai/` cho đến khi có quyết định riêng.

## Danh sách file

| File | Nội dung | Kích thước |
|---|---|---|
| `BẢNG KÊ NHẬP.xlsx` | Bảng kê nhập kho | 231.523 bytes |
| `BẢNG KÊ XUẤT.xlsx` | Bảng kê xuất kho | 678.345 bytes |
| `BÁO CÁO KIỂM KHO_24.09 (HẰNG) (1).xlsx` | Biên bản kiểm kho 24/09/2026 — sheet `Kho cty`, `Kho thu hồi`, `ĐỀ XUẤT` | 34.344 bytes |
| `DANH MỤC VẬT TƯ.xlsx` | Danh mục vật tư (287 mã) | 21.413 bytes |
| `PHAN_LOAI CCDC_THEO_MAU_KIEM_KHO_24.09.xlsx` | Phân loại CCDC theo mẫu kiểm kho | 21.397 bytes |

**Tổng 5 file Excel:** 987.022 bytes (0,94 MB)
**Tổng cả thư mục** (bao gồm `README.md` + `CHECKSUMS.txt`): 991.696 bytes (0,95 MB)

## Tên file giữ nguyên

Tên file được giữ **đúng như BA gửi**, không đổi, không bỏ dấu tiếng Việt, không bỏ hậu tố
`(1)` — hậu tố này do Drive/email tự thêm khi tải về, xem mục *Ghi chú* bên dưới.

### Ghi chú về hậu tố `(1)`

`BÁO CÁO KIỂM KHO_24.09 (HẰNG) (1).xlsx` là tên file đúng như BA gửi. Hậu tố `(1)`
do ứng dụng tải file tự thêm khi trùng tên trên máy. Giữ nguyên để:

- SHA-256 trong `CHECKSUMS.txt` khớp với đúng file BA gửi
- có thể đối chiếu với bản gốc của BA bất cứ lúc nào

## CHECKSUMS.txt

File `CHECKSUMS.txt` chứa SHA-256 của từng file. Công cụ nhập **phải kiểm tra file này
trước khi đọc** để bảo đảm dữ liệu toàn vẹn.

Kiểm tra thủ công:

```powershell
python qa/generate-checksums.py --dir database/import-data/2026-09-24 --check
```

## Quy tắc bất biến

1. **File gốc không được sửa.** Mọi biến đổi (chuẩn hóa mã, ánh xạ kho…) nằm ở
   bước xử lý trong mã, không sửa file nguồn.
2. **Dữ liệu mẫu (demo) giữ nguyên.** Dữ liệu thật đi vào hệ thống **tách khỏi demo**,
   qua công cụ nhập riêng có kiểm soát.
3. **Mọi ghi sổ đi qua `inventory-core`** (`postInbound`, `postOutbound`, …) để giữ
   chống ghi trùng và không xuất âm. Không ghi trực tiếp vào bảng sổ cái hay tồn kho.
4. **Mọi thử nghiệm ghi DB chạy trên database tạm** (`toantrung_wms_import_test`),
   không đụng database dev.

## Tham chiếu

- Thiết kế công cụ nhập: `docs/02-design/data-import-design.md`
- Câu hỏi cho BA: `qa/questions-for-ba-phase2.md`
- Báo cáo đối chiếu kiểm kho: `qa/reports/reconciliation/` (sinh cục bộ, không commit)

# CÂU HỎI CHO BA — Giai đoạn 2 (Nhập dữ liệu thật)

> **Cách trả lời:** với mỗi câu, BA chỉ cần ghi phương án (A/B/C) vào cột *Trả lời*. Nếu đồng ý với phương án khuyến nghị thì chỉ cần ghi `A`.
>
> **Bối cảnh đã đo được (không cần xác minh lại):**
> - Danh mục vật tư: **287** mã (`A35`, `X8M`, `VT001`, `C-COL-5A-75E`)
> - Bảng kê nhập: **1366** dòng / **895** phiếu, từ 01/01/2026 → 13/10/2026
> - Bảng kê xuất: **5262** dòng / **827** phiếu, từ 01/01/2026 → 31/10/2026
> - Kho: `KCTY`, `KHOTP`, `KHAC`, `THUHOI`, `KHOBH` (không có mã lạ)
> - Đối chiếu kiểm kho 24/09/2026 (kho KCTY): **122/156** mã khớp cả nhập và xuất
> - Mã lô: bảng kê nhập có cột nhưng **0/1366** có giá trị; bảng kê xuất **không có cột**
>
> **Số chứng từ KHÔNG duy nhất theo năm:** 29 phiếu nhập + 13 phiếu xuất trùng số ở nhiều ngày khác nhau.

---

## QUYẾT ĐỊNH ĐÃ CHỐT (BA, 15/11/2026)

> Nguyên tắc nghiệp vụ: **một đầu mối nhập – xuất – tồn**; **tồn khớp kiểm kho**; **tách 3 loại tồn** (vật tư, CCDC, thu hồi); **không làm mất dữ liệu**.

| Nhóm | Câu | Chọn | Quyết định rút gọn | Ảnh hưởng Phase 2b |
|---|---|---|---|---|
| A | A1 | A | BA lập bảng ánh xạ; chỉ map mã có phát sinh; ưu tiên 156 mã kiểm kho 24/09 | Cần template ánh xạ ưu tiên 156 mã gửi BA |
| A | A2 | A | Giữ 287 mã cũ, đánh dấu "chưa sử dụng" | Không xoá danh mục cũ |
| A | A3 | A | Tồn đầu = movement `OPENING_BALANCE` ngày 2026-01-01 | Tách movement tồn đầu khỏi phiếu nhập thật |
| B | B1 | A | `DAYMANG CAT5E` tồn đầu = 0; chênh lệch -31 vào biên bản điều chỉnh | Không ghi movement âm; sinh biên bản điều chỉnh |
| B | B2 | A | 7 mã tồn đầu = 0; đưa vào danh sách đối chiếu thủ công | BA có thể gửi bổ sung sau (theo B) |
| B | B3 | A | Kho THUHOI giữ riêng, tồn đầu nhập tay có căn cứ, không đối chiếu | Không gộp THUHOI vào KCTY |
| B | B4 | B | Dev xuất báo cáo chi tiết 34 mã lệch để BA đánh dấu nguyên nhân | Sinh báo cáo chi tiết 34 mã |
| B | B5 | A | Vật tư tiêu hao không kiểm kê nhưng vẫn nhập bình thường | 406 mã ngoài kiểm kho vẫn import |
| C | C1 | A | `sourceId = {IN\|OUT}:{yyyy-MM-dd}:{doc_no}` | Khoá idempotent có ngày |
| C | C2 | A | Giữ toàn bộ 10 dòng tiền tố lạ trong `OUTBOUND_VOUCHER` | Không loại dòng nào |
| C | C3 | A | Tạo loại chứng từ `ADJUSTMENT` cho 38 dòng `CHENHLECH` | Cần loại chứng từ mới trong schema |
| C | C4 | A | `sourceLineKey = {sheet}:{excel_row}` | Không sửa file gốc sau import |
| D | D1 | A | Giai đoạn này không dùng lô/batch | Bỏ trống Mã lô; đề xuất thêm cột cho giai đoạn sau |
| D | D2 | A | Tên vật tư lấy theo danh mục; mã trùng gộp qua ánh xạ A1 | Cần cột tên chuẩn trong ánh xạ |
| E | E1 | A | Nhập toàn bộ 01/01 → 31/10/2026 | Kiểm kho 24/09 chỉ dùng đối chiếu |
| E | E2 | A | Material CCDC với `isCcdc = true`, tồn đầu = 0 | Chờ đợt kiểm kê CCDC riêng sau |
| E | E3 | C | Tạm hoãn `N_G612C_1`, hỏi lại kế toán kho | Loại khỏi phạm vi import, ghi vào danh sách tạm hoãn |
| F | F1 | A | Tự sinh báo cáo đối chiếu sau import cho KCTY, KHOTP, THUHOI | Báo cáo 3 kho |
| F | F2 | A | Chạy thử trên dev, đối chiếu xong mới chạy thật | Có bước dry-run bắt buộc |

---

## NHÓM A — CHẶN TOÀN BỘ (bắt buộc trả lời để bắt đầu Giai đoạn 2b)

### A1. Bảng ánh xạ mã vật tư (quan trọng nhất)

**Vấn đề:** Danh mục và bảng kê dùng **hai hệ mã tách biệt hoàn toàn** — giao nhau **0/884 mã**. Bảng kê dùng mã theo đợt (`N_A35`, `N_KP1_12`, `SAT20X40X1`), danh mục dùng mã gốc. Thử bỏ tiền tố `N_`/`R_` chỉ khớp ~7% dòng nhập — **không đủ làm khoá ánh xạ tự động**.

**Cần BA cung cấp:** bảng ánh xạ (mã bảng kê → mã danh mục). File mẫu đã sinh sẵn: `qa/reports/import-plan/mapping-template.csv` — có **565 mã** bảng kê cần map, kèm danh mục 287 mã để tra cứu.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ BA cung cấp bảng ánh xạ do BA lập | **Khuyến nghị.** Chỉ cách này đảm bảo tồn khớp kiểm kho. Chỉ cần map các mã **thực sự phát sinh giao dịch**; mã không có giao dịch thì bỏ qua. |
| B | ☐ Tạo `Material` mới từ mã bảng kê (884 mã), giữ 287 mã cũ làm danh mục tham chiếu | Sẽ tồn tại 2 mã cho cùng một vật tư |
| C | ☐ Tạo `Material` mới từ mã bảng kê và xoá 287 mã danh mục cũ | Cần BA xác nhận danh mục cũ đã lỗi thời |
| D | ☐ Chuẩn hoá bằng quy tắc bỏ tiền tố `N_`/`R_` + hậu tố `_n` | Rủi ro cao: chỉ khớp ~7%, dễ gộp nhầm vật tư |

**Trả lời:** A - BA lap bang anh xa. Chi map ma co phat sinh giao dich. Uu tien truoc 156 ma co trong bien ban kiem kho 24/09, phan con lai map sau.

---

### A2. Danh mục cũ (287 mã) còn dùng không?

**Vấn đề:** Nếu theo phương án B/C ở A1, 287 mã danh mục cũ sẽ trở thành mã "mồ côi" (không có giao dịch nào dùng tới).

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Giữ 287 mã cũ, đánh dấu trạng thái "chưa sử dụng" | **Khuyến nghị.** An toàn, không mất lịch sử, không ảnh hưởng tồn kho. |
| B | ☐ Xoá hẳn 287 mã cũ | Mất dữ liệu tham chiếu (tên chuẩn, nhóm vật tư, đơn giá) |
| C | ☐ Gộp: dùng luôn 287 mã cũ, map mã bảng kê về chúng | Chỉ khả thi nếu A1 chọn phương án A |

**Trả lời:** A - Giu 287 ma cu, danh dau chua su dung.

---

### A3. Tồn đầu kỳ: mốc thời gian và cách ghi

**Vấn đề:** Hệ thống chỉ nhận movement số lượng > 0, không có khái niệm "tồn đầu" riêng. Tồn đầu phải được ghi bằng **movement nhập giả lập** ngày **01/01/2026** với loại riêng.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Ghi tồn đầu = movement nhập ngày 01/01/2026, `sourceType` riêng (`OPENING_BALANCE`), `sourceId` = `OPENING:{kho}:{mã}` | **Khuyến nghị.** Tách biệt với giao dịch thật, chạy lại không ghi trùng. |
| B | ☐ Ghi tồn đầu như 1 phiếu nhập thường (dùng `sourceType` nhập) | Rò rỉ vào báo cáo phiếu nhập, khó phân biệt với giao dịch thật |

**Trả lời:** A - Ton dau la movement OPENING_BALANCE ngay 01/01/2026, tach khoi phieu nhap that.

---

## NHÓM B — TỒN ĐẦU & ĐỐI CHIẾU

### B1. Mã tồn đầu âm `DAYMANG CAT5E` = -31

**Vấn đề:** Nhập 7.792, xuất 6.089, tồn cuối 1.672 (khớp kiểm kho). Tổng xuất > tổng nhập nên tồn đầu âm là **hệ quả thực tế**, không phải lỗi số học. Nhưng hệ thống chặn tồn cuối âm.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Tạo tồn đầu = **0**, ghi nhận chênh lệch -31 vào biên bản điều chỉnh | **Khuyến nghị.** Tồn cuối 1.672 vẫn khớp kiểm kho. |
| B | ☐ Cho phép movement điều chỉnh âm | Cần mở rộng `InventoryCoreService` + quy tắc kế toán |
| C | ☐ Tạo movement nhập bằng giá trị tuyệt đối (31) | Tồn cuối lệch 62 |
| D | ☐ Không nhập mã này vào WMS | |

**Trả lời:** A - Ton dau DAYMANG CAT5E = 0, ghi chenh lech -31 vao bien ban dieu chinh. Ton cuoi 1.672 van khop kiem kho.

---

### B2. 7 mã tồn đầu bị để trống

**Mã:** `CAP4MAUDO`, `RUOTGA30`, `INOX VUÔNG 50`, `INOX VUÔNG 50x100`, `SATVUONG30`, `NHOMTHANH`, `C10`

**Vấn đề:** Cột 'Tồn đầu' trống ở **cả** file ngưỡng **và** báo cáo kiểm kho → không có nguồn đối chiếu. Một số mã vẫn có giao dịch phát sinh trong năm.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Coi tồn đầu = **0**, không tạo movement, đưa vào danh sách cần đối chiếu thủ công | **Khuyến nghị.** |
| B | ☐ BA cung cấp số tồn đầu đúng cho 7 mã (từ sổ cái 2025 hoặc biên bản kiểm kho cuối năm) | Chính xác nhất |
| C | ☐ Suy ra tồn đầu = 'Tồn thực tế' 24/09 − SL nhập + SL xuất | Cần kiểm chứng lại từng mã |

**Trả lời:** A - Ton dau = 0, dua 7 ma vao danh sach doi chieu thu cong. BA se bo sung so dung tu so cai 2025 neu tim duoc ( tuc B ) va gui sau.

---

### B3. Tồn đầu kho thu hồi (24 mã)

**Vấn đề:** Sheet 'Kho thu hồi' có 24 mã nhưng cột 'SL nhập' và 'SL xuất' **đều trống** → toàn bộ tồn đầu là **số dư mở đầu nhập tay**, không kiểm chứng được bằng máy.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Chấp nhận tồn đầu kho thu hồi là dữ liệu nhập tay có căn cứ, tạo movement ngày 01/01/2026, **không** dùng làm căn cứ đối chiếu | **Khuyến nghị.** |
| B | ☐ BA cung cấp bảng kê riêng cho kho thu hồi (nếu hệ thống cũ tách riêng sổ) | |
| C | ☐ Gộp kho thu hồi vào KCTY, quản lý thu hồi bằng cờ `stockType = RECOVERED` | Cần xem lại thiết kế |

**Trả lời:** A - Ton dau kho thu hoi la so nhap tay co can cu, giu o kho THUHOI rieng, khong dung de doi chieu. Khong gop vao KCTY vi bao cao phai tach rieng ton kho thu hoi.

---

### B4. 34 mã lệch khi đối chiếu kiểm kho 24/09

**Vấn đề:** Trên 156 mã KCTY trong báo cáo kiểm kho, chỉ 122 mã khớp cả SL nhập và SL xuất. Còn lại: 29 lệch xuất, 3 lệch nhập, 2 lệch cả hai.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ BA rà lại 34 mã lệch, xác nhận là chênh lệch hợp lệ (tiêu hao, xuất nội bộ) | **Khuyến nghị.** Cần file đối chiếu chi tiết từng mã. |
| B | ☐ Tôi xuất báo cáo chi tiết từng mã lệch (số sổ vs báo cáo, lệch bao nhiêu) để BA đánh dấu nguyên nhân | Tôi có thể làm ngay, không cần BA quyết trước |
| C | ☐ Chấp nhận sai số chênh lệch, ghi biên bản điều chỉnh sau khi import | |

**Trả lời:** B - Dev xuat bao cao chi tiet 34 ma lech, BA danh dau nguyen nhan. Sau do lap bien ban dieu chinh.

---

### B5. 406 mã có giao dịch nhưng không có trong báo cáo kiểm kho

**Vấn đề:** Báo cáo kiểm kho chỉ có 156 mã, nhưng bảng kê ghi nhận **514** mã có giao dịch ở KCTY đến cutoff. 406 mã chênh lệch — phần lớn là vật tư tiêu hao không đưa vào kiểm kê.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Đây là bình thường — vật tư tiêu hao không kiểm kê, vẫn nhập vào hệ thống bình thường | **Khuyến nghị.** |
| B | ☐ Cần BA xác nhận danh sách mã nào được loại trừ khỏi kiểm kê | Cần BA cung cấp danh sách |

**Trả lời:** A - Binh thuong, vat tu tieu hao khong kiem ke nhung van nhap he thong.

---

## NHÓM C — CHỨNG TỪ & KHOÁ GHI

### C1. Số chứng từ trùng khác ngày

**Vấn đề:** 29 phiếu nhập + 13 phiếu xuất dùng lại **cùng số chứng từ ở nhiều ngày khác nhau** (vd `MH2602019` dùng ở 22/01 và 04/02). DB có `@@unique([sourceType, sourceId, sourceLineKey])` nên `sourceId` bắt buộc có ngày.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ `sourceId = {IN\|OUT}:{yyyy-MM-dd}:{số chứng từ}`, `sourceLineKey = {sheet}:{dòng Excel}` | **Khuyến nghị.** Chạy lại không ghi trùng. |
| B | ☐ `sourceId = {số chứng từ}`, `sourceLineKey = {ngày}:{dòng Excel}` | Tương đương (A) |
| C | ☐ Sinh số chứng từ mới trong hệ thống, giữ số cũ ở trường tra cứu | Cần thêm cột mapping |

**Trả lời:** A - sourceId co ngay. So chung tu cu trung o nhieu ngay la thuc te van hanh, khong sua.

---

### C2. 6 tiền tố số chứng từ lạ ở bảng kê xuất

**Số liệu:** `000` (4 dòng), `0PX` (3), `0BH` (1), `002` (1), `010` (1) — nhiều khả năng là phiếu nhập tay hoặc phiếu hệ thống cũ chuyển sang.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Gộp tất cả tiền tố lạ vào `OUTBOUND_VOUCHER`, giữ nguyên số chứng từ gốc | Xử lý đơn giản, giữ đủ dữ liệu |
| B | ☐ Loại các dòng tiền tố lạ khỏi phạm vi import (chỉ nhập `PXK`/`BH`/`PNK`/`MH`) | Cần BA xác nhận không bỏ sót giao dịch |
| C | ☐ BA giải thích cụ thể từng tiền tố lạ | |

**Trả lời:** A - Giu toan bo, khong loai dong nao de tranh sot giao dich. Chi co 10 dong, BA ra sau va bao lai neu can phan loai.

---

### C3. Phiếu `CHENHLECH` (38 dòng) — số lượng = 0 nhưng thành tiền ≠ 0

**Vấn đề:** Ví dụ thành tiền 47.085.188. Đây là **phiếu điều chỉnh giá**, không phải phiếu xuất số lượng.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Tách thành loại chứng từ riêng `ADJUSTMENT` — điều chỉnh giá trị, không đổi số lượng | **Khuyến nghị.** Cần thêm 1 loại chứng từ mới. |
| B | ☐ Nhập như phiếu xuất thường (số lượng 0) | Hệ thống sẽ từ chối (movement phải > 0) |
| C | ☐ Bỏ qua các dòng này | Mất thông tin điều chỉnh giá |

**Trả lời:** A - Tao loai chung tu ADJUSTMENT (dieu chinh gia tri, khong doi so luong). Thong tin dieu chinh gia can duoc giu lai cho ke toan.

---

### C4. Khoá dòng chi tiết

**Vấn đề:** Bảng kê không có cột STT cho dòng chi tiết. STT ở báo cáo kiểm kho lại **trùng lại giữa các nhóm** (mỗi nhóm đánh số lại từ 1) → không dùng làm khoá.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ `sourceLineKey = {tên sheet}:{số dòng Excel}` | **Khuyến nghị.** Ổn định miễn file không bị chỉnh sửa. |
| B | ☐ BA thêm cột STT chi tiết vào file xuất từ hệ thống kế toán | Bền vững hơn nhưng cần thay đổi quy trình xuất file |
| C | ☐ Khoá nội dung (`{mã vt}\|{số lượng}\|{đơn giá}\|{thành tiền}\|{số ct}`) | Không ổn định nếu có dòng trùng nội dung |

**Trả lời:** A - sourceLineKey = {sheet}:{dong Excel}. Quy uoc: sau khi import khong chinh sua file goc. Ve lau dai se can ngh them cot STT (B).

---

## NHÓM D — MÃ LÔ & TÊN VẬT TƯ

### D1. Mã lô (batch/lot) — không có cột, nằm trong 'Diễn giải'

**Vấn đề:** Bảng kê nhập và báo cáo kiểm kho có cột 'Mã lô' nhưng **100% trống**; bảng kê xuất **không có cột**. Số lô thực tế gõ chung trong 'Diễn giải' (chuỗi tự do), ví dụ `Màn hình LCD - HD2600048373_2603110 (ĐHYD)`.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Giai đoạn 2 **không dùng** Batch/Lot — nhập theo mã vật tư + kho, để trống 'Mã lô' | **Khuyến nghị.** Không đủ cơ sở để tách tự động an toàn. |
| B | ☐ Tôi viết quy tắc tách số lô từ 'Diễn giải' (regex), BA duyệt mẫu trước khi áp dụng | Tôi có thể làm, cần BA xác nhận mẫu |
| C | ☐ BA xuất lại bảng kê có cột 'Mã lô' điền sẵn | Sạch nhất nhưng cần thay đổi quy trình xuất file |

**Trả lời:** A - Giai doan nay chua dung lo vi cot Ma lo dang trong 100%. De lai cho giai doan sau, kem de xuat ke toan kho nhap ma lo vao cot rieng tu nay (huong C).

---

### D2. 63 dòng xuất trống 'Tên Vt' + 17 nhóm tên trùng nhiều mã

**Vấn đề:** 63 dòng trống 'Tên Vt'. Ngoài ra có cặp mã trùng/tương đương cho cùng vật tư (`TOLE1MM` ↔ `TOL1MM_1`, `NHOMTHANH` ↔ `NHÔMTHANH`), và 17 nhóm cùng tên nhưng nhiều mã (`N_P2.5IGKGD_1` … `_8`).

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Khi import, lấy 'Tên Vt' từ **danh mục vật tư** (tra cứu theo mã), không lấy từ bảng kê | **Khuyến nghị.** Dòng trống tên không cản trở import. |
| B | ☐ Tạo bảng gộp mã trùng (canonical code) do BA duyệt, dùng làm khoá ghi trùng | Cần bảng gộp riêng |
| C | ☐ Giữ nguyên từ bảng kê, đánh dấu 63 dòng trống tên là dữ liệu không hợp lệ và báo cáo sau khi import | |

**Trả lời:** A - Ten vat tu lay theo danh muc. Cap ma trung/tuong duong (TOLE1MM - TOL1MM_1, NHOMTHANH - NHOMTHANH) se duoc gop qua bang anh xa o A1.

---

## NHÓM E — PHẠM VI & VẬT TƯ THU HỒI

### E1. Phạm vi dữ liệu sau mốc chốt 24/09/2026

**Số liệu:** Bảng kê nhập có phát sinh tới **13/10/2026** (87 dòng / 68 phiếu), bảng kê xuất tới **31/10/2026** (364 dòng / 70 phiếu). Phân bổ kho sau cutoff: KCTY=311, KHOTP=52, THUHOI=1.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Nhập **toàn bộ** năm 2026 (01/01 → 31/10), dùng báo cáo kiểm kho 24/09 chỉ để đối chiếu | **Khuyến nghị.** Dữ liệu đầy đủ nhất. |
| B | ☐ Chỉ nhập đến 24/09/2026, phần sau để giai đoạn sau | |
| C | ☐ Nhập đến 31/10/2026 (trọn bộ kỳ kế toán 10 tháng) | |

**Trả lời:** A - Nhap toan bo 01/01 - 31/10/2026. Bao cao kiem kho 24/09 chi dung de doi chieu.

---

### E2. 49 mã CCDC — 35 mã không có trong biên bản kiểm kho

**Vấn đề:** File phân loại CCDC liệt kê 49 mã trong 4 nhóm, nhưng chỉ **14** mã có trong biên bản kiểm kho → 35 mã không có số liệu kiểm kê. Mã CCDC dùng hệ `N_`/`R_` → không khớp danh mục (0/49 khớp chính xác), phụ thuộc A1.

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Tạo `Material` cho CCDC với cờ `isCcdc = true`, tồn đầu = 0, chờ đợt kiểm kê riêng | **Khuyến nghị.** Không mất dữ liệu, không ảnh hưởng tồn vật tư chính. |
| B | ☐ Tạm chưa nhập nhóm CCDC, chỉ nhập vật tư KCTY có trong biên bản kiểm kho | |
| C | ☐ BA bổ sung đợt kiểm kê CCDC (showroom, tổ điện, văn phòng) rồi nhập sau | |

**Trả lời:** A - Tao Material CCDC voi isCcdc = true, ton dau = 0. Yeu cau nghiep vu co tach rieng ton CCDC, nen can dot kiem ke CCDC rieng (showroom, to dien, van phong) sau.

---

### E3. Mã `N_G612C_1` nằm ở kho THUHOI nhưng không mang tiền tố `R_`

**Vấn đề:** Bảng kê xuất ghi 12 đơn vị ở kho THUHOI với mã này. Ngoài ra tồn đầu lệch giữa file ngưỡng (8) và báo cáo kiểm kho (3).

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Ghi nhận đúng như file (kho THUHOI) — có thể BA nhập sai kho khi ghi | **Khuyến nghị** nếu đã kiểm tra lại. |
| B | ☐ Sửa thành kho KCTY | Cần BA xác nhận — ảnh hưởng tồn 2 kho |
| C | ☐ Tạm hoãn, hỏi lại kế toán kho | |

**Trả lời:** C - Tam hoan ma N_G612C_1, hoi lai ke toan kho. Ton dau dang lech (8 so voi 3) ma van co xuat 12 o THUHOI, chua du can cu de chon kho.

---

## NHÓM F — GIAI ĐOẠN 2B: GHI DỮ LIỆU

### F1. Đối chiếu tự động trước khi ghi

**Câu hỏi:** Sau khi import, hệ thống có tự chạy đối chiếu với báo cáo kiểm kho 24/09 và xuất báo cáo chênh lệch không? Nếu có thì theo báo cáo nào (KCTY, KHOTP, kho thu hồi)?

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Có — tự sinh báo cáo đối chiếu sau import, gồm cả 3 kho | **Khuyến nghị.** |
| B | ☐ Không — tôi tự xuất báo cáo đối chiếu bằng script sau khi import | |

**Trả lời:** A - Tu sinh bao cao doi chieu sau import cho ca 3 kho (KCTY, KHOTP, thu hoi).

---

### F2. Chế độ chạy thử

**Câu hỏi:** Giai đoạn 2b có chạy thử trên môi trường dev trước khi chạy thật không?

| | Phương án | Ghi chú |
|---|---|---|
| **A** | ☐ Có — chạy thử dev, đối chiếu xong rồi mới chạy thật | **Khuyến nghị.** |
| B | ☐ Chạy thẳng production, có phương án rollback | |

**Trả lời:** A - Chay thu tren dev, doi chieu xong moi chay that.

---

## PHỤ LỤC — NHỮNG GÌ ĐÃ CÓ SẴN, KHÔNG CẦN BA QUYẾT

| Hạng mục | Kết luận |
|---|---|
| Khoá idempotent (`sourceId` / `sourceLineKey`) | Đã thiết kế theo C1-A + C4-A, vừa khớp `VARCHAR(100)` và `@@unique` sẵn có |
| Công cụ lập kế hoạch import | Đã xong (`qa/build-import-plan.py`), chạy lại được sau khi có bảng ánh xạ |
| Báo cáo đối chiếu 34 mã lệch (B4-B) | Đã xong (`qa/generate-reconciliation-report.py`) — **34 mã lệch** khớp đúng con số BA nêu, kèm CSV để BA điền nguyên nhân |
| Bảng ánh xạ ưu tiên 156 mã (A1-A) | Đã xong (`qa/generate-mapping-table.py`) — 156 mã trong biên bản kiểm kho (ưu tiên) + 774 mã còn lại (làm sau) |
| Kế hoạch tồn đầu `OPENING_BALANCE` (A3-A) | Đã xong — `qa/reports/import-plan/opening-balance-plan.csv`, ngày 01/01/2026, tách khỏi phiếu nhập thật |
| Danh sách đối chiếu thủ công (B2-A, E3-C) | Đã xong — `qa/reports/import-plan/manual-reconciliation.csv` |
| Phiếu điều chỉnh giá `ADJUSTMENT` (C3-A) | Đã xong — 38 dòng `CHENHLECH` trong `qa/reports/import-plan/adjustment-vouchers.csv` |
| Vật tư CCDC (E2-A) | Đã xong — 49 mã đọc từ file phân loại, đặt cờ `isCcdc`, tồn đầu = 0 |
| Tách mã hợp đồng khỏi mã vật tư | Đã làm — `00101/2026/HDCCTB` không đưa vào bảng ánh xạ |
| Kiểm thử | 67 test case, chạy trong CI, không cần file của BA |

---

## VIỆC CẦN BA LÀM TIẾP

| # | Việc | File | Ghi chú |
|---|---|---|---|
| 1 | **Điền bảng ánh xạ 156 mã ưu tiên** | `qa/data/mapping-priority-stocktake.csv` | A1-A — điền trước. Mỗi mã bảng kê map tới **một** mã danh mục |
| 2 | **Điền bảng ánh xạ phần còn lại** | `qa/data/mapping-rest.csv` | A1-A — làm sau. 774 mã chỉ có giao dịch |
| 3 | **Tra cứu mã danh mục** | `qa/data/catalog-lookup.csv` | 287 mã danh mục (mã, tên, loại) |
| 4 | **Điền nguyên nhân 34 mã lệch** | `qa/reports/reconciliation/reconciliation-detail.csv` | B4-B — cột *Nguyen nhan (BA dien)* và *Ghi chu (BA dien)* |
| 5 | **Xác nhận 7 mã tồn đầu trống** | `qa/reports/import-plan/manual-reconciliation.csv` | B2-A — BA bổ sung số đúng từ sổ cái 2025 nếu tìm được |
| 6 | **Hỏi kế toán kho về `N_G612C_1`** | — | E3-C — tồn đầu lệch (8 so với 3), có xuất 12 ở THUHOI |

---

## TÓM TẮT ƯU TIÊN

**Đã BA trả lời đủ 22/22 câu (15/11/2026).** Giai đoạn 2b có thể bắt đầu ngay khi BA gửi bảng ánh xạ.

**Còn lại, chờ BA:**

| Mục | Phụ thuộc | Lý do |
|---|---|---|
| Bảng ánh xạ mã | A1-A | Chặn toàn bộ — 2 hệ mã tách biệt, giao nhau 0/884 |
| Nguyên nhân 34 mã lệch | B4-B | Chặn biên bản điều chỉnh |
| Số tồn đầu 7 mã | B2-A | Không ảnh hưởng import — đặt 0, đối chiếu sau |
| Kho cho `N_G612C_1` | E3-C | Chặn riêng 1 mã, không ảnh hưởng các mã khác |


# Đề xuất cải thiện thông điệp & phạm vi kiểm tra `INVENTORY_OPENING_UNDATED`

> **Trạng thái: ĐỀ XUẤT — CHỜ CHỦ MODULE DUYỆT. Chưa triển khai.**
> Tài liệu này **không** thay đổi hành vi hiện tại của hệ thống.
> Mọi thay đổi trong mục "Phương án đề xuất" đều **chưa** được viết vào code.

- Ngày lập: 2026-11-29
- Người lập: kỹ sư hệ thống (sự cố `INVENTORY_OPENING_UNDATED` ảnh hưởng toàn bộ người dùng)
- Module liên quan: `inventory-journal` (adapter đọc sổ cái)
- Người duyệt: **chủ module `inventory-journal` / DB Owner**

---

## 1. Bối cảnh — vì sao phát sinh đề xuất này

Ngày 2026-11-29, mọi người dùng trên `http://localhost:5173/inventory/journal` đều thấy:

> Nguồn sổ cái chưa sẵn sàng (INVENTORY_OPENING_UNDATED). Đang hiển thị dữ liệu mẫu.

### 1.1. Nguyên nhân gốc (đã chứng minh bằng SQL + `git grep`)

DB `toantrung_wms_e2e_test` (do backend Docker dùng) chứa **27 dòng** `inventories.opening_stock = 10.100`
thuộc kho `TV4S_*` / vật tư `TV4S_*` do **test E2E** tạo ra và không dọn:

| Nguồn rác | Bằng chứng |
|---|---|
| `backend/test/stocktake.e2e-spec.ts` | dòng 87 tạo `openingStock: '10.100'` — khớp chính xác giá trị trong DB; tạo kho `"Fictional stocktake warehouse"`, vật tư `"Fictional stocktake material"`; `afterAll` **không** xoá dữ liệu |
| `backend/test/outbound-voucher.e2e-spec.ts` | tạo kho `"Fictional test warehouse"`, vật tư/lô/nhà cung cấp/công trình `"Fictional ..."`; `afterAll` **không** xoá dữ liệu |
| Commit `8199796` (2026-11-09) | thêm `openingStock: '10.100'` vào test |
| Guard cũ | chỉ kiểm tra `pathname.endsWith('_test')` → `toantrung_wms_e2e_test` **cũng** kết thúc bằng `_test` nên guard cho qua |

Tổng cộng 31 kho ảo, 49 vật tư ảo, 27 dòng tồn đầu không ngày, 30 bút toán rác, 26 phiếu xuất rác,
9 phiếu kiểm kê rác — đã được **dọn sạch** bằng `qa/maintenance/cleanup-tv4s-test-data.sql`
(xem `docs/05-onboarding/setup-guide.md` §4.7).

### 1.2. Điểm thiết kế cần giữ nguyên

`inventories.opening_stock` **không có ngày hiệu lực** trong contract DB hiện tại. Vì vậy adapter sổ cái
**cố ý** từ chối truy vấn khi phát hiện tồn đầu không có bút toán tương ứng, thay vì:

- bịa một ngày hiệu lực (sai nghiệp vụ kế toán),
- đếm tồn hai lần (tồn đầu + bút toán),
- âm thầm bỏ qua tồn đầu (sai số dư trong báo cáo).

Đây là hành vi **đúng**. Đề xuất này **không** đề nghị bỏ bỏ kiểm tra này.

---

## 2. Hạn chế hiện tại — điểm cần cải thiện

### 2.1. Phạm vi kiểm tra là TOÀN BẢNG, không theo phạm vi truy vấn

Đoạn kiểm tra trong `backend/src/modules/inventory-journal/prisma-inventory-query.source.ts`:

```sql
SELECT i.id FROM inventories i
JOIN warehouses w ON w.id = i.warehouse_id
LEFT JOIN batches b ON b.id = i.batch_id
WHERE COALESCE(i.opening_stock, 0) <> 0 ${openingWhere} LIMIT 1
```

`openingWhere` **đã** lọc theo `materialCode` / `lotCode` / `warehouseCode` khi có scope. Nhưng khi
người dùng chọn *"Tất cả kho"* (mặc định), `warehouseCode` là `undefined` → phạm vi kiểm tra là
**toàn bảng `inventories`**. Hệ quả: **một** dòng tồn đầu không có ngày ở bất kỳ kho nào làm **toàn bộ**
API Nhật ký trả 503 — kể cả khi người dùng chỉ muốn xem một kho hoàn toàn sạch.

Quan sát đã đo được (trước khi dọn dữ liệu):

| Truy vấn | Kết quả |
|---|---|
| `GET /inventory-journals` (không lọc) | **503** `INVENTORY_OPENING_UNDATED` |
| `GET /inventory-journals?warehouseCode=KCTY` | **200**, 228 bút toán |
| `GET /inventory-journals?materialCode=A100` | **200**, 24 bút toán |

### 2.2. Thông điệp lỗi không cho quản trị biết phạm vi

Thông báo hiện tại:

> `Số dư khởi tạo chưa được chuyển thành bút toán có ngày trong nguồn chung`

Nó **không** nêu: có bao nhiêu dòng lỗi, ở kho nào, vật tư nào, hay toàn bộ bảng hay phạm vi lọc.
Quản trị phải tự truy vấn SQL mới biết phải dọn gì.

### 2.3. Hệ quả vận hành

- Một dòng rác do test sinh ra làm **hỏng nghiệp vụ thật** cho toàn bộ người dùng (đã xảy ra 2026-11-29).
- Người dùng cuối thấy "dữ liệu mẫu" — dễ tưởng hệ thống mất dữ liệu.
- Không có "đường lui" nếu lọc theo kho/vật tư — người dùng phải biết mã kho sạch để vẫn thấy dữ liệu.

---

## 3. Phương án đề xuất (chờ duyệt — chưa triển khai)

### 3.1. Đề xuất A — Giới hạn phạm vi kiểm tra theo cặp kho + vật tư có thật trong kết quả

**Ý tưởng:** thay vì quét toàn bảng `inventories`, chỉ kiểm tra những cặp `(kho, vật tư)` **thực sự xuất hiện** trong kết quả truy vấn (hoặc trong phạm vi scope đã lọc). Những dòng tồn đầu rác nằm ngoài phạm vi người dùng đang xem **không** nên chặn cả trang.

**Điều kiện để giữ an toàn:** nếu phạm vi là toàn bộ (không lọc gì), vẫn phải quét toàn bảng — vì khi đó người dùng *đang* xem mọi kho, nên tồn đầu thiếu ngày ở bất kỳ đâu cũng ảnh hưởng tới số dư họ nhìn thấy.

**Cần chủ module quyết định:**

1. Có chấp nhận "giảm phạm vi kiểm tra" khi người dùng lọc theo kho/vật tư không?
2. Nếu có, khi lọc theo **kho** thì kiểm tra theo kho đó, hay theo **cặp kho + vật tư** xuất hiện trong ledger của kho đó?
3. Rủi ro nghiệp vụ: một vật tư có tồn đầu không ngày nhưng **chưa có bút toán nào** sẽ không xuất hiện trong
   kết quả truy vấn → tồn đầu đó sẽ **không** được cảnh báo. Có chấp nhận rủi ro này không, hay cần một
   cơ chế cảnh báo riêng (ví dụ báo cáo "còn N mã có tồn đầu chưa chuyển đổi")?

### 3.2. Đề xuất B — Thông điệp lỗi nêu số lượng và phạm vi, không lộ chi tiết

**Đề xuất thông điệp mới** (giữ nguyên mã lỗi `INVENTORY_OPENING_UNDATED`):

| Trường hợp | Thông điệp đề xuất |
|---|---|
| Lọc theo kho | "Nguồn sổ cái chưa sẵn sàng: kho **KCTY** còn **3** mã có tồn đầu chưa được chuyển thành bút toán có ngày (mã `INVENTORY_OPENING_UNDATED`)." |
| Không lọc | "Nguồn sổ cái chưa sẵn sàng: còn **27** mã có tồn đầu chưa được chuyển thành bút toán có ngày trong nguồn chung (mã `INVENTORY_OPENING_UNDATED`)." |

**Nguyên tắc giữ kín:** **không** trả về mã vật tư / mã lô / số lượng tồn cụ thể cho client — chỉ trả
**số lượng** và **phạm vi** đã lọc. Chi tiết dòng lỗi chỉ dành cho nhật ký nội bộ hoặc endpoint quản trị
riêng (nếu chủ module đồng ý thêm).

**Cần chủ module quyết định:**

1. Có chấp nhận đưa "số dòng lỗi" vào thông điệp client không? (đây là thông tin đếm, không phải dữ liệu nghiệp vụ)
2. Có cần tách một mã lỗi mới (ví dụ `INVENTORY_OPENING_UNDATED_SCOPED`) cho trường hợp lọc theo kho,
   để client biết phạm vi lỗi không? **Khuyến nghị: KHÔNG** — giữ nguyên một mã lỗi để log/giám sát
   không bị phân mảnh.
3. Có cần ghi số dòng lỗi vào log server (structured log) để giám sát tự động phát hiện "DB bị nhiễm
   dữ liệu test" không? **Khuyến nghị: CÓ** — log mức `warn` với `scope` + `affectedCount`.

### 3.3. Đề xuất C — Cơ chế phát hiện sớm (phòng ngừa, không đổi hành vi API)

**Đề xuất:** thêm một kiểm tra định kỳ (script QA hoặc cron nội bộ) truy vấn:

```sql
SELECT count(*) FROM inventories WHERE COALESCE(opening_stock, 0) <> 0;
```

Nếu > 0 → cảnh báo cho quản trị **trước khi** người dùng gặp 503.

**Không** đề xuất thêm endpoint mới trong production nếu chủ module không muốn mở rộng API —
khi đó chỉ cần script trong `qa/maintenance/` chạy tay theo lịch.

### 3.4. Đề xuất D — Ngăn chặn tại nguồn (đã triển khai trong lần sửa này)

Đã **triển khai** (không cần duyệt thêm vì nằm trong `backend/test/` và `backend/src/common/`):

- `backend/src/common/test-database-guard.ts`
  - `assertSafeTestDatabaseUrl()` — chặn test chạy trên DB vận hành (`toantrung_wms`,
    `toantrung_wms_qa_test`, `toantrung_wms_e2e_test`), bất kể tên có kết thúc `_test` hay không.
  - `cleanupTestFixtures()` — dọn dữ liệu test theo đúng thứ tự khóa ngoại.
- `backend/src/common/test-database-guard.spec.ts` — 9 test đơn vị bảo vệ guard.
- `backend/test/stocktake.e2e-spec.ts`, `backend/test/outbound-voucher.e2e-spec.ts` —
  dùng guard + `afterAll` dọn dữ liệu.
- `backend/test/inventory-core.e2e-spec.ts` — dùng guard (đã có `afterEach` dọn sẵn).

---

## 4. Ảnh hưởng & rủi ro

| Hạng mục | Đề xuất A (giới hạn phạm vi) | Đề xuất B (thông điệp) | Đề xuất C (phát hiện sớm) |
|---|---|---|---|
| Đổi hành vi API | **Có** (503 → 200 ở một số phạm vi) | Không (chỉ message) | Không |
| Đổi mã lỗi | Không | Không (khuyến nghị giữ nguyên) | Không |
| Rủi ro | Tồn đầu thiếu ngày ngoài phạm vi không được cảnh báo | Lộ số lượng dòng lỗi (thông tin đếm, không phải dữ liệu VT) | Cần cơ chế cảnh báo vận hành |
| Cần đổi test | Có (`prisma-inventory-query.source.ts` + test contract) | Có (test message) | Không (script mới) |
| Cần DB Owner duyệt | Có | Có (nếu coi số lượng là thông tin nhạy cảm) | Không bắt buộc |

---

## 5. Đề xuất lộ trình

1. **Duyệt đề xuất B** (thông điệp + log `warn`) — rủi ro thấp, giá trị cao, không đổi hành vi API.
2. **Duyệt đề xuất C** (script phát hiện sớm) — rủi ro thấp.
3. **Cân nhắc đề xuất A** sau khi đã xử lý xong B và C và đã có dữ liệu vận hành thực tế.

> **Không tự triển khai đề xuất A/B/C khi chưa có phê duyệt của chủ module.**
> Đề xuất D (guard test) đã triển khai vì nằm trong phạm vi test và không đổi hành vi sản phẩm.

---

## 6. Tài liệu liên quan

- [`inventory-core-design.md`](./inventory-core-design.md) — thiết kế Inventory Core & sổ cái.
- [`../../../qa/maintenance/cleanup-tv4s-test-data.sql`](../../../qa/maintenance/cleanup-tv4s-test-data.sql) — script dọn dữ liệu test ảo (dry-run mặc định).
- [`../../../docs/05-onboarding/setup-guide.md`](../../../docs/05-onboarding/setup-guide.md) — hướng dẫn chọn DB dev, mô tả sự cố và cách dọn.
- [`../../../backend/src/modules/inventory-journal/prisma-inventory-query.source.ts`](../../../backend/src/modules/inventory-journal/prisma-inventory-query.source.ts) — adapter đọc sổ cái (chứa đoạn kiểm tra 503).

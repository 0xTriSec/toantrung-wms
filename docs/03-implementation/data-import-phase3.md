# Giai đoạn 3 — Công cụ nhập dữ liệu thật

Trạng thái: **HOÀN TẤT KỸ THUẬT — CHỜ BA DUYỆT BẢNG ÁNH XẠ MÃ**

| Mục | Nội dung |
|---|---|
| Nhánh | `feature/data-import-phase4` (từ `origin/develop` @ `da54405`) |
| Mã nguồn | `backend/scripts/data-import/` (7 file) |
| Lệnh | `npm run import:real` (backend) |
| Kiểm thử | `npm run import:real:test` — 51 test, tất cả pass |
| Database thử nghiệm | `toantrung_wms_import_test` |

---

## 1. Cấu trúc công cụ

| File | Trách nhiệm |
|---|---|
| `excel-reader.ts` | Đọc + chuẩn hóa 5 file Excel; xác minh SHA-256; dò file theo mẫu (không phụ thuộc tên file) |
| `mapping.ts` | Đọc bảng ánh xạ CSV; phân giải mã vật tư theo quy tắc A1/E3 |
| `plan-builder.ts` | Lập kế hoạch thuần túy (không đụng DB); tách posting theo kho |
| `apply-plan.ts` | Ghi sổ qua `InventoryCoreService`; idempotent; mỗi posting 1 transaction |
| `reconciliation.ts` | Đối chiếu tồn kho với biên bản kiểm kho; phát hiện tồn âm |
| `report-writer.ts` | Ghi báo cáo CSV/JSON |
| `import-cli.ts` | CLI: `--dry-run` (mặc định) / `--apply` / `--verify` |

## 2. Chế độ chạy

```bash
# KHO — chỉ đọc, KHÔNG ghi gì (mặc định)
npm run import:real -- --data-dir ../database/import-data/2026-09-24 \
                      --mapping ../qa/data/mapping-priority-stocktake.csv

# GHI THẬT — chỉ chạy được trên DB kết thúc bằng "_test"
npm run import:real -- --data-dir ../database/import-data/2026-09-24 \
                      --mapping ../qa/data/mapping-proposal.csv \
                      --apply --database toantrung_wms_import_test \
                      --confirm IMPORT --actor ketoankho01 --verify
```

**Bảo vệ an toàn:**

- Mặc định là **khô** — không `--apply` thì không có ghi DB nào.
- `--apply` bắt buộc có `--database` **kết thúc bằng `_test`**; từ chối `toantrung_wms`.
- Bắt buộc `--confirm IMPORT` và `--actor` (tài khoản `ACTIVE` trong DB).
- CHECKSUMS phải khớp 5/5 file, nếu lệch thì **dừng trước khi đọc**.
- `--verify` sinh báo cáo đối chiếu + danh sách tồn âm.

## 3. Số liệu đo trên dữ liệu thật

### 3.1 Nguồn

| Hướng | Phiếu | Dòng giao dịch | Kho |
|---|---|---|---|
| Nhập | 927 | 1.366 | KCTY, KHOTP, KHAC, THUHOI |
| Xuất | 979 | 5.224 | KCTY, KHOTP, KHAC, THUHOI |
| Danh mục | — | 287 mã | — |
| Kiểm kho 24/09 | — | 170 dòng | KCTY + THUHOI |

Sau cutoff `2026-09-24`: **nhập 87 dòng / 68 phiếu** (tới 13/10), **xuất 364 dòng / 70 phiếu** (tới 31/10).

### 3.2 Phát hiện thiết kế mới (cần BA xác nhận)

**127 phiếu xuất và 3 phiếu nhập có phát sinh ở nhiều kho trong cùng một phiếu.**

Ví dụ `PXK2601001` (05/01/2026) xuất **31 dòng từ 3 kho**: `KHAC` (2), `KHOTP` (3), `KCTY` (26).

`inventory-core` kiểm tra idempotent theo cặp `(sourceType, sourceId)` và **mỗi `sourceId` chỉ ghi cho một kho**. Với định dạng C1 gốc (`{IN|OUT}:{ngày}:{số}`), 127 phiếu sẽ lỗi `409 INVENTORY_SOURCE_ALREADY_POSTED`.

→ Đã bổ sung mã kho vào `sourceId`:
```
{IN|OUT}:{yyyy-MM-dd}:{doc_no}:{warehouse_code}
```
Mỗi cặp `(phiếu, kho)` là một posting riêng. Cần BA xác nhận (câu Q10).

### 3.3 Mức độ chặn của bảng ánh xạ mã

| Trạng thái | Số mã | Ghi chú |
|---|---|---|
| Đề xuất tự động | **37** | máy sinh, BA chỉ cần xác nhận |
| Cần BA điền | **729** | không suy luận được — **đây là điều kiện tiên quyết** |
| Hợp đồng / báo giá | 164 | có dấu `/` — không phải mã vật tư |

→ Chỉ **4,8%** dòng giao dịch map được tự động. Phát hiện quan trọng: **287 mã trong danh mục là mẫu số**, còn bảng kê dùng mã biến thể (`N_KP1_7`, `N_A-350AK-5_15`…). Giả định "danh mục 287 mã bao phủ dữ liệu" **không đúng**.

## 4. Kết quả chạy thử trên `toantrung_wms_import_test`

| Lần chạy | Phiếu ghi mới | Phiếu replay | Phiếu lỗi | Dòng ghi thêm |
|---|---|---|---|---|
| 1 (DB rỗng) | 153 | 0 | 41 | 156 |
| 2 | 2 | 153 | 39 | 2 |
| 3 | **0** | **155** | 39 | **0** |
| 4 | **0** | **155** | 39 | **0** |

→ **Idempotent đạt yêu cầu**: từ lần 3 trở đi không ghi thêm dòng nào.
→ Kiểm tra DB: `158 dòng = 158 source_line_key` (không trùng lặp).

Lỗi còn lại:

| Lỗi | Số | Nguyên nhân |
|---|---|---|
| `INSUFFICIENT_STOCK` | 38 | Thiếu tồn nhập vì 729 mã chưa map → xuất bị chặn đúng quy tắc "không xuất âm" |
| `MATERIAL_NOT_FOUND` | 1 | `OPENING_BALANCE` tham chiếu mã kiểm kho chưa map (`N_*`) |

## 9. P1.2 — tồn đầu phân giải mã bảng kê (2026-11-16)

`planOpeningBalance` trước đây ghi thẳng mã kiểm kho (`N_A35`, `R_X_1`) vào voucher
tồn đầu mà không qua `resolveMaterial`, nên `MATERIAL_NOT_FOUND` ở bảng trên là
lỗi code chứ không phải thiếu dữ liệu.

- `resolveMaterial` nay bóc tiền tố `N_`/`R_` cả khi không có hậu tố số (`N_A35` → `A35`).
- Dòng tồn đầu không phân giải được không còn im lặng: ghi vào `openingRejected`
  (tách riêng khỏi `readLines` để giữ bất biến `plannedLines + rejectedLines +
  afterCutoffLines = readLines`), và xuất hiện trong `import-rejected.csv`,
  `import-summary.json` (`openingRejectedLines`) cùng audit log dry-run/apply.
- Kế thừa: `planOpeningBalance(rows, warehouse)` không truyền mapping/catalog →
  catalog rỗng → mọi dòng bị loại. Các test cũ đã truyền catalog tường minh
  để giữ ngữ nghĩa "chỉ dòng tồn đầu khác 0".

## 5. Báo cáo đối chiếu

`--verify` sinh 4 file trong `qa/reports/import/`:

| File | Nội dung |
|---|---|
| `import-summary-*.json` | Tổng số liệu |
| `import-rejected-*.csv` | Từng dòng bị loại kèm lý do |
| `import-reconciliation-*.csv` | Đối chiếu tồn cuối với biên bản kiểm kho |
| `import-negative-stock-*.csv` | Các thời điểm tồn âm |

Với 37 mã đề xuất: **2/170 dòng khớp**, 163 dòng hệ thống chưa có dữ liệu (vì mã chưa map), 11 lần tồn âm.

## 6. Tài liệu thiết kế đã cập nhật

`docs/02-design/data-import-design.md`:

- §8.2 — bổ sung mã kho vào `sourceId` + số liệu 127/3 phiếu nhiều kho + câu hỏi Q10.
- §9 — **sửa lỗi số liệu**: trước ghi "nhập 4 dòng / xuất 3 dòng" sau cutoff, thực tế là **87 / 364** (khớp `qa/questions-for-ba-phase2.md` E1).
- §14 — 8 mục thay đổi cần duyệt (thêm mục xác nhận `sourceId`).
- §16.1 — thêm Q10, đánh số lại Q11–Q16.

## 7. Việc còn lại — cần BA

1. **Điền bảng ánh xạ 729 mã** trong `qa/data/mapping-proposal.csv` (cột `catalog_code`).
   - Chạy `python qa/propose-mapping.py` để sinh lại đề xuất.
   - Cột `de_xuat_ma` có 37 giá trị sẵn — chỉ cần xác nhận.
2. **Xác nhận Q10**: thêm mã kho vào `sourceId`.
3. **Xác nhận `OPENING_BALANCE`** dùng chung kiểu ghi `INBOUND_VOUCHER` (hiện tại) — hay cần kiểu riêng?
4. **Chốt cutoff chạy thật**: `2026-09-24` (đối chiếu) hay `2026-10-31` (toàn bộ năm, theo E1).

## 8. Quy tắc bảo mật đã áp dụng

- Dữ liệu thật **không** đưa vào log/ảnh chụp công khai.
- Báo cáo chỉ chứa mã vật tư và số liệu tồn — không chứa tên khách hàng/đối tác.
- CHECKSUM bắt buộc khớp trước khi đọc — phát hiện file bị sửa.
- Mặc định khô; ghi thật chỉ trên DB `_test`; cần xác nhận tường minh.

## 10. P1.4 — seed NCC + công trình từ bảng kê (2026-11-16, PR #79)

Mục tiêu: có dữ liệu chủ cho `GET /suppliers` và `GET /project-sites`
để chính sách `outbound-approval.policy` kiểm tra đối tác/công trình hợp lệ.

- `excel-reader.ts`: đọc thêm 3 cột `Mã KH` → `partnerCode`,
  `Mã SPCT` → `projectCode`, `Mã HĐ` → `contractCode`.
- Mới `partners-projects.ts`:
  `planPartnersProjects` thuần túy (không đụng DB) gom `partnerCode`
  distinct thành `Supplier`, gom `projectCode || contractCode` thành
  `ProjectSite` (`code = projectCode || contractCode`,
  `contractNumber = contractCode || projectCode`, `status = IN_PROGRESS`
  để thỏa policy); `seedPartnersProjects` idempotent theo `code`
  (không ghi đè tên đã sửa, chỉ fill `contractNumber` khi còn trống).
- `import-cli.ts`: dry-run in thống kê + ghi audit
  (`supplierCodes`, `projectSiteCodes`, `vouchersWithPartner/Project`);
  chế độ apply seed trước `applyImportPlan`.

Số liệu dry-run thật (`mapping-priority-stocktake.csv`):

| Chỉ số | Giá trị |
|---|---|
| Mã NCC distinct | 285 |
| Mã công trình distinct | 494 |
| Phiếu có Mã KH | 1906 (927 nhập + 979 xuất) |
| Phiếu có SPCT/HĐ | 1479 |
| Tổng dòng đọc | 6590 |

Kiểm thử: `npm run import:real:test` — **67 pass** (gồm 2 test mới
cho `planPartnersProjects`).

## 11. P2 — gọn phạm vi FE + nhãn lô (2026-11-16, PR #80 + #81)

- Gỡ 4 route/menu ngoài phạm vi Giai đoạn 3 khỏi
  `AppRoutes.tsx` / `paths.ts` / `Sidebar.tsx`:
  `/delivery-request`, `/quality-inspection`,
  `/goods-receipt/receiving`, `/supplier-return`.
  Menu nhập kho còn đúng 2 mục: Danh sách phiếu nhập + Tạo phiếu nhập.
- Thống nhất nhãn **"Chưa quản lý lô"** trên `InventoryPage` (view lots),
  `InventoryJournalPage` (cột + placeholder + chi tiết),
  `MaterialDetailPage` (tab lô); `StockCardPage` đã chuẩn từ trước.
- PR #81 sửa test hồi quy `inboundRegression.test.tsx` còn kỳ vọng menu cũ:
  assert 2 menu đúng + 4 menu cũ không còn.
- Kiểm thử: `npm run test -- --run` — **24 file / 137 test pass**.

## 12. Kiểm chứng sau merge (2026-11-16, backend local cổng 3000)

### 12.1 E2E chỉ đọc (`TT_E2E_SKIP_WRITE=1`)

`node qa/api-tests/e2e-connection.mjs` → **30 PASS / 4 FAIL**,
trong đó 4 FAIL là 4 nhóm ghi bị bỏ qua có chủ ý
(`C` nhập kho, `D` xuất kho, `E` xuất vượt tồn, `F` kiểm kê —
`bi bo qua vi TT_E2E_SKIP_WRITE=1`), không phải lỗi sản phẩm.

- Nhóm A: đăng nhập đủ 5 vai trò (200 + accessToken).
- Nhóm A2: phân quyền đúng (SALES `GET /materials` → 403,
  SUPPLIER `POST /inbound-vouchers` → 403, thiếu Bearer → 401).
- Nhóm B: 15/15 endpoint đọc trả 200
  (journals 178 bản ghi, stock-reports 17, materials 287,
  project-sites 1, suppliers 1, stocktakes 4...).
- Nhóm G: AI đang tắt nên `POST /ai/*` → 403 `AI_DISABLED` (đúng kỳ vọng).
- Nhóm H: chuông thông báo `password-reset-requests` → 200 rỗng.

Kết quả JSON: `qa/reports/e2e-connection.json`.

### 12.2 Đối chiếu 3 chiều

`node qa/api-tests/reconcile-3way.mjs` (mapping
`mapping-priority-stocktake.csv`, cutoff `2026-09-24`):

- Bảng kê: 6590 dòng đọc, 209 dòng phân giải được mã hệ thống
  (`UNMATCHED=6048`, `CONTRACT_LIKE_CODE=331`,
  `LEGACY_PREFIX=209`, `HELD=2`).
- Excel + SQL + API có chung dữ liệu: **14 cặp (kho, mã)** —
  dưới ngưỡng mẫu 15 vì bảng mapping BA còn trống
  (0 hàng đã điền). Trong 14 cặp: **5 khớp, 9 lệch**.
- Đối chiếu biên bản kiểm kho 24/09 (8 dòng so được):
  **1 khớp, 5 lệch, 2 mã hệ thống chưa có dữ liệu**.
- Thẻ kho 5 mã đầu (`A500`, `A60`, `CABINET`, `KLS24`, `KLS2C`):
  `closing` API khớp thẻ kho 5/5.

Kết quả JSON: `qa/reports/reconciliation-3way.json`.

### 12.3 Kết luận — giải được bài toán gì, có lạc đề không

- **Không lạc đề.** P1.4 giải đúng nút thắt dữ liệu chủ:
  trước đây `suppliers`/`project-sites` gần như trống (1 bản ghi),
  nay quy hoạch được 285 NCC + 494 công trình từ chính bảng kê thật,
  mở đường cho kiểm tra đối tác/công trình khi duyệt xuất.
- P2 giải đúng nút thắt phạm vi: FE hết menu thừa ngoài Giai đoạn 3,
  nhãn lô nhất quán nên không còn gây hiểu nhầm "thiếu dữ liệu".
- Phần lệch đối chiếu còn lại **không phải lỗi code** mà do
  729 mã chưa map (việc của BA — xem §7). Hướng tiếp theo:
  BA điền `mapping-proposal.csv` → chạy lại `--apply` trên DB `_test` →
  chạy lại E2E đủ ghi + đối chiếu 3 chiều, rồi mới chốt cutoff chạy thật.

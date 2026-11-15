## Phase 3 — Công cụ nhập dữ liệu thật

Xây dựng công cụ nhập dữ liệu thật cho WMS theo đúng thiết kế `docs/02-design/data-import-design.md`.

### Cấu trúc

| File | Trách nhiệm |
|---|---|
| `backend/scripts/data-import/excel-reader.ts` | Đọc + chuẩn hóa 5 file Excel; xác minh SHA-256; dò file theo mẫu |
| `backend/scripts/data-import/mapping.ts` | Đọc bảng ánh xạ CSV; phân giải mã theo quyết định A1/E3 |
| `backend/scripts/data-import/plan-builder.ts` | Lập kế hoạch thuần túy (không đụng DB); tách posting theo kho |
| `backend/scripts/data-import/apply-plan.ts` | Ghi sổ qua `InventoryCoreService`; idempotent |
| `backend/scripts/data-import/reconciliation.ts` | Đối chiếu tồn kho; phát hiện tồn âm |
| `backend/scripts/data-import/report-writer.ts` | Ghi báo cáo CSV/JSON |
| `backend/scripts/data-import/import-cli.ts` | CLI: `--dry-run` (mặc định) / `--apply` / `--verify` |

### Bảo vệ an toàn

- Mặc định là **khô** — không `--apply` thì không ghi DB nào.
- `--apply` bắt buộc có `--database` **kết thúc bằng `_test`**; từ chối `toantrung_wms`.
- Bắt buộc `--confirm IMPORT` và `--actor` (tài khoản `ACTIVE` trong DB).
- CHECKSUMS phải khớp 5/5 file, nếu lệch thì **dừng trước khi đọc**.

```bash
npm run import:real -- --data-dir ../database/import-data/2026-09-24 \
                      --mapping ../qa/data/mapping-proposal.csv
```

### Số liệu đo trên dữ liệu thật

| Hướng | Phiếu | Dòng giao dịch |
|---|---|---|
| Nhập | 927 | 1.366 |
| Xuất | 979 | 5.224 |
| Danh mục | — | 287 mã |
| Kiểm kho 24/09 | — | 170 dòng |

### Phát hiện thiết kế mới — cần BA xác nhận (Q10)

**127 phiếu xuất + 3 phiếu nhập có phát sinh ở nhiều kho trong cùng một phiếu.**

Ví dụ `PXK2601001` (05/01/2026) xuất **31 dòng từ 3 kho**: `KHAC` (2), `KHOTP` (3), `KCTY` (26).

`inventory-core` kiểm tra idempotent theo `(sourceType, sourceId)` và **mỗi `sourceId` chỉ ghi cho một kho**. Với định dạng C1 gốc, 127 phiếu sẽ lỗi `409 INVENTORY_SOURCE_ALREADY_POSTED`.

→ Đã bổ sung mã kho: `{IN|OUT}:{yyyy-MM-dd}:{doc_no}:{warehouse_code}`

### Sửa số liệu sai trong tài liệu thiết kế

§9 ghi "nhập 4 dòng / xuất 3 dòng" sau cutoff — thực tế là **87 / 364** (khớp `qa/questions-for-ba-phase2.md` E1). Đã sửa.

### Kết quả kiểm chứng

| Lần chạy (`toantrung_wms_import_test`) | Phiếu ghi mới | Phiếu replay | Dòng ghi thêm |
|---|---|---|---|
| 1 (DB rỗng) | 153 | 0 | 156 |
| 2 | 2 | 153 | 2 |
| 3 | 0 | 155 | **0** |
| 4 | 0 | 155 | **0** |

→ **Idempotent đạt yêu cầu.** Kiểm tra DB: `158 dòng = 158 source_line_key` (không trùng lặp).

- 51 unit test mới — tất cả pass
- 335 test backend cũ — không hồi quy
- `nest build` — sạch
- ESLint `scripts/data-import/**` — sạch

### Chặn còn lại — cần BA

Chỉ **37/930 mã** map được tự động; **729 mã cần BA điền** trong `qa/data/mapping-proposal.csv` (cột `catalog_code`).

Phát hiện quan trọng: **287 mã trong danh mục là mẫu số**, còn bảng kê dùng mã biến thể (`N_KP1_7`, `N_A-350AK-5_15`…). Giả định "danh mục 287 mã bao phủ dữ liệu" không đúng.

Các bước còn lại của roadmap: tách demo/thật + CI (Giai đoạn 4).

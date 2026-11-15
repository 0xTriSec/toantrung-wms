## Summary

Phase 1 of the data migration plan: a **read-only** tool that measures data quality across the 5 real Excel files provided by the BA. **No database writes, no schema changes.**

## Contents

- `qa/measure-data-quality.py` — a Python tool (openpyxl) that reads Excel, normalizes and measures 11 areas (a–k) + data entry errors, exporting **Markdown + JSON**
- `qa/inspect-excel-structure.py`, `qa/inspect-excel-detail.py` — structure exploration utilities (used during development)
- `.gitignore` — ignores the 5 raw BA Excel files at the repo root + `qa/reports/` (generated locally)

## Measurement Results

| Item | Result |
|---|---|
| a. Data Volume | Inbound 1366 rows / 895 vouchers; outbound 5262 rows / 827 vouchers; catalog 287 codes |
| b. Lot / Batch Codes | Inbound 0/1366 populated; outbound **no column**; stocktake 0/156 |
| c. Warehouse Codes | 5 warehouses (KCTY, KHOTP, KHAC, THUHOI, KHOBH); KHOTP has 662 rows with contract numbers |
| d. Dual Code Systems | **The biggest issue**: catalog ↔ ledger overlap **0/884 codes** |
| e. Duplicate Vouchers | Inbound **29**, outbound **13** voucher numbers duplicated across different dates |
| f. Voucher Prefixes | Inbound `MH`+`PNK`; outbound `PXK`+`BH`+`CHENHLECH`+ 6 unusual prefixes |
| g. 24/09 Reconciliation | **122/156** codes matching both inbound and outbound (KCTY) |
| h. Recovered Warehouse | 24 codes; opening balance **manual entry only** |
| i. CCDC | **49** codes / 4 groups; only **14** appear in the stocktake report |
| j. Opening Balances | As-of 01/01/2026; **1** negative code (`DAYMANGCAT5E` = -31), **7** blank codes |
| k. After Cut-off | Inbound 87 rows (→13/10), outbound 364 rows (→31/10) |
| L. Data Entry Errors | Outbound **63** rows with a blank 'Tên Vt'; **17** name groups spanning multiple codes |

### Most Important Finding

The material catalog (287 codes, base codes such as `A35`, `X8M`, `VT001`) and the transaction ledgers (884 codes, batch-style codes such as `N_A35`, `N_KP1_12`, `SAT20X40X1`) use **two completely separate code systems**. Trying to normalize (strip the `N_`/`R_` prefix + `_n` suffix) only matches ~7% of inbound rows / ~4% of outbound rows — **not enough to serve as an automatic mapping key**.

### Report

Generated locally (not committed): `qa/reports/data-quality/data-quality-report.md` + `.json`

Re-run:

```powershell
$env:BA_IMPORT_DATA_DIR = "<folder-containing-the-5-xlsx-files>"
python qa/measure-data-quality.py --out-dir qa/reports/data-quality
```

The report's section headings, table headers and row labels are emitted in **English**; the explanatory prose stays in Vietnamese for the BA. Use `--lang vi` to emit the fully Vietnamese version instead.

## CONCLUSION

The report ends with **12 QUESTIONS FOR THE BA**, each with a recommended option, and then **STOPS** — nothing has been written to the database.

Top 3 risks if we import now:

1. Loss of stock reconciliation (catalog and ledgers do not intersect)
2. Wrong opening balances (1 negative + 7 blank codes; the recovered warehouse opening has no verifiable source)
3. Loss of idempotency (`sourceId` must include the date)

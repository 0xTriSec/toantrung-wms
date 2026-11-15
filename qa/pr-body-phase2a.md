## Summary

Phase 2a of the BA data migration plan: a **read-only** tool that turns the 5 raw BA Excel files into a **reviewable import plan**. **Nothing is written to the database.**

This is the part of Phase 2 that does **not** depend on the BA's answers, so it can proceed in parallel with Q1-Q12.

## Contents

- `qa/build-import-plan.py` — reads the catalog and both ledgers, normalises them into one model, applies the idempotent key strategy, and reports every excluded line with a reason
- `qa/test-import-plan.py` — 49 test cases covering the key derivation, code matching and plan building. No BA files required, so it runs in CI
- `.gitignore` — allow-lists `qa/data/mapping.csv` so the BA mapping table is committed for the whole team to review

## What it does

| Area | Behaviour |
|---|---|
| Header detection | Finds the header row and column positions dynamically per file instead of hard-coding indices |
| Idempotent keys | `sourceId = {IN\|OUT}:{yyyy-MM-dd}:{doc no}`, `sourceLineKey = {sheet}:{excel row}` — both fit the existing `VARCHAR(100)` columns and the `@@unique([sourceType, sourceId, sourceLineKey])` constraint |
| Code matching | BA mapping table first, then exact, then normalised, then legacy-prefix (explicitly flagged as untrusted) |
| Contract-like codes | `00101/2026/HDCCTB` style codes are separated from material codes — they can never match the catalog |
| Price adjustments | `CHENHLECH` vouchers (qty = 0, amount ≠ 0) are held back pending the BA decision on Q7 |
| Mapping validation | Catches typos in the target code, stale rows, and one-to-many mappings that would merge distinct materials |

## Measurement Results

| Direction | Importable | Excluded | Warnings | After cut-off |
|---|---:|---:|---:|---:|
| INBOUND | 15 lines / 14 vouchers | 1352 | 11 | 4 |
| OUTBOUND | 30 lines / 28 vouchers | 5233 | 9 | 3 |

Exclusion breakdown — INBOUND: 1033 unmatched codes, 318 contract-like codes, 1 missing material code. OUTBOUND: 4875 unmatched codes, 319 contract-like codes, 38 price-adjustment vouchers, 1 missing material code.

Code matching: 25 normalised matches, 20 legacy-prefix matches (flagged), 5908 unmatched.

> Only 15 / 1366 inbound and 30 / 5262 outbound rows are importable today. This matches the Phase 1 measurement exactly and confirms **Q1 (the material code mapping table) is the single blocker**.

## Outputs

Generated locally under `qa/reports/import-plan/` (gitignored):

- `import-plan.json` — the full plan, machine readable
- `import-plan.md` — summary for the BA to review
- `mapping-template.csv` — the 565 unmatched ledger codes for the BA to map

## How to run

```powershell
$env:BA_IMPORT_DATA_DIR = "<folder-containing-the-5-xlsx-files>"
python qa/build-import-plan.py
python qa/build-import-plan.py --mapping qa/data/mapping.csv
```

Tests:

```powershell
python qa/test-import-plan.py
```

## Conclusion

The import plan builder is ready. Phase 2b (actually writing the data) stays blocked on the BA answering **Q1 — the material code mapping table**. Once the BA fills in `qa/data/mapping.csv`, rerunning the tool shows the exact importable row count before anything is written.

> **STOP** — no data has been written to the database.

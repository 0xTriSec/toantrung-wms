# Phase 2b — Reconciliation report and BA mapping worksheets

Implements the approved Phase 2 data import decisions from the business analyst sign-off (2026-11-15). All tooling stays **read-only** and never writes to the database.

## BA decisions implemented

| Group | Decision | Where |
|---|---|---|
| A1 | BA builds the mapping; map only codes with transactions, 156 stocktake codes first | `qa/generate-mapping-table.py` |
| A2 | Keep the 287 legacy catalog codes, marked unused | not applied — no catalog changes yet |
| A3 | Opening balance = `OPENING_BALANCE` movement on 2026-01-01 | `build_opening_plan()` |
| B1 | `DAYMANG CAT5E` opening = 0, variance −31 into the adjustment minute | `NEGATIVE_OPENING_CODES` |
| B2 | 7 blank opening balances = 0, manual reconciliation list | `BLANK_OPENING_CODES` |
| B3 | `THUHOI` kept separate, manual opening, excluded from reconciliation | `RECOVERED_WAREHOUSE` |
| B4 | Dev produces the detailed 34-code discrepancy report | `qa/generate-reconciliation-report.py` |
| B5 | Consumables without stocktake import normally | no exclusion applied |
| C1 | `sourceId = {IN\|OUT}:{yyyy-MM-dd}:{doc_no}` | `make_source_id()` |
| C2 | Keep all 10 odd-prefix lines in `OUTBOUND_VOUCHER` | `ODD_PREFIX_POLICY` |
| C3 | `ADJUSTMENT` voucher type for the 38 `CHENHLECH` lines | `ADJUSTMENT_SOURCE_TYPE` |
| C4 | `sourceLineKey = {sheet}:{excel_row}` | `make_source_line_key()` |
| D1 | No lot/batch in this phase | no batch column emitted |
| D2 | Material names come from the catalog | `raw["catalogCode"]` |
| E1 | Import the full 2026-01-01 → 2026-10-31 window | cutoff only reports, never blocks |
| E2 | CCDC materials with `isCcdc = true`, opening = 0 | `build_opening_plan()` |
| E3 | Hold `N_G612C_1` pending the warehouse accountant | `HELD_CODES` |
| F1 | Auto reconciliation report for KCTY, KHOTP, `THUHOI` | reconciliation tool |
| F2 | Dry-run on dev first | every tool stops before writing |

## New tools

### `qa/generate-reconciliation-report.py`

Reconciles the 2026-09-24 stocktake report against the 2026 inbound/outbound ledgers. The output reproduces the analyst figures **exactly**:

| Metric | BA figure | Tool output |
|---|---|---|
| Codes in the stocktake report (KCTY) | 156 | 156 |
| Matched on both inbound and outbound | 122 | 123 |
| **Mismatched — need a reason code** | **34** | **34** |
| Outbound variance / inbound variance / both | 29 / 3 / 2 | 29 / 3 / 2 |
| Transacted but not counted (B5) | 406 | 406 |

Every mismatch is broken down by opening, inbound, outbound and closing variance. A second CSV traces each mismatched code back to its individual transactions, carrying the same `sourceId` / `sourceLineKey` values used as the WMS write keys.

`qa/data/reconciliation-34-mismatch.csv` is the worksheet the analyst fills in — columns **Nguyen nhan (BA dien)** and **Ghi chu (BA dien)** are blank.

### `qa/generate-mapping-table.py`

Builds the code mapping worksheet in two waves as agreed in A1:

- `qa/data/mapping-priority-stocktake.csv` — the **156** codes present in the stocktake report, with inbound/outbound totals, opening and closing balances, and the physical count for quick reference. Fill this one first.
- `qa/data/mapping-rest.csv` — the remaining 774 codes that only appear in transaction ledgers.
- `qa/data/catalog-lookup.csv` — the 287 catalog codes for cross-referencing.

The `can_map` column distinguishes codes that must be mapped because they have transactions from codes that only carry an opening balance.

## Import plan updates

- The approved decisions are recorded as code-level constants, so the plan builder and the test suite cannot drift from the sign-off.
- Price adjustment lines are kept as a dedicated `ADJUSTMENT` voucher type instead of being dropped, preserving the amount for accounting (C3).
- All odd-prefix outbound lines are kept with a warning rather than filtered out (C2).
- The ambiguous code is held pending warehouse accountant confirmation (E3).
- The `OPENING_BALANCE` movement plan applies the zero-opening rule for blank and negative opening balances (A3, B1, B2).
- CCDC materials are flagged so their opening balance is zero and their stock stays segregated (E2).
- New outputs: `opening-balance-plan.csv`, `manual-reconciliation.csv`, `adjustment-vouchers.csv`.

## Documentation

`qa/questions-for-ba-phase2.md` now records all 22 answers, with a decision summary table and a checklist of the remaining BA actions.

## Tests

The suite grows from 49 to 67 cases, covering the approved decisions: opening balance source type and date, idempotent opening keys, negative and blank opening handling, `ADJUSTMENT` routing, odd-prefix retention, CCDC flags, held codes, and the no-lot rule.

```
python qa/test-import-plan.py
```

## What is still blocked

The import itself is blocked on one thing only: **the BA code mapping**. The two code systems are fully disjoint (0 of 884 ledger codes match the catalog), so no automatic rule can close that gap. Once `qa/data/mapping-priority-stocktake.csv` comes back filled in, the plan builder produces a complete import plan and Phase 2b can start with a dev dry-run.

The remaining BA items — reason codes for the 34 mismatches, the 7 blank opening balances, and the warehouse for `N_G612C_1` — do not block the import.

## Summary

Implements phase 4 of the real data import tool: rollback support, an audit trail for every run, and a CI workflow that only exercises dry-run mode.

## Changes

### Rollback (`--rollback`)

- Adds `--rollback all` and `--rollback voucher --source-id <id>` to the import CLI.
- Deletes only movements whose `sourceId` matches the import tool format (`IN`/`OUT`/`OPENING_BALANCE` with date, voucher number, and warehouse code), so operational movements are never touched.
- Recalculates `total_imported`, `total_exported`, and `closing_stock` from the remaining movements. The `inventories` table stores derived balances, so deleting movements without recalculating them would corrupt stock.
- Runs the whole operation in a single transaction, so a failure leaves the database untouched.
- Requires a `_test` database name, the `ROLLBACK` confirmation, and an active actor account.

### Audit logging

- Writes an `audit_logs` row for every apply and rollback run, recording the actor, timestamp, target database, cutoff, mapping file, verified checksum count, line and voucher counts, grouped error codes, and duration.
- Writes an equivalent JSON audit file for dry-run, which has no database connection.
- Reuses the existing `AuditLog` model, so no schema change is required.

### CI

- Adds a `data-import-dry-run` workflow that runs on pull requests touching the import tool, the source spreadsheets, or the mapping tables.
- Runs unit tests, ESLint, and the import in dry-run mode against the real ledgers in the repository, then uploads the generated reports.
- Starts no PostgreSQL service, because dry-run never writes.

### Tests and docs

- Adds unit tests for the `sourceId` format check and the error code summary.
- Updates the design document and adds a phase 4 implementation note.

## Verification

Performed on `toantrung_wms_import_test` (backed up beforehand):

| Step | Result |
|---|---|
| Apply | 153 vouchers posted, 156 lines written; 41 failed (40 `INSUFFICIENT_STOCK`, 1 `MATERIAL_NOT_FOUND`) |
| Apply audit | Recorded `readLines=6590`, `postedLines=156`, `rejectedLines=5969`, `postedVouchers=153`, `checksumFilesVerified=5`, grouped error codes |
| Rollback `all` | Deleted exactly 156 movements, recalculated 14 balance rows, closing stock back to `0.000`, no negative balances |
| Rollback `voucher` | Deleted exactly 1 movement, recalculated 1 balance row |
| Rollback audit | Recorded `mode=rollback`, `deletedTransactions`, `recalculatedBalances` |
| Second apply | Identical counts (153 vouchers / 156 lines), so the tool stays idempotent |
| Unit tests | 61 passed |

## Scope

No changes to `schema.prisma`, `inventory-core`, `seed.ts`, or `authorization-matrix.md`. Those require approval from the module owners per section 14 of the design document, so the `IMPORT_` `sourceType` prefix and the `import:run` permission are deliberately left out of this pull request.

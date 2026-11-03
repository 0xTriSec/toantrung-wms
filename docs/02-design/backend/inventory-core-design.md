# Inventory Core Design

**Status: architecture proposal; inventory schema remains pending.** `develop` now has the NestJS/Auth foundation and Prisma schema/migration for Auth tables only. The Database Owner owns schema/migrations; this document does not authorize changing them.

## Responsibility and boundaries

Inventory Core is the sole backend entry point for posting stock-affecting inbound/outbound transactions and maintaining the authoritative stock balance. Inbound/Outbound owners retain voucher CRUD and workflow; they call the public posting interface only when a voucher reaches the agreed posting state. Journal, stock-card, and report modules read the canonical movement/balance data and do not maintain separate quantities.

## Proposed records for Database Owner review

The conceptual movement needs: immutable movement ID; material ID; optional lot ID; signed quantity in one agreed base unit (inbound positive, outbound negative); movement kind; source document type and ID; effective/recorded timestamps; optional actor ID from the authenticated context. A uniqueness constraint on source document identity (and line identity if one document has multiple lines) is needed to prevent duplicate posting. Required lot behavior, quantity precision/unit rules, and document state semantics require confirmation.

An optional balance projection is keyed by material and lot (including an explicit representation for no lot). It stores quantity only, not valuation. Database Owner should decide field types, foreign keys, indexes and uniqueness after confirming whether lot-less stock is valid. Movements remain the audit source; balance is a transactionally maintained projection that can be reconciled by aggregation.

## Posting contract (proposed)

The cross-module TypeScript port is at `backend/src/modules/inventory-core/interfaces/inventory-posting.interface.ts`. It exposes explicit inbound/outbound operations, positive decimal-string quantities, source line references, optional lots and the Auth `id` as actor ID, and movement references. It is a compile-time proposal only: no provider/service is registered until the Database Owner defines inventory models, idempotency and transaction boundaries. The adapter must not create/update vouchers or accept arbitrary signed quantities.

Validation must reject non-finite/non-positive requested quantities, unknown material/lot references, invalid source references, and already-posted source documents. The existence checks depend on the agreed schema and transaction client. Do not encode a policy that prohibits negative stock until the business owner confirms it; README calls this a proposal, not a confirmed rule.

## Transaction and concurrency proposal

Once Prisma and PostgreSQL versions/schema are known, perform source idempotency check, movement insert, and balance update in one database transaction. For outbound, concurrency control must serialize updates on the material/lot balance key (or use an atomic conditional update with a sufficient database constraint); a read-then-write check outside the protected transaction is unsafe. Retry only recognized serialization/deadlock failures with a bounded policy. A duplicate unique-key violation should resolve as an idempotent result or conflict according to the agreed API contract.

The exact locking primitive depends on Prisma support/version and the finalized schema. Do not claim concurrency safety until a real PostgreSQL integration test demonstrates that two simultaneous outbound requests cannot overspend the same balance. If a voucher is posted in a separate module-owned transaction, agree on transaction-client propagation or a single orchestration boundary before implementation; nested independent transactions would break atomicity.

## Reconciliation

Provide an internal/administrative validation operation that compares each stored balance with the signed sum of movements by material/lot and reports discrepancies. It must not silently rewrite balances. Any repair requires a separately approved correction workflow and audit trail.

## Decisions needed before code

1. Which voucher states trigger posting, and can a posted voucher be edited/cancelled?
2. Is negative stock prohibited from the first release?
3. Are lots mandatory for all or selected materials? How is “no lot” represented?
4. Quantity precision, unit conversion, and whether a movement is per voucher line.
5. Source document identity and idempotent retry behavior.
6. Actor ID shape and whether actor can be absent for system jobs.
7. Database Owner's schema/constraints and Prisma transaction capabilities.
8. How voucher creation and posting share one transaction boundary.

No schema or migration has been changed by this task. The Auth contract is available; the remaining implementation dependency is the DB Owner's inventory schema/transaction baseline plus final business decisions on posting and stock policy.

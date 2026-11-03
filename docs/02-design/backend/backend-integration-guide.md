# Backend Integration Guide

**Status: integration guide.** NestJS, Auth, Inbound and the initial DB/Auth schema are now on `develop`; the inventory persistence model and several business module contracts remain outstanding.

## Module ownership

Each module owner owns its controller, DTOs, service, and module wiring. Common owns cross-cutting HTTP behavior. Database Owner owns the single Prisma schema and migrations. Authentication owns token validation and permission mechanisms. Backend Leader owns common/config, Inventory Core, and architecture review. Do not add business CRUD to Inventory Core or write directly to stock balances from voucher/query modules.

## Common conventions

- DTOs validate transport input; services enforce business rules.
- Use the common error format and pagination convention from `common-module-guide.md`.
- Inject dependencies through NestJS modules; expose only public services/contracts.
- Add Swagger contracts and behavior tests with each implemented module.

## Inventory posting integration

Inbound/Outbound modules own voucher workflow. Once the agreed state is reached, they call the Inventory Core public posting operation with a source reference, normalized movement lines, and actor context when supplied by Authentication. Callers must not calculate or persist balance changes themselves. Agree whether posting runs inside the voucher transaction or Inventory Core owns the whole orchestration boundary; one database transaction must cover voucher state, movement, and balance whenever they are a single logical commit.

Inventory Journal, Stock Card, Stock Report, and Stocktake read movements/balances through their own query modules and do not mutate the projection. Stocktake comparison does not adjust inventory unless a separate approved workflow is specified.

## Transaction collaboration

Before implementation, Database Owner publishes the baseline schema, unique constraints, relation names, numeric quantity type, and supported Prisma/PostgreSQL versions. Module owners document transaction boundaries in API/service contracts. Do not pass a guessed Prisma transaction-client type across modules; agree a shared transaction abstraction only if real integration requires it.

## Current blockers and next actions

1. **Done:** NestJS/Auth bootstrap, common validation/errors/pagination conventions and environment validation are in place.
2. Auth contract is available; Backend Leader applies the existing guards/decorator and proposes inventory permissions to Auth as needed.
3. Database Owner publishes inventory models/constraints and transaction boundary for movement, balance, materials/lots and voucher source references.
4. Business owners confirm posting state, stock policy, lot rules, and correction/cancellation process.
5. Backend Leader implements the persistence-backed Inventory Core against those contracts, then adds PostgreSQL concurrency/rollback integration tests.

Until these prerequisites exist, do not create placeholder controllers, mock Prisma models, or tests that only assert invented behavior.

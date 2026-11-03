# Authentication Integration Guide

**Status: integrated.** The Authentication team has merged its backend foundation. This guide records the current contract; permission names for new business operations still require agreement with the module/Auth owners.

## Contract to request from Authentication

The current contract is:

1. `JwtAuthGuard` is global; mark public endpoints with `@Public()`.
2. `@CurrentUser()` supplies `AuthUser`: `id`, `username`, `fullName`, `role`, `partnerId`, `permissions`, and `mustChangePassword`.
3. Use `@RequirePermissions('resource:action')`; permission strings use colon notation and are seeded in `backend/prisma/seed.ts`.
4. Invalid/missing authentication returns 401; authenticated users without permission receive 403. The global `GlobalHttpExceptionFilter` formats errors.
5. `JWT_SECRET` is read through `ConfigService`, must be at least 32 bytes, and is not given a fallback secret.
6. Backend auth tests are in `backend/src/common/*spec.ts` and `backend/test/auth.e2e-spec.ts`.

The authorization matrix is documented in `docs/02-design/authorization-matrix.md`. New Inventory Core permissions, if required, must be agreed with Authentication. Roles must not be hardcoded in business services.

## Backend usage after contract is supplied

Apply `@RequirePermissions()` at controller boundaries. Services that need attribution may receive `AuthUser.id` as an actor ID; they must not parse tokens or inspect HTTP requests. Keep authorization at API boundaries and business invariants in services. Supplier-owned data must use `partnerScope(user)` and never accept the scope from client input.

Use the existing `AuthUser` and `CurrentUser` contract; do not create another user/role/permission table, JWT strategy, or token issuer.

## Testing

Extend the existing auth E2E tests with the permissions and actor propagation needed by each business module. Do not mock a different JWT contract.

# Common Module Guide

**Status: integrated with the NestJS 10/Auth foundation.** Common validation, exceptions, HTTP error formatting, and pagination are shared with the existing Authentication implementation. Inventory-specific database mappings remain pending the inventory schema.

## Scope

`backend/src/common/` owns framework-wide exceptions, the HTTP exception filter, validation setup, the Auth team's user/permission contract, and pagination primitives. It must not contain business rules or database queries.

## Error convention

Use NestJS HTTP exceptions for standard HTTP conditions and a small business exception carrying a stable application code for domain conflicts. The global exception filter should return a consistent JSON envelope:

```json
{
  "statusCode": 409,
  "code": "RESOURCE_CONFLICT",
  "message": "The request conflicts with the current resource state.",
  "path": "/api/v1/example",
  "timestamp": "ISO-8601"
}
```

Validation responses include a `details` array of field-level messages, including nested DTO paths. Never return stack traces, SQL, connection strings, tokens, or raw database messages to clients. Unexpected errors are logged with method/path and exception type only; query strings and exception messages are omitted. Map known Prisma constraint errors only after their actual error codes are verified. Unknown errors remain generic 500 responses.

Suggested mappings: validation 400, unauthenticated 401, forbidden 403, missing resource 404, duplicate/state conflict 409, unexpected/system/database failure 500 or a deliberately selected 503. Do not expose database implementation details in `code` or `message`.

## Validation

The bootstrap uses `createGlobalValidationPipe()` with `transform: true`, `whitelist: true`, `forbidNonWhitelisted: true`, and a custom exception factory that emits the common error envelope. DTOs own transport validation; services still enforce business invariants. Query and path values should be transformed explicitly and checked for bounds.

## Response convention

Do not add a success wrapper until the team agrees it with frontend/API consumers. Return resource data directly (or the documented endpoint-specific shape); use the common error envelope for failures. Avoid a response interceptor that silently rewrites every response. Add one only if the API contract is ratified.

## Pagination

For collection endpoints, use one shared query convention: `page` is 1-based and defaults to 1; `limit` has a documented default and maximum, and invalid values are rejected. Return `data` plus `meta: { page, limit, total, totalPages }`. Keep the DTO/metadata transport-only; query construction and ordering remain in each owning module. Stable sorting must include a unique tie-breaker. Cursor pagination can be considered for large feeds later, but is not assumed here.

## Authentication context

Use the Auth team's `@CurrentUser()` decorator and `AuthUser` request contract; use `@RequirePermissions()` for endpoint authorization. Do not parse JWTs in business services or create a second auth implementation. See `auth-integration-guide.md`.

## Current implementation state

Unit tests cover DTO validation, rejected extra fields, pagination metadata, custom exceptions, nested validation details, and safe error formatting. Add database error mappings only after Prisma error codes are verified.

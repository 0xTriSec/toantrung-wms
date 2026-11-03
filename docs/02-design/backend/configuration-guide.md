# Backend Configuration Guide

**Status: initial implementation.** `ConfigModule` loads the Authentication configuration and validates environment variables at startup. Prisma and Docker Compose are present on `develop`; the current Prisma schema covers Auth only, not inventory movements or balances.

## Configuration rules

- Read environment variables through a centralized NestJS `ConfigModule`/`ConfigService` after NestJS is bootstrapped.
- Validate required values at startup and fail with a concise safe message. Never print secret values.
- Keep `.env` local and untracked. Commit placeholders only in `.env.example`.
- Separate environment behavior through `NODE_ENV` (`development`, `test`, `production`); do not commit environment-specific secret files.
- Avoid silently supplying insecure production defaults.

## Proposed variables

| Variable                         | Purpose                                                   | Status                                                          |
| -------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------- |
| `NODE_ENV`                       | Runtime environment (`development`, `test`, `production`) | Validated; defaults to development                              |
| `PORT`                           | HTTP listen port                                          | Integer 1–65535; defaults to 3000                               |
| `DATABASE_URL`                   | PostgreSQL connection string                              | Required; protocol validated                                    |
| `JWT_SECRET`                     | Auth JWT signing/verification secret                      | Required; minimum 32 bytes; never commit a real value           |
| `FRONTEND_URL`                   | Comma-separated allowed origins                           | Bare `http(s)` origins; defaults to localhost:5173              |
| `SWAGGER_ENABLED`                | Enable API docs                                           | Boolean; defaults off in production and cannot be enabled there |
| Auth TTL/rate/password variables | Auth session, throttling and password policy              | Positive integers validated; see `.env.example`                 |

JWT configuration is provided by Authentication; do not create a second token secret or issuance configuration.

## Startup and usage

`ConfigModule` loads `.env` from the repository root or backend directory, validates values once at startup, and provides the flattened configuration through `ConfigService`. Application code should not read `process.env` directly. Unit tests cover invalid URLs/secrets/ports, CORS origins and production Swagger behavior.

## Current state and next step

`src/config/configuration.ts` validates `DATABASE_URL`, `JWT_SECRET`, `PORT`, Auth limits, `FRONTEND_URL` and Swagger behavior. Use the root `.env.example` as the local template and keep real `.env` files untracked.

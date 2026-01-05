# ADR 0027: Split server/routes.ts into domain routers + services

## Status
Accepted (merged into staging)

## Context
`server/routes.ts` currently mixes:
- auth + seller + admin + marketplace
- uploads + job orchestration
- business logic + IO

This slows development and makes it harder to introduce the new MVP "Capture" model (multi-video + modalities).

## Decision
We will refactor the server into domain routers and services, without changing externally visible behavior:

- `server/routes.ts` remains the stable entrypoint exporting `registerRoutes(app)`.
- `server/routes/index.ts` registers domain routers.
- Domain routers live under `server/routes/routers/*`:
  - `server/routes/routers/seller.ts`
  - `server/routes/routers/admin.ts`
  - `server/routes/routers/marketplace.ts`
  - `server/routes/routers/uploads.ts`
  - `server/routes/routers/jobs.ts`
  - `server/routes/routers/commerce.ts`
  - `server/routes/routers/auth.ts`
  - `server/routes/routers/health.ts`

- Shared helpers used by routers live under `server/routes/utils/*`.

Business logic will move into `server/services/*` modules.

We will also standardize API error responses:
- `{ message: string, requestId?: string }` for MVP
- preserve existing status codes

## Consequences
- Improves maintainability and testability.
- Enables PR0029+ to add capture endpoints cleanly.
- Slight short-term churn as imports and helper functions are moved.

## Notes
- This ADR is intentionally scoped to *routing* refactor work; it does not change the external API contract.

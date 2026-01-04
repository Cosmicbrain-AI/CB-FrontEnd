# ADR 0027: Split server/routes.ts into domain routers + services

## Status
Proposed (PR0027)

## Context
`server/routes.ts` currently mixes:
- auth + seller + admin + marketplace
- uploads + job orchestration
- business logic + IO

This slows development and makes it harder to introduce the new MVP "Capture" model (multi-video + modalities).

## Decision
We will refactor the server into domain routers and services, without changing externally visible behavior:

- `server/routes/index.ts` (register routers)
- `server/routes/seller.ts`
- `server/routes/admin.ts`
- `server/routes/marketplace.ts`
- `server/routes/uploads.ts`
- `server/routes/jobs.ts`

Business logic will move into `server/services/*` modules.

We will also standardize API error responses:
- `{ message: string, requestId?: string }` for MVP
- preserve existing status codes

## Consequences
- Improves maintainability and testability.
- Enables PR0029+ to add capture endpoints cleanly.
- Slight short-term churn as imports and helper functions are moved.

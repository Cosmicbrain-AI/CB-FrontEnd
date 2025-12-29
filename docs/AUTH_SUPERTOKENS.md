# Auth (SuperTokens, self-hosted)

We use **SuperTokens** (self-hosted) for end-user authentication and sessions.

Why:
- secure, modern session management
- self-hosted requirement
- integrates cleanly with React + Express
- allows us to keep marketplace policy (seller approval) in our DB

---

## 1) Auth responsibilities split

### SuperTokens is responsible for
- user authentication (email/password or passwordless)
- session creation/refresh/rotation
- logout/revocation

### Our app is responsible for
- marketplace authorization (role + sellerStatus)
- seller applications and admin approvals
- entitlements and downloads

We store an internal `users` row keyed by the SuperTokens `userId`.

---

## 2) Recommended recipes for Phase I

Phase I default:
- SuperTokens EmailPassword recipe
- Email verification required

Future:
- passkeys / WebAuthn (may be layered depending on SuperTokens capabilities and desired UX)
- enterprise SSO if needed
- SSI/Web3 as additional identity linking

---

## 3) Local dev strategy

We run SuperTokens locally via Docker.

Current:
- `docker-compose.yml` contains:
  - `postgres` (dev DB)
  - `supertokens` (SuperTokens Core using Postgres)

Start services:

```bash
docker compose up -d postgres supertokens
```

Then configure `.env` from `.env.example`.

---

## 4) Session verification in Express

Current:
- `requireActorUserId` resolves the acting user via:
  - SuperTokens session when SuperTokens is enabled
  - `DEV_AUTH_BYPASS=true` headers/query params for dev UI
  - `NODE_ENV=test` headers for tests
- `requireApprovedSeller` enforces role + `sellerStatus=approved`.

All protected endpoints must use these.

---

## 5) Agentic access

SuperTokens sessions are great for browsers.

For agents/automation, we will add Personal Access Tokens (PATs):
- hashed in DB
- scoped
- expiring
- revocable

This is orthogonal to SuperTokens and avoids forcing agents into browser-style flows.

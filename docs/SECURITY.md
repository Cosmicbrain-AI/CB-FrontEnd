# Security posture (Phase I)

This document captures the security principles and concrete measures we implement.
It is written to support “production evidence” demos and safe iteration.

Security is not a feature; it is an architecture constraint.

---

## 1) Threat model (what we defend against)

### Core assets
- Supplier uploads (GB-scale video and optional sensor streams)
- Processed bundles (sellable dataset artifacts)
- Buyer entitlements (who can download what)
- Admin privileges (seller approval, listing moderation)

### Adversaries
- Unauthorized buyers attempting to download paid bundles
- Malicious sellers attempting to access other sellers’ data
- Credential stuffing / brute force
- Session hijacking / CSRF
- Abuse of upload endpoints (DoS via huge files)

---

## 2) Authentication

We use **SuperTokens (self-hosted)** for end-user authentication and session management.

Design principles:
- Keep identity and session rotation in a dedicated, vetted system.
- Keep business authorization state (roles, sellerStatus) in our DB.

Future:
- Add SSI/Web3 login as an additional credential linked to the same internal user.

### SuperTokens specifics (Phase I)

We use **SuperTokens** (self-hosted) for end-user authentication and sessions.

Why:
- secure, modern session management
- self-hosted requirement
- integrates cleanly with React + Express
- allows us to keep marketplace policy (seller approval) in our DB

Auth responsibilities split:

**SuperTokens is responsible for**
- user authentication (email/password or passwordless)
- session creation/refresh/rotation
- logout/revocation

**Our app is responsible for**
- marketplace authorization (role + sellerStatus)
- seller applications and admin approvals
- entitlements and downloads

Local dev:
- `docker-compose.yml` runs `postgres` + `supertokens`
- start with:

```bash
docker compose up -d postgres supertokens
```

Express session verification:
- `requireActorUserId` resolves identity via:
  - SuperTokens session when enabled
  - `DEV_AUTH_BYPASS=true` headers/query for dev UI
  - `NODE_ENV=test` headers for tests
- `requireApprovedSeller` enforces role + `sellerStatus=approved`.

Agentic access:
- For non-browser automation, we will add Personal Access Tokens (PATs): hashed, scoped, expiring, revocable.

---

## 3) Authorization

We implement strict RBAC:
- `buyer`, `seller`, `admin`

And seller verification gating:
- Seller actions require `sellerStatus=approved`

Every endpoint must have explicit access checks.

### Client-side route protection

In addition to server-side authorization, we implement client-side route guards:

- **SellerPortalLayout** checks user role via `/api/auth/me`
- Buyers navigating to `/seller/*` routes see an "Access Denied" screen
- Prevents security violation where buyers could directly load seller URLs
- Server-side endpoints still enforce authorization (defense in depth)

Navigation visibility is also role-based:
- Buyers see: Home, Marketplace, My Purchases, Sell (apply)
- Sellers additionally see: Seller Portal
- Admins additionally see: Admin panel

---

## 4) Session security

When using cookie-based sessions:
- Cookies are `httpOnly`
- `secure` enabled in hosted environments
- `sameSite=Lax` by default (upgrade to Strict where safe)
- Session rotation on privilege changes (login, seller approval)

---

## 5) Upload security (GB-scale)

Large file best practice:
- Browser uploads directly to object storage via resumable/multipart sessions.
- Backend mints upload session / signed URLs.

Controls:
- Enforce max upload size per plan
- Validate mime types and basic headers
- Rate limit upload session creation

### Import security (seller-supplied signed URLs)

Phase I supports importing videos via seller-provided signed download URLs (e.g. S3 presigned GET or GCS signed URLs).

Security considerations:
- Treat this as **high-risk input** (SSRF surface).
- Enforce strict byte limits and timeouts.
- Prefer explicit host allowlisting and block private IP ranges in a follow-up PR.

---

## 6) Download security

Golden rule:
> Buyers never receive bucket credentials.

Download flow:
1) Buyer requests download
2) Server verifies entitlement
3) Server returns either:
   - signed download token that proxies through server, OR
   - object storage signed URL (S3/GCS)

Policy note (Phase I MVP):
- Seller-owned artifacts are deletable only **pre-sale**.
- Bundles with entitlements must remain available to buyers.
- See the inlined ADR section in `docs/ARCHITECTURE.md`.

Controls:
- Short TTL on signed URLs/tokens
- Log all download events
- Optional: limit downloads per entitlement per day

---

## 7) Data isolation

All seller-owned resources are scoped by ownerId:
- videos
- runs
- bundles
- listings

Never query by `id` without verifying ownership.

---

## 8) Secrets management

Never commit secrets.

Hosted best practice:
- Prefer workload identity / instance roles (no long-lived keys).
- Store remaining secrets in a secrets manager.

Local dev:
- `.env` and `.env.example`.

---

## 9) Audit logs

We maintain an audit log for:
- seller approvals/rejections/suspensions
- listing publish/unlist
- entitlement revocations

This supports investigations and investor “evidence”.

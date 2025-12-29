# Observability + analytics (SOTA visibility)

This repo’s Phase I objective is an end-to-end supplier→sale loop.
To make the marketplace and pipeline debuggable **and** measurable from day 1, we adopt
a “two-lane” telemetry strategy:

1) **Operational telemetry (engineering/SRE)**: traces, metrics, logs.
2) **Product analytics (business/marketplace)**: append-only domain events.

The key design principle: **canonical IDs everywhere**.

---

## 1) Canonical IDs (must exist in every request + artifact)

These IDs enable correlation across logs, traces, events, and DB rows.

### Request/session identity

- `requestId`: per HTTP request (returned as `X-Request-Id`)
- `sessionId`: per browser session (cookie/localStorage)

### User identity

- `userId`: authenticated user id (SuperTokens)
- `role`: `buyer | seller | admin`

Current implementation note:
- In production mode (SuperTokens enabled), `userId` comes from the session.
- In local dev/test, we support `DEV_AUTH_BYPASS=true` and accept `X-Test-User-Id` / `X-Test-User-Role`
  so the UI and Vitest integration tests can run without SuperTokens Core.

### Marketplace + pipeline entities

- `videoId`
- `processingRunId`
- `bundleId`
- `listingId`
- `orderId`
- `entitlementId`

---

## 2) Two telemetry lanes

### Lane A: Operational telemetry (engineering)

**Goal:** answer “is the system healthy?” and “why did this request/job fail?”

Minimum bar:
- structured JSON logs
- request correlation (`requestId`)
- error capture (stack traces)

Recommended SOTA path:
- **OpenTelemetry** (traces + metrics)
- Export to: Grafana Cloud / Cloud Monitoring / Honeycomb
- Error reporting: Sentry

Key metrics to instrument:
- API p50/p95 latency by route
- error rate by route
- upload sizes and durations
- pipeline stage durations + failure taxonomy
- download issuance and completion rate

### Lane B: Product analytics (business)

**Goal:** answer “what are buyers/sellers doing?” and “where is the funnel leaking?”

Best practice is an **append-only event stream** (domain events). Do **not** implement
analytics as scattered counters.

---

## 3) Domain event model (append-only)

From day 1 we model product analytics events as:

```ts
type AnalyticsEvent = {
  id: string;
  occurredAt: string; // ISO timestamp
  eventName: string;

  // Actor
  actorUserId?: string;
  actorRole?: "buyer" | "seller" | "admin" | "anonymous";
  sessionId?: string;

  // Correlation
  requestId?: string;

  // What the event is about
  subjectType?: "listing" | "order" | "bundle" | "run" | "video";
  subjectId?: string;

  // Privacy-conscious context
  ipHash?: string;
  userAgent?: string;

  // Flexible payload for event-specific fields
  properties?: Record<string, unknown>;
};
```

### Phase I minimal event taxonomy

Auth:
- `user_signed_up`
- `user_signed_in`

Seller onboarding:
- `seller_applied`
- `seller_approved`

Supplier upload + processing:
- `upload_started`
- `upload_completed`
- `run_started`
- `run_completed`
- `run_failed`
- `qc_validated` (when Phase II lands)

Marketplace funnel:
- `listing_view`
- `checkout_started`
- `purchase_completed`

Preview:
- `preview_open`

Delivery:
- `download_started`

Uploads + jobs:
- `upload_completed`
- `job_created`

---

## 4) Dashboards we should be able to answer (Phase I)

### Buyer funnel

- listing views → checkout started → purchase completed → download completed
- conversion rate and drop-off by step

### Seller funnel

- uploads → runs completed → listings published → sales

### Marketplace health

- GMV, take-rate, AOV
- top listings
- repeat buyers

### Pipeline health

- time-to-first-result
- failure reasons (by stage)
- QC tier distribution (Phase II)

---

## 5) Recommended implementation path for this repo

We will implement analytics in 3 layers:

1) **`trackEvent()` API** (server-side helper): validates schema, attaches IDs, writes to sink.
2) **Sink interface**:
   - dev: log/console sink
   - production: Postgres table (`analytics_events`) and optional export to BigQuery
3) **Aggregations**:
   - Phase I: simple SQL queries in admin/seller dashboards
   - later: materialized daily rollups and BI tooling (Metabase/Superset)

### Current implementation status

As of the current `staging` state, we have:
- `X-Request-Id` propagation on all API requests
- `trackEvent()` helper (`server/observability/analytics.ts`)
  - In `STORAGE_BACKEND=db`, persists to Postgres table `analytics_events`
  - Otherwise logs to console (dev/test)
- Implemented events include:
  - `upload_completed`
  - `job_created`
  - `seller_applied`, `seller_approved`, `seller_rejected`
  - `listing_view`, `preview_open`
  - `checkout_started`, `purchase_completed`
  - `download_started`

Known gap (explicitly planned):
- Standardize a stable cross-device `sessionId` (and how we correlate it with SuperTokens identities)
- Add `download_completed` (requires client-side confirmation callback or server byte-count tracking)

---

## 6) Privacy + security

- Never store raw IP addresses; store an HMAC hash (rotatable secret).
- Do not store secrets or payment instrument details in analytics events.
- Treat analytics events as production data: access-controlled.

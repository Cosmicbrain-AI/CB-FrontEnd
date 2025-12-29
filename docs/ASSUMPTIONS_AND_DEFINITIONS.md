# Assumptions & definitions (Phase I reference)

This document is the single source of truth for **what words mean** in this repo.
It mirrors the style of our internal Phase I definition docs.

Scope: Phase I investor MVP (supplier-to-sale loop) and the platform foundations
required to ship it.

---

## 1) Roles & gating

We have three roles:

- `buyer`: can browse, purchase, and download entitlements.
- `seller`: can upload, run processing, create listings, and see sales.
- `admin`: can approve sellers and moderate listings/orders.

### Seller verification

Sellers must be admin-verified.

`sellerStatus` lifecycle (current implementation):

- `unapproved`: default (normal buyer account)
- `approved`: can upload/publish
- `suspended`: previously approved seller is blocked

Gating rule:

- Any seller action that affects marketplace inventory requires:
  - authenticated session
  - `role = seller`
  - `sellerStatus = approved`

We keep `role` and `sellerStatus` in our **application database**, even though
authentication is delegated to SuperTokens.

---

## 2) Core domain objects

### Video
An uploaded raw media file (typically video-first).

Fields (conceptual):
- owner (seller)
- file location (local disk today; object storage later)
- metadata (size, mime, duration, fps, etc.)

### ProcessingRun
Represents a **versioned pipeline execution** for some uploaded inputs.

In Phase I, this may be simulated, but it must still produce a standardized
artifact folder and a bundle.

Properties:
- status/progress/stage
- run root URI (filesystem path today; object prefix later)
- links to outputs (bundle + QC summary)

### Bundle
The downloadable “product payload”.

In Phase I, a bundle is a **single `.zip`** containing a standardized internal
layout + manifest.

### Listing
A sellable marketplace product derived from a bundle.

Properties:
- seller
- price
- status (draft/published/unlisted)
- compatibility metadata (robot type, control mode, etc.)

### Order
Represents the purchase attempt.

Properties:
- listing
- buyer
- status (pending/paid/failed/refunded)

### Entitlement
Represents the buyer’s right to download.

Properties:
- buyer
- listing
- bundle
- active/revoked

---

## 3) Artifact contract

This repo follows a video2robot-style **artifact contract**:

- Each pipeline stage writes **well-known files** into a run folder.
- Next stage reads those outputs.
- Stages are idempotent: “if artifact exists, skip unless forced.”

The normative contract is defined in `docs/ARTIFACT_CONTRACT.md`.

---

## 4) Storage model

We separate:

1) **Metadata / control plane** → Postgres (Drizzle ORM)
2) **Large blobs** (GB scale) → object storage (or local disk for dev)

Current implementation note:
- Blobs are stored on local disk under `uploads/` and `runs/`.
- Object storage (S3-compatible) is the next planned step.

Access principles:
- Buyers never receive bucket credentials.
- Downloads are via **signed URLs or signed download tokens** after entitlement verification.

---

## 5) Payments

We implement a payments abstraction:

- Phase I: `MockPaymentProvider` (in-app checkout)
- Future: `StripePaymentProvider` (once keys provided)

Orders and entitlements must not depend on the payment provider.

---

## 6) Authentication

Authentication is **self-hosted** via SuperTokens.

- SuperTokens handles user identity + session tokens.
- Our DB handles marketplace authorization (roles/sellerStatus) and business state.
- Agentic access is planned via scoped Personal Access Tokens (PATs).

# Seller Asset Library UX / Interaction Design Review

Date: 2026-01-07/08

This document reviews the current **Seller → Asset Library** UX and proposes improvements based on the actual seller workflow (Upload → Capture → Bundle → Listing → Sale → Support).

## 0) What looked like a regression (and why)

During investigation, the working tree had uncommitted local changes that removed/reduced parts of the newer Asset Library experience (e.g. the `asset-browser.tsx` component and other UI actions).

On the branch `task/0034-seller-asset-library-ux`, I reset the tree back to the repo’s current baseline UI and confirmed:

- **Delete actions exist** today for:
  - raw videos (trash icon + confirmation dialog)
  - captures (trash icon + confirmation dialog)
- The issue you reported (“bundles created but not listed, even raw ones”) was **not a missing button** problem; it was a **data-model mismatch**: the Bundles tab was listing *published listings*, not *bundles*.

This PR restores correctness while keeping the more modern UX elements (stats, search, confirmation, etc.).

## 1) Seller mental model (recommended)

Sellers think in a pipeline:

1. **Inputs**
   - Raw videos (uploaded / imported)
   - Captures (grouping + metadata + modalities)
2. **Outputs**
   - Runs (processing outputs; QC, episodes, artifacts)
   - Bundles (downloadable payloads; raw capture bundle or processed run bundle)
3. **Go-to-market**
   - Listings (draft → published → sales)

The UI should make it obvious:

- what stage an item is in
- what the *next best action* is
- what actions are safe vs destructive

## 2) Current UX strengths

In `client/src/pages/seller-bundles.tsx` (“Asset Library”):

- Clear **tabs** for primary objects (videos / runs / captures / bundles)
- Clear **primary CTA** per item (Process / Create Listing)
- **Progress affordances** for queued/processing jobs
- **Confirmation dialog** for destructive actions
- A global **search** input across tabs

These are good foundations.

## 3) Current UX gaps (and why they matter)

### A) “Bundles” needs to be first-class (not inferred)

**Problem:** Previously, “Bundles” was effectively “Published Listings”.

**Impact:** Sellers couldn’t find a newly-created raw bundle or a run bundle that exists before publishing.

**Fix in this PR:** Bundles tab now uses `/api/seller/bundles`.

### B) Incomplete bundles / states are not clearly represented

Bundles can exist in several practical states:

- Bundle DB row exists, but `blobKey` not present yet (generation/upload in-flight or failed)
- Bundle exists + downloadable
- Bundle exists + listing exists (draft/published)

**Recommendation:** show status explicitly:

- `Bundle: generating…` (no download button; show “Retry / Regenerate” if supported)
- `Bundle: ready` (Download enabled)
- `Listing: draft` / `Listing: published` (Open listing; optionally “View marketplace” for published)

### C) “Next best action” can be more obvious

Right now, the same buttons show up on many rows, but the decision tree is implicit.

**Recommendation:** “single primary action per row” pattern:

- Raw video row:
  - If no run: **Process…** (primary)
  - If run exists: **Inspect run** (primary)
- Capture row:
  - If no bundle: **Generate raw bundle** (primary)
  - If bundle exists: **Create listing** / **Open listing** (primary)
- Bundle row:
  - If listing exists: **Open listing**
  - Else: **Create listing**
  - Secondary: Download

### D) Global search is helpful, but filtering/sorting is missing

Sellers will accumulate many assets quickly.

**Recommendation (quick win):** per-tab filter chips:

- Bundles tab: `All` | `Raw capture` | `Run-processed`
- Captures tab: `All` | `Has bundle` | `No bundle`
- Runs tab: `All` | `Validated` | `Unverified`

Optional: sortable by newest/oldest.

### E) Deletion semantics need stronger guardrails

Current behavior supports deletion of videos and captures.

**Recommendation:**

- For capture deletion, show a “This will delete associated modalities and detach videos” warning.
- If a capture has a bundle and/or listing, consider:
  - block deletion (recommend archive)
  - or require a typed confirmation (“DELETE”) for destructive cascades

This prevents accidental data loss.

## 4) Proposed roadmap (prioritized)

### Tier 0 (this PR)
- Correctness: **Bundles tab lists real bundles** (raw + run) and supports download + “create/open listing”.

### Tier 1 (high ROI, low risk)
1. Add bundle row status badges:
   - `Raw` vs `Run` badge
   - Downloadable vs “Generating”
   - Listing status badge (draft/published)
2. Add per-tab filter chips
3. Improve empty-states with contextual CTAs:
   - Bundles empty: “Go to Captures” / “Upload Video”

### Tier 2 (workflow streamlining)
1. Move the seller toward a single “Pipeline” view:
   - show a timeline row: Video → Run → Bundle → Listing
2. Add “Create capture from selected videos” flow using `AssetBrowser` (multi-select)
3. Add bulk actions:
   - bulk delete videos
   - bulk tag or categorize

### Tier 3 (polish)
1. Saved views (“Kitchen POV”, “Warehouse”, etc.)
2. Keyboard navigation + quick actions
3. Inline preview tooltips

## 5) Open questions

To avoid building the wrong UX, I’d like your direction on:

1. Should “Asset Library” be a **tabbed table** (current) or a **single unified pipeline list**?
2. Do we want to display bundles with missing `blobKey` as:
   - hidden (only show downloadable)
   - visible with “Generating/Failed” state
3. Deletion policy:
   - Can sellers delete bundles?
   - Can sellers delete a capture that already has a published listing?

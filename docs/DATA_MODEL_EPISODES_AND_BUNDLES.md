# Episodes, Variations, and Bundles (data model + UX direction)

This doc captures the target mental model for **episodes** in the marketplace and how sellers should build bundles over time.

## Current MVP reality (Phase I)

- A **Processing Run** currently produces **one** logical episode.
- That episode is represented by a canonical file:
  - `runs/<runId>/dataset/episodes.json`
- Marketplace “Episodes” UI must reflect this file. No synthetic placeholders.

## Definitions (target)

### Episode
An **Episode** is a single, replayable datapoint (trajectory) with associated metadata.

Minimum fields:
- `episodeId`
- `index`
- `durationSec`, `fps`, `frames`
- tags: `skillTags`, `scene`
- validations (per robot): IK success, violations, etc.

### Variation
A **Variation** is a different rendering of the same underlying task intent, created by changing:
- physical parameters (mass/friction/compliance)
- camera intrinsics/extrinsics
- appearance/lighting/background
- sensor modality (RGB vs depth vs tactile)

Variations typically produce **additional episodes** (or additional per-episode “views”).

### Bundle
A **Bundle** is what buyers download. It should contain:
- episode index (`dataset/episodes.json`)
- artifacts referenced by the index
- provenance (`inputs/metadata.json`, `qc/*`, etc.)

## Recommended evolution (Phase II+)

### Data model direction

To support “multiple episodes per listing” and “bundling across runs”, we will want:

1) **Episodes become first-class DB entities**
- `episodes` table keyed by `episodeId`
- `episode_variants` table for per-variation assets

2) **Bundles reference many episodes**
- `bundle_items` join table `{ bundleId, episodeId, variantId? }`

3) **Listings reference bundles** (already true)

### UX direction (seller flow)

Goal: “super intuitive and smooth” while remaining scalable.

#### Seller workflow steps
1. **Upload video** (Raw Videos)
2. **Process → Run** (Processing Runs)
3. **Inspect Run**
   - preview input + replay
   - QC snapshot
   - episode(s) produced by this run
4. **Create Listing**
   - choose what to include in the bundle:
     - episode(s)
     - variations (when available)
     - include/exclude raw video
   - set title/price/tags

#### Future: “Bundle Builder” UX

Instead of “Create Listing from Run” being 1-click, evolve it to:

**Create Listing → Bundle Builder**
- Left rail: selectable sources
  - Runs
  - Episodes (derived from runs)
  - Variations (derived from episode)
- Main panel: “Bundle Contents” (what buyer gets)
- Right panel: “Quality + Compatibility summary”
  - robot coverage
  - qc tier distribution
  - total hours / episodes count

This approach scales as we add segmentation and physical-parameter sweeps.


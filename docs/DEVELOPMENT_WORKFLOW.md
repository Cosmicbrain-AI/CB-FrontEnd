# Development workflow (branching, PRs, testing)

This document defines the **standard, repeatable workflow** for developing in this repo.
It intentionally mirrors the workflow used across our internal projects so future devs can pick up
this repo quickly.

## Core principles

1. **Small PRs**: Prefer incremental changes that can be reviewed quickly.
2. **Always green**: `main` must always pass required checks.
3. **Reproducibility**: PR descriptions must include commands to reproduce results.
4. **Sequential PRs (no stacking)**: When shipping a series of PRs, do not stack PRs.
5. **Local-only by default**: **Do not push to origin** unless explicitly instructed.

---

## Trunk strategy: `staging` (integration) and `main` (release)

This repo uses a two-branch trunk model:

- `staging`: **integration trunk**. All feature/task branches are based on `staging` and merged back into `staging`.
- `main`: **release branch**. We fast-forward `main` to the current `staging` only when explicitly instructed (e.g. milestone cut).

Rules:
- `staging` must be **always green**.
- `main` must be **always green**.
- **Never commit directly to `main`.** All work lands in `staging` first.
- No long-lived divergence: `main` advances by fast-forward from `staging`.
- Local-only: we can keep this workflow entirely local until we decide to push.

### Practical rule of thumb

Treat `staging` as “the thing we build on every day”.

`main` is only advanced when we want a clean, milestone-quality line of history.

---

## Golden commands (required before merging)

This repo is Node/TypeScript. The equivalents of `make test` / `make smoke` are:

```bash
npm ci
npm run check
npm run test
npm run smoke
npm run build
```

Notes:
- `npm run test` and `npm run smoke` are part of the default workflow.

---

## Dependency and vulnerability policy

This repo is a marketplace that will handle large data and payments.
We treat dependency hygiene as a first-class operational requirement.

TL;DR:
- Do **not** blindly run `npm audit fix --force`.
- Do fix high/critical issues quickly, but only via a tested PR.
- The lockfile (`package-lock.json`) is the build source of truth.

Why not blindly auto-fix?
- `npm audit fix --force` can introduce breaking upgrades and change runtime behavior silently.

Our rule: **every dependency change is a PR with a test plan**.

Best practice process:
1) Classify vulnerabilities (Critical/High vs Moderate/Low)
2) Prefer minimal, targeted upgrades (upgrade the direct dependency pulling the vulnerable transitive)
3) Verify locally:

```bash
source ~/.nvm/nvm.sh
nvm use
npm ci
npm run check
npm run test
npm run smoke
```

4) Track baseline per milestone:
- record `npm audit` summary
- record what was fixed
- record what is deferred + rationale

---

## Task → branch → PR lifecycle

### 1) Define the task (PR scope)

Before coding, write a short “PR task definition”:

- **Goal**: what user-visible outcome are we delivering?
- **Non-goals**: what is explicitly out of scope?
- **Acceptance criteria**: how do we know it works?
- **Test plan**: what commands must pass?

Put this in the PR description (or in an issue).

### 2) Create a branch

We use **monotonic, sequential branch numbers** plus a short slug.

Format:

```
task/NNNN-short-kebab-slug
```

Where:
- `NNNN` is a 4-digit sequence (0001, 0002, 0003, ...)
- slug is a short description of the change

Examples:
- `task/0001-dev-standards-docs`
- `task/0004-auth-supertokens`
- `task/0012-listings-model`

Create the branch:

```bash
git checkout staging
git checkout -b task/0001-dev-standards-docs
```

### 3) Implement with coherent commits

Commit early and often, but keep commits coherent.

Guidelines:
- Prefer **imperative** messages:
  - `feat: add seller application endpoints`
  - `fix: enforce sellerStatus gating for uploads`
  - `chore: add smoke test harness`
- Avoid “WIP” commits on `main`. WIP commits are okay on task branches.

### 4) Run validation locally

Required before requesting review/merging:

```bash
npm run check
npm run test
npm run smoke
```

If build output is affected:

```bash
npm run build
```

### 5) Open a PR (local process)

We use PR language even if we are working locally.

PR title format:

```
[task/NNNN] Short title
```

PR description should include:
- Task definition
- Summary of changes
- Test plan output (paste commands run)
- Follow-ups (explicitly listed)

### 6) Review and merge

Rules:
- `staging` must be green.
- `main` must be green.
- Merge target for PRs is `staging`.
- Prefer squash merge unless commit history is meaningful.
- Delete the branch after merge.

#### Sequential PR rule (avoid rebases)

When executing a series of PRs (0001..0020), **do not stack unmerged PRs on top of each other**.

Instead:

1. Create branch for PR N from `staging`.
2. Finish PR N, run tests, merge it into `staging`.
3. Create branch for PR N+1 from the updated `staging`.

This keeps branches small, avoids long-lived rebases, and reduces merge conflicts.

### 7) Post-merge hygiene

After merging into `main`:

```bash
git checkout main
git pull --ff-only  # only if origin updates are explicitly desired
git branch -d task/NNNN-your-branch
```

Important: do **not** push to origin unless instructed.

---

## Release step (fast-forward `main`)

Only when explicitly instructed:

```bash
git checkout main
git merge --ff-only staging
```

### Why fast-forward only?

This ensures `main` is a clean sequence of milestone cut-overs:
- easy to bisect
- easy to demo
- minimal noise

This preserves a clean history where `main` is a series of milestone fast-forwards.

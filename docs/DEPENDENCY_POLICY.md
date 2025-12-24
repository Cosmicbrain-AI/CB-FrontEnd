# Dependency and vulnerability policy

This repo is a marketplace that will handle large data and payments.
We treat dependency hygiene as a first-class operational requirement.

## TL;DR

- **Do not** blindly run `npm audit fix --force`.
- **Do** fix high/critical issues quickly, but only via a tested PR.
- The lockfile (`package-lock.json`) is the build source of truth.

---

## Why not blindly auto-fix?

`npm audit fix --force` can:
- introduce breaking dependency upgrades
- change runtime behavior silently
- increase operational risk right before a demo

Our rule is: **every dependency change is a PR with a test plan**.

---

## What we do instead (best practice)

### 1) Classify vulnerabilities

- **Critical/High**: fix or mitigate quickly (within 1–2 PRs), unless it requires a major breaking upgrade.
- **Moderate/Low**: batch periodically or fix opportunistically when touching related areas.

### 2) Prefer minimal, targeted upgrades

- Upgrade the direct dependency that pulls the vulnerable transitive package.
- Avoid wide “update everything” churn.

### 3) Always verify

For any dependency updates:

```bash
source ~/.nvm/nvm.sh
nvm use
npm ci
npm run check
npm run test
npm run smoke
```

### 4) Track the baseline

We keep `package-lock.json` committed.

For each milestone cut, we record:
- current `npm audit` summary
- what was fixed
- what is deferred (with rationale)

---

## Tools

- `npm audit` for visibility
- Dependabot (optional later if we push to GitHub)


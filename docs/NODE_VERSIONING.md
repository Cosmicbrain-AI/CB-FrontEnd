# Node/NPM versioning

This repo uses **nvm** to pin a stable Node runtime.

## Why we pin versions

- Prevents “works on my machine” drift.
- Keeps CI and local dev consistent.
- Reduces supply-chain risk by staying on a vetted LTS line.

## Policy

- We standardize on **Node 22 (Active LTS)**.
- The exact version is pinned in `.nvmrc`.
- `package.json#engines` enforces a compatible range.
- `.npmrc` sets `engine-strict=true` to fail fast on incorrect runtimes.

## Using nvm

```bash
source ~/.nvm/nvm.sh
nvm use

node -v
npm -v
```

If the version is not installed:

```bash
source ~/.nvm/nvm.sh
nvm install
nvm use
```

## Notes

- If you are using a non-bash shell, ensure nvm is initialized in your shell profile.


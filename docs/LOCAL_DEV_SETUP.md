# Local dev setup

This repo is built as a full-stack TypeScript app:

- React (Vite) frontend
- Express API server
- Postgres via Drizzle (will be wired in PR0003)
- SuperTokens self-hosted auth (wired in PR0004)

This doc is written so any dev can get productive quickly.

---

## 1) Prerequisites

- Node.js 20+
- npm 9+
- Docker (recommended) for Postgres and SuperTokens locally

We strongly recommend using **nvm** (Node Version Manager) and the repo-pinned Node version.

---

## 2) Install dependencies

Use the repo Node version:

```bash
source ~/.nvm/nvm.sh
nvm use
```

```bash
npm ci
```

---

## 3) Environment variables

Create `.env` (do not commit) based on `.env.example` (added in later PRs).

For now, the server starts without DB/auth, but future PRs will require:

- `DATABASE_URL=postgres://...`
- `SUPERTOKENS_CONNECTION_URI=http://localhost:3567`
- `SUPERTOKENS_API_KEY=...` (if configured)

---

## 4) Run the dev server

```bash
npm run dev
```

This runs the Express server in development mode, which mounts Vite middleware and serves the SPA.

---

## 5) Golden validation commands

```bash
npm run check
npm run test
npm run smoke
npm run build
```

Notes:
- `test` and `smoke` targets will be introduced in PR0002.

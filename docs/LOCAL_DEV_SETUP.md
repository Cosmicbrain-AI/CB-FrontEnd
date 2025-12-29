# Local dev setup

This repo is built as a full-stack TypeScript app:

- React (Vite) frontend
- Express API server
- Postgres via Drizzle (wired; optional via `STORAGE_BACKEND=db`)
- SuperTokens self-hosted auth (wired in PR0004)

This doc is written so any dev can get productive quickly.

---

## 1) Prerequisites

- Node.js 22 (see `.nvmrc`)
- npm 10+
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

Create `.env` (do not commit) based on `.env.example`.

### Dev UI auth bypass (temporary)

Until SuperTokens web auth is wired in the frontend, you can enable a development-only
UI flow using explicit env flags.

As of PR0013, `npm run dev` defaults to enabling dev auth automatically:

- `DEV_AUTH_BYPASS=true` (server)
- `VITE_DEV_AUTH=true` (client)

You can still override them if needed:

```bash
DEV_AUTH_BYPASS=false VITE_DEV_AUTH=false npm run dev
```

And you can pin a default user/role via env if you prefer:

```bash
export VITE_DEV_AUTH_USER_ID=seller-user-1
export VITE_DEV_AUTH_ROLE=seller   # or admin
```

Or switch at runtime using the "Dev Auth" switcher shown at the top of key pages.

### Observability / analytics

Optional (recommended) to avoid reversible IP hashes:

```bash
ANALYTICS_IP_HASH_SECRET=<random-secret>
```

For now, the server defaults to in-memory storage, but DB-backed storage is available:

- `STORAGE_BACKEND=memory|db`
- `DATABASE_URL=postgres://...` (required when `STORAGE_BACKEND=db`)
- `SUPERTOKENS_CONNECTION_URI=http://localhost:3567`
- `SUPERTOKENS_API_KEY=...` (if configured)

---

## 4) Run the dev server

```bash
npm run dev
```

This runs the Express server in development mode, which mounts Vite middleware and serves the SPA.

### Optional: run Postgres locally (for DB storage)

```bash
docker compose up -d postgres
```

Then set in `.env`:

```bash
STORAGE_BACKEND=db
DATABASE_URL=postgres://cb:cb@localhost:5432/cb
```

Apply schema:

```bash
npm run db:push
```

### SuperTokens (local)

```bash
docker compose up -d supertokens
```

Then set in `.env`:

```bash
SUPERTOKENS_CONNECTION_URI=http://localhost:3567
```

---

## 5) Golden validation commands

```bash
npm run check
npm run test
npm run smoke
npm run build
```

Notes:
- `npm run test` runs Vitest in `NODE_ENV=test`.
- `npm run smoke` currently aliases `npm run test -- --reporter=verbose`.

# Python environment (venv / uv) — backend and future pipeline workers

This repo is primarily a Node/React application, but it also contains a Python backend
in `backend/` (FastAPI Gemini service) and we expect future pipeline workers to
include Python components.

This document establishes the **venv-first** standard (mirroring `../mujoco_test`).

---

## 1) Principles

1) **Never install Python deps globally** (no system `pip install`).
2) Each Python subproject owns its own environment and lockfile.
3) Commands should be reproducible and documented in PRs.

---

## 2) `backend/` (FastAPI Gemini service)

The `backend/` folder is a standalone Python project with:
- `pyproject.toml`
- `uv.lock`

We standardize on `uv` for dependency management (fast, reproducible).

### Setup

```bash
cd backend

# Create/refresh virtualenv + install deps from lock
uv sync

# Run the API
uvicorn main:app --host 0.0.0.0 --port 8000
```

### Running tests

```bash
cd backend
uv run python tests/full_e2e_test.py
```

---

## 3) Future pipeline workers (planned)

As we add video→pose→robot processing workers, we will:
- create a dedicated Python package (e.g. `workers/` or `pipeline/`)
- manage dependencies with `uv` and a lockfile
- avoid mixing worker deps with the Node app deps

---

## 4) PR requirements for Python changes

Any PR that changes Python code must include:
- commands run (e.g. `uv sync`, `uv run ...`)
- version info (`python --version`, `uv --version` if relevant)


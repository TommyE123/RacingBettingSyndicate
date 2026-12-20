# RacingBettingSyndicate frontend

The Next.js (App Router) web UI for the syndicate. It reaches the FastAPI backend through its
`/api` proxy route, using `BACKEND_URL` (default `http://localhost:8420`).

It started from the Devias Kit Free baseline (Material Kit React, MIT). See `SOURCE.md` for the
import details and `LICENSE.md` for the licence.

## Quick start

Run these from `frontend/`. The project uses pnpm, so enable it first with `corepack enable`
(or `npm install -g pnpm@12.14.0`).

- Install dependencies: `pnpm install --frozen-lockfile`
- Start the dev server on port 3420: `pnpm dev -p 3420`
- Build for production: `pnpm build`
- Lint and type-check: `pnpm lint` and `pnpm typecheck`

## Tests

- Browser demo (static export with a mock API): `pnpm build:demo`, then `pnpm test:demo-e2e`.
- UI end-to-end tests: `bash e2e-ui/run.sh [scope] [mode]`.

See the repository `README.md` for the full set of commands and settings.

## Layout

- `src/app`: App Router pages, layouts and the `/api` proxy route.
- `src/components`, `src/contexts`, `src/hooks`, `src/lib`: shared UI and helpers.
- `src/demo`: the mock API used by the browser demo.
- `e2e-ui`, `e2e-demo`: Playwright specs.
- `public`: static assets.

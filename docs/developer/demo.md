# Browser demo

The public demo at <https://tommye123.github.io/RacingBettingSyndicate/> is the real web UI
with made-up data, running entirely in the visitor's browser. It lets people click around
bet slips, returns, the leaderboard and stats without an account. There is no server, no
database and no shared state: each browser tab has its own copy, and a reload, **Reset demo**
or 15 idle minutes starts it again.

It is deliberately simple. The API calls the UI makes get sample data and the changes the
demo allows, but the demo can never reach the real syndicate's data, and the real
deployment contains none of its code.

## What a visitor can do

- Opens signed in as a demo member (Sam Sample). The **Member / Admin** switch in the banner
  changes who they are viewing as, without losing their changes.
- Enter, edit, void and restore bet slips; declare and clear returns. The leaderboard,
  daily winners, trophies and stats are recalculated from the slips, with the same rules as
  `app/ledger.py` and `app/bets.py`.
- Browse bet sheets, the admin users and competition pages, and the audit log.
- Not available: uploading, editing or deleting sheet photos (so the demo cannot host
  files), creating or editing users, competitions, days and entries, and changing a
  password. The mock answers those with "That is not available in the demo".

Every page shows a "Demo: data is fictional" banner with the release it was built from.

## How it works

`pnpm build:demo` (`frontend/scripts/build-demo.mjs`) builds the normal frontend with
`NEXT_PUBLIC_DEMO=true`, which switches on four differences:

- `next.config.mjs` makes a static export (`output: 'export'`) under the Pages sub-path
  `/RacingBettingSyndicate` (`NEXT_PUBLIC_BASE_PATH`), with trailing slashes. The script moves
  the `/api` proxy route aside for the build, because Next.js cannot export a route handler,
  and puts it back afterwards.
- `src/lib/api.ts` sends every request to `src/demo/mock-api.ts` instead of `fetch`.
- `src/app/layout.tsx` adds the banner (`src/components/demo/demo-banner.tsx`).
- The service worker is not registered, and sheet photos show one fictional picture
  (`public/demo/sheet.svg`).

The flag is replaced at build time, so a normal `pnpm build` leaves all demo code out of
its bundles.

| File                                     | What it is                                                     |
|------------------------------------------|----------------------------------------------------------------|
| `src/demo/seed.ts`                       | The sample data, generated from a fixed seed (synthetic only). |
| `src/demo/mock-api.ts`                   | The routes, rules and in-memory state behind `api()`.          |
| `src/demo/ledger.ts`, `src/demo/bets.ts` | Ports of the backend's standings, stats and bet pricing.       |
| `e2e-demo/`, `playwright.demo.config.ts` | The smoke test, and a server that mimics GitHub Pages.         |

The seed places the four festival days around today, so two are settled, one is under way
and one is still to come, whenever the visitor opens it.

## Keeping it working

The demo only needs to keep the pages working, not to match the backend exactly. If the UI
starts calling a new API route, add a handler for it in `mock-api.ts`; otherwise the demo
answers it with a 404 and the smoke test fails on the console error. If the backend changes
how standings, stats or bet cost are worked out, update `src/demo/ledger.ts` or
`src/demo/bets.ts` to match. A new dynamic route (such as `/dashboard/bets/[id]`) needs
`generateStaticParams` using `staticIds` from `src/lib/demo.ts`, or the static export fails.

## Running it locally

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm build:demo
pnpm exec playwright install --with-deps chromium
pnpm test:demo-e2e
```

The test serves `frontend/out/` at `http://localhost:4173/RacingBettingSyndicate/` the way
GitHub Pages does. To look at it yourself, run `node e2e-demo/serve.mjs` after the build and
open that address.

## Deployment

`.github/workflows/demo-pages.yml` runs when a release is published, which Release Please
does when its Release PR is merged. It builds the demo from the release tag, runs the smoke
test against the built files and deploys them to GitHub Pages. If the build or test fails,
nothing is deployed and the live demo stays as it was. **Actions, Demo (GitHub Pages), Run
workflow** redeploys a release tag by hand.

The same workflow also runs on pull requests that change `frontend/`, `app/` or the workflow
itself. Those runs build the demo and run the smoke test only; the deploy job runs for release
tags only, so a pull request can never publish anything.

One-off setup, in the repository settings:

1. Pages: set the source to **GitHub Actions**.
2. Environments, `github-pages`: allow deployments from `v*` tags only.
3. The first deployment happens when the first release is published; there is none yet.

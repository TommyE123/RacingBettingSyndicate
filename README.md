# RacingBettingSyndicate

Racing tournament betting, league management &amp; results automation platform

## Backend

The FastAPI backend lives in `app/` and stores everything in a SQLite database
(`/data/rbs.sqlite3` in the container, on the `backend-data` volume).

What exists so far:

- sign in and sign out, with admin and member accounts (admins create all accounts)
- admin management of users, competitions, competition days and who is entered
- bet slips: any UK bet type from a single to a Goliath, plus perms, over horses on one or more
  days; the cost is worked out from the bet type and checked against the budget
- photos of written bet sheets, with the slips entered from each one totalled against it
- reading a sheet photo's text (OCR) into the bet form as a draft to check, when set up
- returns declared per slip by the member or an admin; nothing is settled
  from prices. Changing what was bet (stake, type, each way or a horse's day)
  clears the return so it is entered again; correcting a name, race time or
  note keeps it
- the leaderboard, daily winners, both trophies, and statistics, all worked out from the slips
- an audit log of every change, recording who made it and when

Going over the budget needs a confirmation and is flagged. Void slips are kept, not deleted.
The racecard and automatic settlement are not built.

### Settings

| Variable                                   | Purpose                                                             | Default                       |
|--------------------------------------------|---------------------------------------------------------------------|-------------------------------|
| `RBS_DATABASE_URL`                         | SQLAlchemy URL of the SQLite database                               | `sqlite:////data/rbs.sqlite3` |
| `RBS_ADMIN_USERNAME`, `RBS_ADMIN_PASSWORD` | First admin, created only while there are no users                  | unset                         |
| `RBS_COOKIE_SECURE`                        | Send the session cookie over HTTPS only; set `false` for plain HTTP | `true`                        |
| `RBS_UPLOAD_DIR`                           | Where bet sheet photos are stored                                   | `/data/uploads`               |
| `RBS_OCR_ENDPOINT`, `RBS_OCR_KEY`          | Azure AI Vision resource that reads sheet photos (see below)        | unset (reading is off)        |

### Reading sheet photos (OCR)

The "Read from photo" button on the bet form sends the sheet photo to the Read feature of
[Azure AI Vision](https://learn.microsoft.com/azure/ai-services/computer-vision/concept-ocr)
and puts the lines it finds into the "Paste a list" box. Handwriting is often misread, so the
text is only a draft: the person entering the bet checks it against the photo, and nothing is
saved until they save the bet. Only the sheet's owner or an admin can read a sheet, and HEIC
photos cannot be read.

To turn it on, create an Azure AI Vision (Computer Vision) resource in the Azure portal and set
`RBS_OCR_ENDPOINT` to its endpoint (`https://<name>.cognitiveservices.azure.com/`) and
`RBS_OCR_KEY` to one of its keys. Keep the key out of the repository, for example in a local
`.env` file. The button stays hidden while either setting is missing.

The free F0 pricing tier is enough for the syndicate: it stops reading once its allowance
runs out instead of charging, and it limits how many reads it takes each minute (the app asks
people to try again in a minute when Azure refuses for that reason). To move to the paid tier,
for example on an MSDN or Visual Studio subscription's Azure credit, change the resource's
pricing tier in the portal to S1 (the paid tier of a Computer Vision resource), or create a paid
resource and point the two settings at it. A multi-service Azure AI services resource, whose
paid tier is S0, works too. Nothing in the app depends on the tier. Microsoft plans to retire
this Image Analysis 4.0 API on 25 September 2028.

### Running locally

```bash
mkdir -p data
pip install -r requirements-dev.txt
RBS_DATABASE_URL=sqlite:///./data/rbs.sqlite3 \
  RBS_UPLOAD_DIR=./data/uploads RBS_ADMIN_USERNAME=admin \
  RBS_ADMIN_PASSWORD=change-me-please RBS_COOKIE_SECURE=false \
  python -m app.main
```

The API is then on <http://localhost:8420>, with interactive documentation at `/docs`.
Run the tests with `pytest`.

## Web UI

The Next.js app in `frontend/` started from the Devias Kit (see `frontend/SOURCE.md`) and is
now the syndicate's site: home, add a bet, all bets, enter returns, leaderboard, stats, bet
sheets, rules and my account, plus admin pages for users, competitions and the audit log.

**[Try the interactive demo](https://tommye123.github.io/RacingBettingSyndicate/)**: the real
web UI with made-up data, running in your browser with no account. It is rebuilt for every
release; see [the demo guide](docs/developer/demo.md).

The browser only talks to the web UI. Requests to `/api/...` are passed on to the backend by
`frontend/src/app/api/[...path]/route.ts`, so the session cookie stays on one site.

| Variable      | Purpose                                  | Default                 |
|---------------|------------------------------------------|-------------------------|
| `BACKEND_URL` | Where the web UI reaches the backend API | `http://localhost:8420` |

To run it locally, start the backend as above, then:

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm dev -p 3420
```

Open <http://localhost:3420> and sign in with the first admin's username and password.
Browsers only keep the session cookie over plain HTTP when `RBS_COOKIE_SECURE=false`, so set
that for local use or whenever the site is not served over HTTPS (Compose included).

### Installing the app

The web UI is a Progressive Web App, so members can install it to a phone's home screen or a
computer and open it full screen like an app.

- Chrome and Edge (Android and desktop) show an **Install app** button in the top bar when the
  browser offers installation.
- iOS has no install prompt, so iPhone and iPad users see a dismissible hint: tap Share, then
  **Add to Home Screen**.

It is made of `frontend/src/app/manifest.ts` (served at `/manifest.webmanifest`, built from
`config.site` in `frontend/src/config.ts`), the icons in `frontend/public/icons/` (rendered from
`icon.svg` and `icon-maskable.svg` in the same folder), and the service worker
`frontend/public/sw.js`, registered by `frontend/src/components/core/pwa/pwa-provider.tsx`. The
service worker never caches pages or `/api` requests, so no bets, returns or standings are stored
on the device and signing out leaves nothing behind. It caches only Next's content-hashed build
files, and shows `frontend/public/offline.html` when a page can't load. Bump `CACHE_VERSION` in
`sw.js` whenever `offline.html` changes.

The service worker is registered only by production builds. To check installability locally:

```bash
cd frontend
pnpm build
pnpm start -p 3420
```

Then open <http://localhost:3420> in Chrome and look at DevTools, Application, Manifest. Browsers
allow installing only over HTTPS, or from `localhost`, so a deployment needs HTTPS for the app to
be installable (which also suits the default `RBS_COOKIE_SECURE=true`).

## UI E2E suite (Playwright)

End-to-end tests in `frontend/e2e-ui/` drive the real web UI in Chromium against a running
backend. One script, `frontend/e2e-ui/run.sh [scope] [mode]`, runs them in CI and from the
`RBS: Run UI E2E` VS Code task, so a CI failure reproduces locally with the same command.

|                   | CI                                                        | Development                                                 |
|-------------------|-----------------------------------------------------------|-------------------------------------------------------------|
| Started by        | `production-smoke-test.yml`, called by `docker-build.yml` | The VS Code task, or `bash frontend/e2e-ui/run.sh`          |
| Stack             | The images built in the same run                          | `docker-compose.yml` + `docker-compose.dev.yml`, built here |
| Web UI / backend  | Ports 3421 / 8421                                         | Ports 3420 / 8420                                           |
| `UI_E2E_BASE_URL` | Set, so the script uses the running stack                 | Unset, so the script starts it, and removes it if it did    |
| Scope and mode    | `full headless`                                           | Picked when the task runs; `smoke headless` by default      |

- **Scopes** are tags on the tests: `smoke` (the default), `full` (everything), or one area:
  `auth`, `betslips`, `standings` or `admin`.
- **Modes**: `headless` (the default, as in CI), or `ui` to watch and debug in Playwright UI
  mode at <http://localhost:9323>. It listens on 127.0.0.1; set `UI_E2E_UI_HOST=0.0.0.0` only
  to reach it from another machine, since anyone who can reach it can read the project's files.
  If port 9323 is already in use, the script exits 3.
- **One run at a time** uses the dev stack: a second run started while one is active exits 3
  rather than replacing the stack and its admin password. A run also exits 3 if the
  `racingbettingsyndicate-dev` project already has containers, so it never recreates a stack
  you started. Remove it first, or run against it with `UI_E2E_BASE_URL`.
- **Exit codes**: 0 passed, 1 a test failed, 2 bad arguments, 3 the environment could not be
  set up: a missing tool, a non-local `UI_E2E_BASE_URL`, an existing or uninspectable dev stack,
  a held lock, a stack that did not start or does not answer, a test admin that could not sign
  in or is not an administrator, or a dev stack that could not be removed after passing tests.
- **Test data** is synthetic. The backend starts with an empty, throwaway database and makes
  its first admin from `RBS_ADMIN_USERNAME` and `RBS_ADMIN_PASSWORD`; the script or CI
  generates a new password for each run. Each test then creates its own users and
  competition through the admin API, so tests do not depend on each other. Nothing new is
  switched on in production: the first-admin bootstrap already exists and only runs while the
  database has no users.
  Against a stack you started yourself, the suite deletes nothing: the users it made are
  deactivated, but they and their competitions, days, entries, bet slips and audit records
  stay (names start with `e2e-`), and the admin stays active. Use a throwaway stack.
- **Reports**: `frontend/playwright-report-ui/` and `frontend/test-results-ui/` (gitignored),
  with screenshots and traces kept only for failing tests. CI uploads them as the
  `ui-e2e-report` artifact when the suite fails.

To run against a stack you started yourself, point the script at it and give it the admin it
can use. That admin must be the stack's first admin, created in an empty database. The suite
creates users and competitions and never deletes them, so the script only accepts `localhost`,
`127.0.0.1` or `[::1]` and exits 3 for any other host. Set `UI_E2E_ALLOW_REMOTE=true` only for a
throwaway stack on another machine, never for a real deployment:

```bash
UI_E2E_BASE_URL=http://localhost:3420 UI_E2E_ADMIN_USERNAME=admin \
  UI_E2E_ADMIN_PASSWORD=change-me-please bash frontend/e2e-ui/run.sh smoke
```

The script needs `pnpm install --frozen-lockfile` in `frontend/` and Chromium
(`pnpm exec playwright install --with-deps chromium`), both done by the Dev Container.
Specs that change state other tests can see go in `frontend/e2e-ui/exclusive/`, which runs
one test at a time after the rest; everything else goes in `frontend/e2e-ui/parallel/`.

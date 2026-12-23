# Developer guide

A map of the code and how to run and test it. Commands and settings that the
[README](../../README.md) already gives are linked, not repeated.

## Architecture

```text
Browser ──> Next.js web UI (port 3420) ──/api/*──> FastAPI backend (port 8420) ──> SQLite
                                                                               └─> photos
```

The browser talks only to the web UI. `frontend/src/app/api/[...path]/route.ts` passes `/api/...`
on to `BACKEND_URL`, so the session cookie is first-party. It forwards only the `accept`,
`content-type` and `cookie` request headers, and refuses bodies over 16 MB. FastAPI's `/docs`
is not under `/api`, so reach it on the backend port.

### Backend (`app/`)

| Path                     | Contents                                                    |
|--------------------------|-------------------------------------------------------------|
| `main.py`                | App factory, `/health`, first-admin bootstrap               |
| `config.py`              | Settings read from the environment                          |
| `db.py`, `models.py`     | SQLite engine and tables                                    |
| `schemas.py`             | Request and response shapes                                 |
| `deps.py`, `security.py` | Signed-in user and admin checks, passwords, session tokens  |
| `bets.py`                | Bet types, cost of a slip, race times, horse-name matching  |
| `ledger.py`              | Standings and statistics, as pure functions                 |
| `audit.py`               | Writes audit rows                                           |
| `routers/`               | `auth`, `admin`, `competitions`, `bets` and `sheets` routes |

Things to know before changing it:

- Money is whole pence, never floats. The database also checks that a slip's stake equals
  unit stake × lines (× 2 each way).
- Every transaction starts with `BEGIN IMMEDIATE`, so a check and the write that depends on it
  cannot interleave. Don't hold a transaction open while waiting on a client.
- Record every change with `audit.record` in the same transaction. Never put secrets in it.
- Standings are never stored. See
  [how they are calculated](../user/calculations.md).
- Tables are created at startup with `create_all`. There is no migration tool, so changing an
  existing table does not change an existing database.
- Sessions last 30 days, in the `rbs_session` cookie. Only a hash of the token is stored.

### Web UI (`frontend/src/`)

| Path          | Contents                                             |
|---------------|------------------------------------------------------|
| `app/`        | Next.js App Router pages and the `/api` proxy        |
| `components/` | Screens, grouped by area                             |
| `contexts/`   | Signed-in user, chosen competition, notifications    |
| `lib/`        | API client, money, day and bet helpers               |
| `demo/`       | The browser demo's mock API and ports of the backend |

A change to how cost or standings are worked out also needs `demo/bets.ts` or `demo/ledger.ts`
updating, and a new API route needs a handler in `demo/mock-api.ts`. See the
[demo guide](demo.md).

## Running it

- **Locally:** [backend](../../README.md#running-locally), then
  [web UI](../../README.md#web-ui).
- **Settings:** the [`RBS_*` table](../../README.md#settings), and `BACKEND_URL` under
  [web UI](../../README.md#web-ui).
- **Dev Container:** `.devcontainer/` installs the tools and dependencies.

### Docker Compose

Put `RBS_ADMIN_USERNAME` and `RBS_ADMIN_PASSWORD` in a `.env` file (never commit it), then:

```bash
docker compose up --build
```

- The web UI is on port 3420 and the backend on 8420.
- The database and photos are on the `backend-data` volume, mounted at `/data`. Back up both
  together.
- `docker-compose.yml` passes the backend only the two admin settings and `RBS_COOKIE_SECURE`.
  To change another `RBS_*` setting, add it to the backend's `environment`.
- The session cookie is HTTPS-only by default. Over plain HTTP, set `RBS_COOKIE_SECURE=false`
  in `.env` or sign-in will not stick.

## Testing

| What                  | How                                                         |
|-----------------------|-------------------------------------------------------------|
| Backend unit tests    | `pip install -r requirements-dev.txt`, then `pytest`        |
| Coverage              | `pytest --cov=app --cov-report=term-missing`                |
| Integration tests     | `pytest app/tests/integration` (none written yet)           |
| Mutation testing      | `./mutation.sh`                                             |
| Web UI lint and types | In `frontend/`: `pnpm lint` and `pnpm typecheck`            |
| UI end to end         | See [UI E2E suite](../../README.md#ui-e2e-suite-playwright) |
| Browser demo          | See [the demo guide](demo.md#running-it-locally)            |

Linter settings are in `.linter-rules/`. CI also runs MegaLinter across the repository.

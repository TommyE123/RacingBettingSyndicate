#!/usr/bin/env bash
# Runs the Playwright UI end-to-end suite. CI and the "RBS: Run UI E2E" VS Code task both use
# this script, so a CI failure reproduces locally with the same scope and command.
#
# Usage: frontend/e2e-ui/run.sh [scope] [mode]
#   scope: smoke (default), full, auth, betslips, standings or admin
#   mode:  headless (default), or ui for Playwright UI mode on port 9323
#
# Playwright UI listens on 127.0.0.1. Set UI_E2E_UI_HOST=0.0.0.0 to reach it from another
# machine; anyone who can reach it can read the project's files and run its tests.
#
# With UI_E2E_BASE_URL set (CI), the suite runs against a stack something else started. The
# backend behind it must have started with an empty database and RBS_ADMIN_USERNAME and
# RBS_ADMIN_PASSWORD equal to UI_E2E_ADMIN_USERNAME and UI_E2E_ADMIN_PASSWORD. The suite creates
# users and competitions and never deletes them, so the URL must be localhost, 127.0.0.1 or
# [::1] unless UI_E2E_ALLOW_REMOTE=true. Never point it at a real deployment.
#
# Without it (development), the script starts the dev stack (docker-compose.yml plus
# docker-compose.dev.yml, project racingbettingsyndicate-dev) with a throwaway database and a
# generated admin password, runs the suite, prints the stack's logs on failure, and removes the
# stack afterwards. It refuses to start if that project already has containers, so it never
# replaces a stack (and its admin password) that someone else is using. A lock stops a second
# run from doing the same while the first is still using the stack.
#
# Exit codes: 0 all tests passed, 1 a test failed, 2 bad arguments, 3 environment setup failed.
set -uo pipefail

readonly SCOPES="smoke full auth betslips standings admin"
readonly MODES="headless ui"
readonly DEV_PROJECT="racingbettingsyndicate-dev"
readonly DEV_BASE_URL="http://localhost:3420"
readonly UI_PORT=9323
readonly UI_HOST="${UI_E2E_UI_HOST:-127.0.0.1}"
# A fixed path, not TMPDIR, so runs with different TMPDIR values still share one lock.
readonly LOCK_DIR="/tmp/${DEV_PROJECT}-ui-e2e.lock"

usage() {
  echo "Usage: $0 [scope] [mode]" >&2
  echo "  scope: one of: ${SCOPES} (default smoke)" >&2
  echo "  mode:  one of: ${MODES} (default headless)" >&2
}

is_one_of() {
  local value="$1" word
  for word in $2; do
    [ "${value}" = "${word}" ] && return 0
  done
  return 1
}

if [ "$#" -gt 2 ]; then
  usage
  exit 2
fi
scope="${1:-smoke}"
mode="${2:-headless}"
if ! is_one_of "${scope}" "${SCOPES}"; then
  echo "Unknown scope '${scope}'." >&2
  usage
  exit 2
fi
if ! is_one_of "${mode}" "${MODES}"; then
  echo "Unknown mode '${mode}'." >&2
  usage
  exit 2
fi

frontend_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
repo_dir="$(dirname "${frontend_dir}")"
compose=(docker compose --project-name "${DEV_PROJECT}"
  --file "${repo_dir}/docker-compose.yml" --file "${repo_dir}/docker-compose.dev.yml")
started_stack=false
dev_stack=false
held_lock=false

setup_failed() {
  echo "UI E2E setup failed: $*" >&2
  exit 3
}

# shellcheck disable=SC2329 # Called by the EXIT trap below.
cleanup() {
  local status=$? down_output
  if [ "${started_stack}" = true ]; then
    echo "Removing the dev stack this run started"
    if ! down_output="$("${compose[@]}" down --volumes --remove-orphans 2>&1)"; then
      echo "${down_output}" >&2
      echo "UI E2E teardown failed: the dev stack (project ${DEV_PROJECT}) may still exist." \
        "Remove it with 'docker compose -p ${DEV_PROJECT} -f docker-compose.yml" \
        "-f docker-compose.dev.yml down --volumes' before the next run." >&2
      # Keep an earlier failure's status; a clean run must not hide that the stack was left.
      [ "${status}" -eq 0 ] && status=3
    fi
  fi
  if [ "${held_lock}" = true ]; then
    rm -rf "${LOCK_DIR}"
  fi
  exit "${status}"
}
trap cleanup EXIT

# Takes the dev stack lock, or exits 3 if the lock directory already exists. mkdir is atomic, so
# only one run can win. A lock left by a run that was killed is not taken over automatically,
# because two runs could both decide it was stale and one would delete the other's new lock.
acquire_lock() {
  local owner
  if ! mkdir "${LOCK_DIR}" 2>/dev/null; then
    owner="$(cat "${LOCK_DIR}/pid" 2>/dev/null || true)"
    setup_failed "another UI E2E run (PID ${owner:-unknown}) may be using the dev stack." \
      "Wait for it to finish, or remove ${LOCK_DIR} if no run is active."
  fi
  held_lock=true
  echo "$$" >"${LOCK_DIR}/pid"
}

# The suite writes users and competitions it never removes, so only a local stack is a safe
# target. Checks the host of UI_E2E_BASE_URL in plain bash, before any tool or Docker is needed.
check_base_url_is_local() {
  local url="$1" rest authority host
  case "${url}" in
  http://* | https://*) ;;
  *) setup_failed "UI_E2E_BASE_URL must start with http:// or https://, not '${url}'." ;;
  esac
  # Node and Playwright parse the URL as a browser would: a backslash ends the host like a slash
  # does, and tabs and newlines are dropped, so this simpler parser could read another host.
  case "${url}" in
  *[[:space:][:cntrl:]\\]*)
    setup_failed "UI_E2E_BASE_URL must not contain spaces, control characters or backslashes."
    ;;
  esac
  rest="${url#*://}"
  authority="${rest%%[/?#]*}"
  authority="${authority##*@}"
  case "${authority}" in
  \[*) host="${authority%%]*}]" ;;
  *) host="${authority%%:*}" ;;
  esac
  host="$(printf %s "${host}" | tr "[:upper:]" "[:lower:]")"
  case "${host}" in
  localhost | 127.0.0.1 | "[::1]") return 0 ;;
  esac
  if [ "${UI_E2E_ALLOW_REMOTE:-}" = true ]; then
    echo "Warning: UI_E2E_ALLOW_REMOTE=true, so the suite will create test data on ${host}." >&2
    return 0
  fi
  setup_failed "UI_E2E_BASE_URL points at '${host}', which is not local. The suite creates users" \
    "and competitions it never deletes. Use a throwaway local stack, or set" \
    "UI_E2E_ALLOW_REMOTE=true if '${host}' is one."
}

if [ -n "${UI_E2E_BASE_URL:-}" ]; then
  check_base_url_is_local "${UI_E2E_BASE_URL}"
fi

if ! command -v pnpm >/dev/null 2>&1; then
  setup_failed "pnpm is not installed. Install it with 'corepack enable' (see CLAUDE.md)."
fi
if [ ! -x "${frontend_dir}/node_modules/.bin/playwright" ]; then
  setup_failed "Playwright is not installed. Run 'pnpm install --frozen-lockfile' in frontend/."
fi

if ! (cd "${frontend_dir}" && node -e '
  const { existsSync } = require("node:fs");
  const { chromium } = require("@playwright/test");
  process.exit(existsSync(chromium.executablePath()) ? 0 : 1);
'); then
  setup_failed "Chromium for Playwright is not installed. Run" \
    "'pnpm exec playwright install --with-deps chromium' in frontend/."
fi

# Playwright UI moves to a random port when its own is taken, without failing, so check first.
if [ "${mode}" = ui ] && ! node -e '
  const [port, host] = process.argv.slice(1);
  const server = require("node:net").createServer();
  server.once("error", (error) => { console.error(error.message); process.exit(1); });
  server.listen(Number(port), host, () => server.close());
' "${UI_PORT}" "${UI_HOST}"; then
  setup_failed "Playwright UI cannot listen on ${UI_HOST}:${UI_PORT}." \
    "Stop whatever is using the port, such as another UI mode run."
fi

export UI_E2E_ADMIN_USERNAME="${UI_E2E_ADMIN_USERNAME:-e2e-admin}"

if [ -n "${UI_E2E_BASE_URL:-}" ]; then
  echo "Running against the existing instance at ${UI_E2E_BASE_URL}"
  if [ -z "${UI_E2E_ADMIN_PASSWORD:-}" ]; then
    setup_failed "UI_E2E_ADMIN_PASSWORD must be set when UI_E2E_BASE_URL is."
  fi
else
  command -v docker >/dev/null 2>&1 || setup_failed "Docker is needed to start the dev stack."
  acquire_lock
  dev_stack=true
  # A new password each run. Compose recreates the backend when it changes, which also gives
  # it a fresh database, so the bootstrap admin always matches this run.
  UI_E2E_ADMIN_PASSWORD="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
  export UI_E2E_ADMIN_PASSWORD
  export RBS_ADMIN_USERNAME="${UI_E2E_ADMIN_USERNAME}"
  export RBS_ADMIN_PASSWORD="${UI_E2E_ADMIN_PASSWORD}"
  # A failed inspection is not proof that the project is absent, so it stops the run too.
  existing="$("${compose[@]}" ps --all --quiet 2>/dev/null)" ||
    setup_failed "could not inspect the dev stack (project ${DEV_PROJECT}); is Docker running?"
  if [ -n "${existing}" ]; then
    setup_failed "the dev stack (project ${DEV_PROJECT}) already exists, and this run would" \
      "recreate it with a new admin password. Remove it with" \
      "'docker compose -p ${DEV_PROJECT} -f docker-compose.yml -f docker-compose.dev.yml down" \
      "--volumes', or run against it with UI_E2E_BASE_URL and its admin credentials."
  fi
  started_stack=true
  echo "Starting the dev stack (project ${DEV_PROJECT})"
  if ! "${compose[@]}" up --build --detach --wait; then
    "${compose[@]}" logs --no-color || true
    setup_failed "the dev stack did not become healthy."
  fi
  export UI_E2E_BASE_URL="${DEV_BASE_URL}"
fi

# Check the stack and the test admin before Playwright starts, so a stack that is down or was
# started with other credentials exits 3 rather than looking like failing tests.
node "${frontend_dir}/e2e-ui/check-admin.mjs"
admin_check=$?
if [ "${admin_check}" -eq 2 ]; then
  setup_failed "nothing answered at ${UI_E2E_BASE_URL}. Is the stack running?"
elif [ "${admin_check}" -ne 0 ]; then
  setup_failed "the test admin '${UI_E2E_ADMIN_USERNAME}' could not sign in as an administrator at" \
    "${UI_E2E_BASE_URL}." \
    "The backend must start with an empty database and RBS_ADMIN_USERNAME/RBS_ADMIN_PASSWORD" \
    "equal to UI_E2E_ADMIN_USERNAME/UI_E2E_ADMIN_PASSWORD."
fi

export UI_E2E_TAG="@${scope}"
export UI_E2E_MODE="${mode}"
args=(run test:ui-e2e)
if [ "${mode}" = ui ]; then
  args+=(--ui --ui-host="${UI_HOST}" --ui-port="${UI_PORT}")
  echo "Playwright UI: http://localhost:${UI_PORT}"
fi

echo "Running the ${scope} scope (${mode}) against ${UI_E2E_BASE_URL}"
(cd "${frontend_dir}" && pnpm "${args[@]}")
status=$?

if [ "${status}" -ne 0 ]; then
  if [ "${dev_stack}" = true ]; then
    echo "Dev stack logs:"
    "${compose[@]}" logs --no-color --tail 200 || true
  fi
  exit 1
fi
exit 0

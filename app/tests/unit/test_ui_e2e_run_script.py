"""Checks the safety guards in ``frontend/e2e-ui/run.sh`` that run before any tool or Docker.

The UI E2E suite creates users and competitions it never deletes, so the script must refuse a
non-local ``UI_E2E_BASE_URL``. The guard is plain bash, so these tests need neither Docker nor
Node. The later checks run a copy of the script against stub ``docker``, ``pnpm`` and Playwright
files and a stub sign-in server. They read the script relative to the repository root, which does not exist inside
``mutants/``, so mutation testing ignores this module (see ``pyproject.toml``).
"""

import json
import os
import shutil
import socket
import stat
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[3] / "frontend" / "e2e-ui" / "run.sh"
EXIT_SETUP_FAILED = 3


def _run(base_url: str, **extra_env: str) -> subprocess.CompletedProcess[str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("UI_E2E_")}
    env["UI_E2E_BASE_URL"] = base_url
    env.update(extra_env)
    return subprocess.run(  # noqa: S603
        ["bash", str(SCRIPT), "smoke", "headless"],  # noqa: S607
        capture_output=True,
        text=True,
        env=env,
        timeout=60,
        check=False,
    )


@pytest.mark.parametrize(
    "url",
    [
        "https://rbs.example.com",
        "http://172.17.0.3:3420",
        "http://host.docker.internal:3420",
        "http://localhost.evil.com:3420",
        "http://localhost@evil.com/",
        "http://evil.com/localhost",
        "http://evil.com?x=localhost",
        "https://[2001:db8::1]:3420",
    ],
)
def test_non_local_base_url_is_refused(url):
    result = _run(url)

    assert result.returncode == EXIT_SETUP_FAILED
    assert "is not local" in result.stderr
    assert "UI_E2E_ALLOW_REMOTE" in result.stderr


@pytest.mark.parametrize(
    "url",
    [
        "http://evil.com\\@localhost:3420",
        "http://localhost\\@evil.com",
        "http://evil.com\t@localhost:3420",
        "http://localhost :3420",
        "http://localhost\n.evil.com",
    ],
)
def test_url_the_browser_would_read_differently_is_refused(url):
    result = _run(url)

    assert result.returncode == EXIT_SETUP_FAILED
    assert "must not contain spaces, control characters or backslashes" in result.stderr


def test_base_url_without_http_scheme_is_refused():
    result = _run("ftp://localhost:3420")

    assert result.returncode == EXIT_SETUP_FAILED
    assert "must start with http:// or https://" in result.stderr


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost:3420",
        "http://LOCALHOST:3420/path",
        "http://127.0.0.1:3421",
        "http://[::1]:3420",
        "http://user:pw@localhost:3420",
    ],
)
def test_local_base_url_passes_the_guard(url):
    result = _run(url)

    # Whatever stops the run later (missing tooling or no stack), it is not the guard. A crash
    # would exit 1, so this also checks the script got as far as a clean setup failure.
    assert result.returncode == EXIT_SETUP_FAILED
    assert "UI E2E setup failed" in result.stderr
    assert "is not local" not in result.stderr
    assert "must start with" not in result.stderr


def test_allow_remote_override_passes_the_guard_with_a_warning():
    result = _run("https://rbs.example.com", UI_E2E_ALLOW_REMOTE="true")

    assert "is not local" not in result.stderr
    assert "UI_E2E_ALLOW_REMOTE=true" in result.stderr


# --- Later steps: the script runs from a temporary copy with stub tools -------------------------

LOCK_DIR = Path("/tmp/racingbettingsyndicate-dev-ui-e2e.lock")  # noqa: S108 (fixed by run.sh)
DEV_PORT = 3420
needs_tools = pytest.mark.skipif(
    shutil.which("bash") is None or shutil.which("node") is None,
    reason="bash and node are needed to run the script",
)

DOCKER_STUB = """#!/usr/bin/env bash
echo "$*" >>"${DOCKER_LOG}"
for word in "$@"; do
  case "${word}" in
    ps) [ "${FAKE_PS:-empty}" = fail ] && exit 1
        [ "${FAKE_PS:-empty}" = list ] && echo abc123
        exit 0 ;;
    down) [ -n "${FAKE_DOWN_FAILS:-}" ] && { echo "daemon gone" >&2; exit 1; }
          exit 0 ;;
  esac
done
exit 0
"""


class _SignIn(BaseHTTPRequestHandler):
    role = "admin"
    status = 200

    def do_POST(self):
        body = json.dumps({"role": self.role}).encode()
        self.send_response(self.status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        pass


def _sign_in_server(port: int, role: str = "admin") -> HTTPServer:
    handler = type("Handler", (_SignIn,), {"role": role})
    server = HTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def _stub_tree(tmp_path: Path) -> Path:
    """A copy of run.sh and check-admin.mjs with stub Playwright and pnpm, so it reaches the stack."""
    frontend = tmp_path / "frontend"
    (frontend / "e2e-ui").mkdir(parents=True)
    for name in ("run.sh", "check-admin.mjs"):
        shutil.copy(SCRIPT.parent / name, frontend / "e2e-ui" / name)
    (frontend / "node_modules" / ".bin").mkdir(parents=True)
    (frontend / "node_modules" / ".bin" / "playwright").write_text("#!/bin/sh\n")
    (frontend / "node_modules" / ".bin" / "playwright").chmod(0o755)
    module = frontend / "node_modules" / "@playwright" / "test"
    module.mkdir(parents=True)
    # The script only checks that the browser's path exists, so point it at node itself.
    (module / "index.js").write_text(
        "exports.chromium = { executablePath: () => process.execPath };"
    )
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name, text in (
        ("docker", DOCKER_STUB),
        ("pnpm", "#!/bin/sh\nexit ${FAKE_PNPM_STATUS:-0}\n"),
    ):
        (bin_dir / name).write_text(text)
        (bin_dir / name).chmod(0o755 | stat.S_IXUSR)
    return tmp_path


def _run_copy(
    tmp_path: Path, **extra_env: str
) -> tuple[subprocess.CompletedProcess[str], list[str]]:
    tree = _stub_tree(tmp_path)
    log = tree / "docker.log"
    log.touch()
    env = {k: v for k, v in os.environ.items() if not k.startswith(("UI_E2E_", "FAKE_"))}
    env["PATH"] = f"{tree / 'bin'}{os.pathsep}{env['PATH']}"
    env["DOCKER_LOG"] = str(log)
    env.update(extra_env)
    result = subprocess.run(  # noqa: S603
        ["bash", str(tree / "frontend" / "e2e-ui" / "run.sh"), "smoke", "headless"],  # noqa: S607
        capture_output=True,
        text=True,
        env=env,
        timeout=120,
        check=False,
    )
    return result, log.read_text().splitlines()


def _skip_if_busy(port: int) -> None:
    """The dev stack path uses a fixed lock and port, so leave a real run alone."""
    if LOCK_DIR.exists():
        pytest.skip("another UI E2E run holds the dev stack lock")
    with socket.socket() as probe:
        if probe.connect_ex(("127.0.0.1", port)) == 0:
            pytest.skip(f"something is already listening on port {port}")


def _calls(log: list[str], word: str) -> list[str]:
    return [line for line in log if f" {word}" in f" {line}"]


@needs_tools
def test_member_credentials_are_a_setup_failure(tmp_path):
    server = _sign_in_server(0, role="member")
    try:
        result, log = _run_copy(
            tmp_path,
            UI_E2E_BASE_URL=f"http://127.0.0.1:{server.server_port}",
            UI_E2E_ADMIN_PASSWORD="pw",
        )
    finally:
        server.shutdown()

    assert result.returncode == EXIT_SETUP_FAILED
    assert "not an administrator" in result.stderr
    assert log == []


@needs_tools
def test_admin_credentials_reach_playwright(tmp_path):
    server = _sign_in_server(0)
    try:
        result, _ = _run_copy(
            tmp_path,
            UI_E2E_BASE_URL=f"http://127.0.0.1:{server.server_port}",
            UI_E2E_ADMIN_PASSWORD="pw",
        )
    finally:
        server.shutdown()

    assert result.returncode == 0, result.stderr


@needs_tools
@pytest.mark.parametrize("ps", ["fail", "list"])
def test_existing_or_uninspectable_dev_stack_is_never_recreated(tmp_path, ps):
    _skip_if_busy(DEV_PORT)

    result, log = _run_copy(tmp_path, FAKE_PS=ps)

    assert result.returncode == EXIT_SETUP_FAILED
    assert "UI E2E setup failed" in result.stderr
    assert _calls(log, "up") == []
    assert _calls(log, "down") == []
    assert not LOCK_DIR.exists()


@needs_tools
def test_dev_stack_is_started_and_removed(tmp_path):
    _skip_if_busy(DEV_PORT)
    server = _sign_in_server(DEV_PORT)
    try:
        result, log = _run_copy(tmp_path)
    finally:
        server.shutdown()

    assert result.returncode == 0, result.stderr
    assert len(_calls(log, "up")) == 1
    assert len(_calls(log, "down")) == 1
    assert not LOCK_DIR.exists()


@needs_tools
def test_failed_teardown_is_reported_and_fails_a_passing_run(tmp_path):
    _skip_if_busy(DEV_PORT)
    server = _sign_in_server(DEV_PORT)
    try:
        result, _ = _run_copy(tmp_path, FAKE_DOWN_FAILS="1")
    finally:
        server.shutdown()

    assert result.returncode == EXIT_SETUP_FAILED
    assert "teardown failed" in result.stderr
    assert "down --volumes" in result.stderr
    assert not LOCK_DIR.exists()


@needs_tools
def test_failed_teardown_keeps_an_earlier_failure_status(tmp_path):
    _skip_if_busy(DEV_PORT)
    server = _sign_in_server(DEV_PORT)
    try:
        result, _ = _run_copy(tmp_path, FAKE_DOWN_FAILS="1", FAKE_PNPM_STATUS="1")
    finally:
        server.shutdown()

    assert result.returncode == 1
    assert "teardown failed" in result.stderr

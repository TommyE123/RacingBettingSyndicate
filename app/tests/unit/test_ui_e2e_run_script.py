"""Checks the safety guards in ``frontend/e2e-ui/run.sh`` that run before any tool or Docker.

The UI E2E suite creates users and competitions it never deletes, so the script must refuse a
non-local ``UI_E2E_BASE_URL``. The guard is plain bash, so these tests need neither Docker nor
Node. They read the script relative to the repository root, which does not exist inside
``mutants/``, so mutation testing ignores this module (see ``pyproject.toml``).
"""

import os
import subprocess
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

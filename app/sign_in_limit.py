"""Limit on failed sign-ins, counted per username and held in memory.

Counting per client address would not work: every web user reaches the backend through the
frontend's proxy, so they would all share one address and be locked out together.
"""

import time
from enum import Enum, auto
from threading import Lock
from typing import TYPE_CHECKING, NamedTuple

if TYPE_CHECKING:
    from collections.abc import Callable

MAX_FAILURES = 5
# Both how long failures are remembered and how long a lock-out lasts.
WINDOW_SECONDS = 10 * 60
# Caps the memory that made-up usernames can use.
MAX_TRACKED_USERNAMES = 10_000


class Outcome(Enum):
    ACCEPTED = auto()
    FAILED = auto()
    LOCKED_NOW = auto()  # this failure started the lock-out
    REFUSED = auto()  # already locked, so the attempt does not count, right or wrong


class _Record(NamedTuple):
    failures: int
    expires_at: float


class SignInLimiter:
    """Safe to share between the threads that run FastAPI's sync routes."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._lock = Lock()
        # In expiry order: every new expiry is the latest so far, and goes in at the end.
        self._records: dict[str, _Record] = {}

    def is_locked(self, username: str) -> bool:
        with self._lock:
            return self._failures(username) >= MAX_FAILURES

    def record(self, username: str, *, accepted: bool) -> Outcome:
        """Count a finished password check.

        Checks run in parallel, so a lock-out may have started since ``is_locked`` was asked.
        Such an attempt is refused even with the right password, so that a burst of parallel
        guesses learns no more than the same guesses made one at a time.
        """
        with self._lock:
            failures = self._failures(username)
            if failures >= MAX_FAILURES:
                return Outcome.REFUSED
            if accepted:
                self._records.pop(username, None)
                return Outcome.ACCEPTED
            failures += 1
            locked = failures >= MAX_FAILURES
            if failures == 1 or locked:
                self._records.pop(username, None)
                if len(self._records) >= MAX_TRACKED_USERNAMES:
                    del self._records[next(iter(self._records))]
                expires_at = self._clock() + WINDOW_SECONDS
            else:
                expires_at = self._records[username].expires_at
            self._records[username] = _Record(failures, expires_at)
            return Outcome.LOCKED_NOW if locked else Outcome.FAILED

    def _failures(self, username: str) -> int:
        """Forget expired records, then return the username's failures. Needs the lock."""
        now = self._clock()
        while self._records:
            oldest = next(iter(self._records))
            if self._records[oldest].expires_at > now:
                break
            del self._records[oldest]
        record = self._records.get(username)
        return record.failures if record else 0

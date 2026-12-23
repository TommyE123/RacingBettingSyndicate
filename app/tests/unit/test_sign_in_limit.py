import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import pytest

from app import sign_in_limit
from app.sign_in_limit import MAX_FAILURES, WINDOW_SECONDS, Outcome, SignInLimiter


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def limiter(clock):
    return SignInLimiter(clock=clock)


def fail(limiter, username="ann", times=1):
    return [limiter.record(username, accepted=False) for _ in range(times)]


def test_only_the_last_allowed_failure_reports_the_lock_out(limiter):
    assert fail(limiter, times=MAX_FAILURES - 1) == [Outcome.FAILED] * (MAX_FAILURES - 1)
    assert not limiter.is_locked("ann")
    assert fail(limiter) == [Outcome.LOCKED_NOW]
    assert limiter.is_locked("ann")
    assert not limiter.is_locked("bob")
    assert fail(limiter) == [Outcome.REFUSED]
    assert limiter.record("ann", accepted=True) is Outcome.REFUSED


def test_failures_are_forgotten_a_window_after_the_first(limiter, clock):
    fail(limiter)
    clock.now = WINDOW_SECONDS - 1
    fail(limiter, times=MAX_FAILURES - 2)
    clock.now = WINDOW_SECONDS
    assert fail(limiter, times=MAX_FAILURES - 1) == [Outcome.FAILED] * (MAX_FAILURES - 1)


def test_the_lock_out_runs_from_the_last_failure_and_refusals_do_not_extend_it(limiter, clock):
    fail(limiter)
    clock.now = 100
    fail(limiter, times=MAX_FAILURES - 1)
    clock.now = 100 + WINDOW_SECONDS - 1
    assert fail(limiter) == [Outcome.REFUSED]
    clock.now = 100 + WINDOW_SECONDS
    assert not limiter.is_locked("ann")
    assert limiter.record("ann", accepted=True) is Outcome.ACCEPTED


def test_expired_usernames_are_dropped(limiter, clock):
    fail(limiter, "ann")
    clock.now = 1
    fail(limiter, "bob")
    clock.now = WINDOW_SECONDS
    limiter.is_locked("someone")
    assert list(limiter._records) == ["bob"]


def test_a_later_lock_out_does_not_keep_other_failures_past_their_window(limiter, clock):
    fail(limiter, "ann")
    fail(limiter, "bob", MAX_FAILURES)
    clock.now = 1
    fail(limiter, "ann", MAX_FAILURES - 1)
    clock.now = WINDOW_SECONDS
    assert limiter.is_locked("ann")
    assert not limiter.is_locked("bob")


def test_tracked_usernames_are_capped_dropping_the_soonest_to_expire(limiter, monkeypatch):
    monkeypatch.setattr(sign_in_limit, "MAX_TRACKED_USERNAMES", 2)
    fail(limiter, "ann")
    fail(limiter, "bob")
    fail(limiter, "ann", MAX_FAILURES - 1)  # locking moves ann behind bob
    assert list(limiter._records) == ["bob", "ann"]
    fail(limiter, "cat")
    assert list(limiter._records) == ["ann", "cat"]
    assert limiter.is_locked("ann")


def test_parallel_failures_lock_exactly_once():
    def slow_clock():
        time.sleep(0.001)  # lets other threads in between reading and writing the count
        return 0.0

    limiter = SignInLimiter(clock=slow_clock)
    with ThreadPoolExecutor(8) as pool:
        outcomes = Counter(pool.map(lambda _: fail(limiter)[0], range(200)))
    assert outcomes == {
        Outcome.FAILED: MAX_FAILURES - 1,
        Outcome.LOCKED_NOW: 1,
        Outcome.REFUSED: 200 - MAX_FAILURES,
    }

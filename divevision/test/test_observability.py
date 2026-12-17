"""Structured logs and scrubbed error reporting. Offline: Sentry events are
captured by an in-memory transport and never sent."""

import asyncio
import io
import json
import logging
import sys
from unittest.mock import AsyncMock

import pytest
import sentry_sdk
from arq.worker import Retry
from fastapi.testclient import TestClient
from sentry_sdk.transport import Transport

from divevision.src.app import main, observability, supabase_api, worker

USER_ID = "11111111-1111-1111-1111-111111111111"
PHOTO_ID = "22222222-2222-2222-2222-222222222222"
EMAIL = "diver@example.com"
TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl"


@pytest.fixture
def client():
    return TestClient(main.app, raise_server_exceptions=False)


@pytest.fixture
def log_lines():
    """Records as the JSON objects the handler would write."""
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(observability.JsonFormatter("test"))
    root = logging.getLogger()
    root.addHandler(handler)
    yield lambda: [json.loads(line) for line in stream.getvalue().splitlines()]
    root.removeHandler(handler)


class _Capture(Transport):
    def __init__(self, events):
        super().__init__()
        self.events = events

    def capture_envelope(self, envelope):
        if (event := envelope.get_event()) is not None:
            self.events.append(event)


@pytest.fixture
def reported(monkeypatch):
    """Sentry switched on with the real options, events kept in a list."""
    events = []
    real_init = sentry_sdk.init
    monkeypatch.setattr(
        sentry_sdk,
        "init",
        lambda **options: real_init(transport=_Capture(events), **options),
    )
    monkeypatch.setenv("SENTRY_DSN", "https://key@o0.ingest.de.sentry.io/1")
    with sentry_sdk.isolation_scope():
        assert observability.init_error_reporting("test")
        yield events
    real_init(dsn="")  # off again for the other tests


def test_without_a_dsn_sentry_is_not_started(monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", "  ")
    monkeypatch.setattr(sentry_sdk, "init", lambda **_: pytest.fail("started"))

    assert not observability.init_error_reporting("api")


def test_json_lines_carry_ids_extras_and_traceback():
    token = observability.job_id_var.set(PHOTO_ID)
    try:
        raise ValueError("boom")
    except ValueError:
        record = logging.getLogger("x").makeRecord(
            "x",
            logging.ERROR,
            __file__,
            1,
            "failed %s",
            ("hard",),
            sys.exc_info(),
            extra={"event": "job_finished"},
        )
    try:
        line = observability.JsonFormatter("worker").format(record)
    finally:
        observability.job_id_var.reset(token)

    entry = json.loads(line)
    assert "\n" not in line
    assert entry["message"] == "failed hard"
    assert entry["service"] == "worker"
    assert entry["job_id"] == PHOTO_ID
    assert entry["event"] == "job_finished"
    assert "ValueError: boom" in entry["exception"]
    assert "request_id" not in entry


@pytest.mark.parametrize(
    "text, expected",
    [
        (f"User {EMAIL} exists", "User [email] exists"),
        ("?email=diver%40example.com", "?email=[email]"),
        (f"Authorization: Bearer {TOKEN}", "Authorization: Bearer [token]"),
        ("key sb_secret_abc123", "key [token]"),
        (f"images/{USER_ID}/{PHOTO_ID}.jpg", f"images/[user]/{PHOTO_ID}.jpg"),
        (f"Could not look up user {USER_ID}: x", "Could not look up user [user]: x"),
        (f"/auth/v1/admin/users/{USER_ID}", "/auth/v1/admin/users/[user]"),
        (f"user_id=eq.{USER_ID}", "user_id=eq.[user]"),
        (f"Key (user_id)=({USER_ID})", "Key (user_id)=([user])"),
        (f"{{'p_user_id': '{USER_ID}'}}", "{'p_user_id': '[user]'}"),
        (f"folder processedimages/{USER_ID}", "folder processedimages/[user]"),
        (f"{USER_ID}%2F{PHOTO_ID}.png", f"[user]%2F{PHOTO_ID}.png"),
        (f"DELETE /photos/{PHOTO_ID}/", f"DELETE /photos/{PHOTO_ID}/"),
        (f"Enhancement failed for photo {PHOTO_ID}",) * 2,
    ],
)
def test_scrub(text, expected):
    assert observability.scrub(text) == expected


def test_reported_request_errors_carry_no_personal_data(reported, client, monkeypatch):
    def explode(user_id):
        secret_local = TOKEN  # noqa: F841 - locals must not be reported
        logging.getLogger("test").info("deleting for %s", EMAIL)
        raise RuntimeError(f"{EMAIL} failed at images/{user_id}/x.jpg")

    monkeypatch.setattr(supabase_api, "get_user_id", lambda token: USER_ID)
    monkeypatch.setattr(supabase_api, "delete_account", explode)

    response = client.request(
        "DELETE",
        f"/account/?email={EMAIL}",
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Cookie": "session=cookie-value",
            "X-Request-ID": "req-1",
        },
        content=b"body-value",
    )

    assert response.status_code == 500
    (event,) = reported
    assert set(event["request"]) == {"method", "url"}
    assert "user" not in event
    assert event["tags"]["request_id"] == "req-1"
    assert event["exception"]["values"][-1]["value"] == (
        "[email] failed at images/[user]/x.jpg"
    )
    sent = json.dumps(event)
    for secret in (EMAIL, TOKEN, USER_ID, "cookie-value", "body-value"):
        assert secret not in sent


def test_logged_errors_are_reported_scrubbed(reported):
    logging.getLogger("test").error("Could not look up user %s: %s", USER_ID, EMAIL)

    (event,) = reported
    sent = json.dumps(event)
    assert USER_ID not in sent and EMAIL not in sent


def test_failing_readiness_is_not_reported(reported, client, monkeypatch):
    monkeypatch.setattr(main, "_ping_redis", AsyncMock(side_effect=OSError))
    monkeypatch.setattr(supabase_api, "ping", AsyncMock())

    assert client.get("/readyz").status_code == 503
    assert reported == []


def test_each_request_is_logged_once_with_its_id(client, log_lines):
    response = client.delete(
        f"/photos/{PHOTO_ID}/?token=secret", headers={"X-Request-ID": "abc-123"}
    )

    assert response.headers["X-Request-ID"] == "abc-123"
    (line,) = [x for x in log_lines() if x.get("event") == "request_finished"]
    assert line["request_id"] == "abc-123"
    assert line["method"] == "DELETE"
    assert line["route"] == "/photos/{photo_id}/"
    assert line["status"] == 401
    assert line["duration_ms"] >= 0
    assert "secret" not in json.dumps(line)


def test_an_unhandled_error_keeps_the_request_id(log_lines, monkeypatch):
    def explode(user_id):
        raise RuntimeError("boom")

    monkeypatch.setattr(supabase_api, "get_user_id", lambda token: USER_ID)
    monkeypatch.setattr(supabase_api, "delete_account", explode)
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "DELETE",
        "scheme": "http",
        "server": ("testserver", 80),
        "path": "/account/",
        "raw_path": b"/account/",
        "root_path": "",
        "query_string": b"",
        "headers": [(b"authorization", b"Bearer t"), (b"x-request-id", b"req-500")],
    }
    sent = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        sent.append(message)

    async def serve():
        # What uvicorn does with an exception the app re-raises.
        try:
            await main.app(scope, receive, send)
        except RuntimeError:
            logging.getLogger("uvicorn.error").exception("Exception in ASGI app")

    asyncio.run(serve())

    start = sent[0]
    assert start["status"] == 500
    assert (b"x-request-id", b"req-500") in [
        (k.lower(), v) for k, v in start["headers"]
    ]
    (error,) = [x for x in log_lines() if x["message"] == "Exception in ASGI app"]
    assert error["request_id"] == "req-500"
    assert "RuntimeError: boom" in error["exception"]


def test_an_unusable_request_id_is_replaced(client):
    response = client.get("/healthz", headers={"X-Request-ID": "no spaces please"})

    assert len(response.headers["X-Request-ID"]) == 32


def test_healthy_probes_are_not_logged(client, log_lines):
    client.get("/healthz")

    assert [x for x in log_lines() if x.get("event") == "request_finished"] == []


@pytest.mark.parametrize(
    "result, outcome",
    [
        ("completed", "completed"),
        ("failed", "failed"),
        (Retry(defer=1), "retry"),
        (asyncio.CancelledError(), "cancelled"),
        (RuntimeError("bug"), "error"),
    ],
)
def test_every_job_attempt_logs_its_outcome(monkeypatch, log_lines, result, outcome):
    def process(model, photo_id, job_try):
        logging.getLogger("test").info("working")
        if isinstance(result, BaseException):
            raise result
        return result

    monkeypatch.setattr(worker, "process_photo", process)
    ctx = {"model": None, "job_id": PHOTO_ID, "job_try": 2}

    try:
        asyncio.run(worker.enhance_photo(ctx, PHOTO_ID))
    except BaseException as e:
        assert e is result or isinstance(e, type(result))

    lines = log_lines()
    working = next(x for x in lines if x["message"] == "working")
    assert working["job_id"] == PHOTO_ID
    (line,) = [x for x in lines if x.get("event") == "job_finished"]
    assert line["job"] == "enhance_photo"
    assert line["job_id"] == PHOTO_ID
    assert line["job_try"] == 2
    assert line["outcome"] == outcome
    assert line["duration_ms"] >= 0
    assert observability.job_id_var.get() is None


def test_queue_depth_is_logged(log_lines):
    redis = AsyncMock()
    redis.zcard.return_value = 3

    asyncio.run(worker.log_queue_depth(redis))

    redis.zcard.assert_awaited_once_with("arq:queue")
    (line,) = [x for x in log_lines() if x.get("event") == "queue_depth"]
    assert line["queue_depth"] == 3


def test_queue_depth_reporter_runs_until_shutdown(monkeypatch, log_lines):
    monkeypatch.setattr(worker, "load_model", lambda: "model")
    monkeypatch.setattr(worker, "QUEUE_DEPTH_INTERVAL_SECONDS", 0)
    redis = AsyncMock()
    redis.zcard.side_effect = [OSError("down"), 1] + [0] * 1000

    async def run():
        ctx = {"redis": redis}
        await worker.startup(ctx)
        while redis.zcard.await_count < 2:
            await asyncio.sleep(0)
        await worker.shutdown(ctx)
        return ctx["queue_depth_task"]

    assert asyncio.run(run()).cancelled()
    assert any(x.get("queue_depth") == 1 for x in log_lines())

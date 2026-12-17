"""Structured logs and error reporting, shared by the API and the worker.

Logs are one JSON object per line on stderr. Errors go to Sentry (or anything
that speaks its protocol, such as GlitchTip) only when `SENTRY_DSN` is set.

Nothing that identifies a person is reported: no request headers, cookies,
bodies or query strings, no local variables, no emails or tokens, and no
Supabase user id (omitted, not hashed).
"""

import json
import logging
import os
import re
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import TYPE_CHECKING, cast

import sentry_sdk

if TYPE_CHECKING:
    from sentry_sdk.types import Event, Hint

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)
job_id_var: ContextVar[str | None] = ContextVar("job_id", default=None)

# Attributes every `LogRecord` has; anything else came in through `extra=`.
_STANDARD_ATTRS = frozenset(vars(logging.makeLogRecord({}))) | {
    "message",
    "asctime",
    "taskName",
    "color_message",  # uvicorn's ANSI duplicate of the message
}


class JsonFormatter(logging.Formatter):
    """One JSON object per record, with the current request or job id."""

    def __init__(self, service: str) -> None:
        super().__init__()
        self.service = service

    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": datetime.fromtimestamp(record.created, timezone.utc).isoformat(),
            "level": record.levelname,
            "service": self.service,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for name, var in (("request_id", request_id_var), ("job_id", job_id_var)):
            if (value := var.get()) is not None:
                entry[name] = value
        entry.update(
            (key, value)
            for key, value in vars(record).items()
            if key not in _STANDARD_ATTRS
        )
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry, default=str)


class _JsonHandler(logging.StreamHandler):
    """Marks the handler `configure_logging` owns, so it can replace it."""


def configure_logging(service: str) -> None:
    """Send every log record to stderr as JSON, tagged with `service`."""
    handler = _JsonHandler()
    handler.setFormatter(JsonFormatter(service))
    root = logging.getLogger()
    for old in [h for h in root.handlers if isinstance(h, _JsonHandler)]:
        root.removeHandler(old)
    root.addHandler(handler)
    root.setLevel(logging.INFO)
    # uvicorn and arq install their own plain-text handlers.
    for name in ("uvicorn", "uvicorn.error", "arq"):
        logger = logging.getLogger(name)
        logger.handlers.clear()
        logger.propagate = True
    # The API logs requests itself, without client addresses or query strings.
    logging.getLogger("uvicorn.access").disabled = True
    # These log every Supabase call with its URL, which can name a user id.
    for name in ("httpx", "httpcore"):
        logging.getLogger(name).setLevel(logging.WARNING)


# For `arq --custom-log-dict`, which replaces arq's plain-text configuration.
ARQ_LOG_CONFIG = {"version": 1, "disable_existing_loggers": False}


_UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
_REDACTIONS = (
    # Emails, also percent-encoded in a URL.
    (re.compile(r"[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+"), "[email]"),
    # JSON Web Tokens (Supabase access tokens and legacy keys) and API keys.
    (re.compile(r"eyJ[\w-]+\.[\w-]+\.[\w-]*"), "[token]"),
    (re.compile(r"\bsb_(?:secret|publishable)_[\w-]+"), "[token]"),
    (re.compile(r"(?i)\b(bearer)\s+[\w.~+/=-]{8,}"), r"\1 [token]"),
    # Supabase user ids, recognised by context: photo and job ids are UUIDs too
    # and stay. `<user_id>/<photo_id>.<ext>` is a storage path.
    (re.compile(rf"{_UUID}(?=(?:/|%2F){_UUID}\.)"), "[user]"),
    (
        re.compile(
            rf"((?:\busers?[ /]|user_id\W{{0,6}}(?:eq\.)?|images/){{1}}){_UUID}"
        ),
        r"\1[user]",
    ),
)


def scrub(value):
    """Redact emails, tokens and user ids in every string inside `value`."""
    if isinstance(value, str):
        for pattern, replacement in _REDACTIONS:
            value = pattern.sub(replacement, value)
        return value
    if isinstance(value, dict):
        return {scrub(key): scrub(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [scrub(item) for item in value]
    return value


def scrub_event(event: "Event", hint: "Hint") -> "Event | None":
    """Sentry `before_send`: strip everything that could identify a person."""
    request = cast(dict, event.get("request"))
    if request:
        # A failing readiness probe would use up the free tier's event quota,
        # and the uptime check already reports it.
        if request.get("url", "").endswith("/readyz"):
            return None
        event["request"] = {
            key: request[key] for key in ("method", "url") if key in request
        }
    event.pop("user", None)
    # A bare id among a log call's arguments has lost the words that mark it as
    # a user id: keep only the formatted message, which `scrub` can read.
    cast(dict, event.get("logentry", {})).pop("params", None)
    return cast("Event", scrub(event))


def scrub_breadcrumb(breadcrumb: dict, hint: "Hint") -> dict:
    return scrub(breadcrumb)


def init_error_reporting(service: str) -> bool:
    """Start Sentry if `SENTRY_DSN` is set; otherwise do nothing.

    The SDK also reads `SENTRY_ENVIRONMENT` and `SENTRY_RELEASE`.
    """
    dsn = os.environ.get("SENTRY_DSN", "").strip()
    if not dsn:
        return False
    sentry_sdk.init(
        dsn=dsn,
        send_default_pii=False,
        max_request_body_size="never",
        # Locals hold access tokens, emails and photo bytes.
        include_local_variables=False,
        before_send=scrub_event,
        before_breadcrumb=scrub_breadcrumb,
        # Errors only: no performance traces.
        before_send_transaction=lambda event, hint: None,
    )
    sentry_sdk.set_tag("service", service)
    return True

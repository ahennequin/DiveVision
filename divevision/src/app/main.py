import asyncio
import io
import logging
import math
import os
import re
import secrets
import time as clock
import uuid
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import datetime, time, timedelta, timezone
from typing import Annotated, Literal

import sentry_sdk
from arq import ArqRedis, create_pool
from arq.connections import RedisSettings
from arq.constants import result_key_prefix
from fastapi import Depends, FastAPI, File, Header, HTTPException, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict
from redis.asyncio import Redis
from redis.exceptions import RedisError
from starlette.datastructures import Headers, MutableHeaders

from divevision.src.app import observability, supabase_api
from divevision.src.app.enhancement import MODEL_NAME
from divevision.src.app.job_keys import requeue_count_key

logger = logging.getLogger(__name__)

# After the imports: `supabase_api` loads `.env`.
observability.configure_logging("api")
observability.init_error_reporting("api")

REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379")
# Comma-separated origins allowed to call the API from a browser (the Expo
# web client); 8081 is the Expo dev server's default port.
_cors_origins = os.environ.get("CORS_ALLOWED_ORIGINS", "http://localhost:8081")
CORS_ALLOWED_ORIGINS = [o.strip() for o in _cors_origins.split(",") if o.strip()]

# Checked only once the whole body has been received, so the reverse proxy must
# enforce its own body limit too (README, "Deployment notes"). Stays below the
# storage buckets' `file_size_limit` (supabase/migrations/).
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
# Formats the buckets accept (`allowed_mime_types`), keyed by PIL format.
ACCEPTED_FORMATS = {"JPEG": ("image/jpeg", "jpg"), "PNG": ("image/png", "png")}
# Per-User quota: photos stored at once, and uploads per UTC day.
MAX_PHOTOS_PER_USER = int(os.environ.get("MAX_PHOTOS_PER_USER", "50"))
MAX_UPLOADS_PER_DAY = int(os.environ.get("MAX_UPLOADS_PER_DAY", "10"))
# How long `/readyz` waits for each dependency.
READINESS_TIMEOUT_SECONDS = 2.0


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    queue: ArqRedis | None = getattr(app.state, "queue", None)
    if queue is not None:
        await queue.aclose()


_REQUEST_ID = re.compile(r"[A-Za-z0-9._-]{1,64}")
# Probed every few seconds: logged only at DEBUG unless they fail.
_PROBE_PATHS = ("/healthz", "/readyz")


class RequestLogMiddleware:
    """Give each request an id and log one line when it finishes.

    The id is the caller's (or proxy's) `X-Request-ID` if it is a plain token,
    else a new one. It is on every log line and error report of the request,
    and returned in the response's `X-Request-ID`.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        request_id = Headers(scope=scope).get("x-request-id", "")
        if not _REQUEST_ID.fullmatch(request_id):
            request_id = uuid.uuid4().hex
        observability.request_id_var.set(request_id)
        sentry_sdk.set_tag("request_id", request_id)
        status = 500  # unless a response starts
        started = clock.perf_counter()

        async def send_with_id(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message)["X-Request-ID"] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            # The route's template, never the raw path.
            route = getattr(scope.get("route"), "path", None)
            quiet = scope["path"] in _PROBE_PATHS and status < 400
            logger.log(
                logging.DEBUG if quiet else logging.INFO,
                "Request finished",
                extra={
                    "event": "request_finished",
                    "method": scope["method"],
                    "route": route,
                    "status": status,
                    "duration_ms": round((clock.perf_counter() - started) * 1000, 1),
                },
            )


class _App(FastAPI):
    def build_middleware_stack(self):
        # Outside Starlette's ServerErrorMiddleware, so its 500s carry the id.
        return RequestLogMiddleware(super().build_middleware_stack())


app = _App(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ALLOWED_ORIGINS,
    allow_methods=["POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


class PhotoCreated(BaseModel):
    id: uuid.UUID
    status: Literal["pending"]


class ErrorDetail(BaseModel):
    """Body of every error response (FastAPI's `HTTPException` shape)."""

    detail: str


class QuotaError(ErrorDetail):
    """Body of a 429: `code` says which limit was hit."""

    code: Literal["photo_limit_reached", "daily_upload_limit_reached"]


def _next_reset() -> datetime:
    """When the daily upload count starts again: the next midnight UTC."""
    tomorrow = datetime.now(timezone.utc).date() + timedelta(days=1)
    return datetime.combine(tomorrow, time.min, timezone.utc)


def _quota_exceeded(code: str) -> JSONResponse:
    headers = {}
    if code == "photo_limit_reached":
        detail = (
            f"You have reached the limit of {MAX_PHOTOS_PER_USER} photos. "
            "Delete some to upload more."
        )
    else:
        detail = (
            f"You have reached the limit of {MAX_UPLOADS_PER_DAY} uploads per day. "
            "Try again after midnight UTC."
        )
        seconds = (_next_reset() - datetime.now(timezone.utc)).total_seconds()
        headers["Retry-After"] = str(math.ceil(seconds))
    error = QuotaError(detail=detail, code=code)
    return JSONResponse(error.model_dump(), status_code=429, headers=headers)


def _errors(*status_codes: int) -> dict[int | str, dict]:
    """Declare error responses so the generated client types them."""
    return {code: {"model": ErrorDetail} for code in status_codes}


class Quota(BaseModel):
    """The caller's usage of the two per-User limits `POST /photos/` enforces."""

    photos_stored: int
    photos_limit: int
    uploads_today: int
    uploads_limit: int
    # When `uploads_today` starts again from 0: the next midnight UTC.
    resets_at: datetime


class Health(BaseModel):
    status: Literal["ok"] = "ok"


class LeaderboardEntry(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_name: str
    dataset_name: str
    metric_name: str
    score: float


bearer_scheme = HTTPBearer(auto_error=False)


def current_user_id(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> str:
    """Verify the caller's Supabase access token (`Authorization: Bearer`)."""
    user_id = supabase_api.get_user_id(credentials.credentials) if credentials else None
    if user_id is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing access token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user_id


async def get_queue() -> ArqRedis:
    """The arq Redis pool, created on first use and closed on shutdown."""
    queue: ArqRedis | None = getattr(app.state, "queue", None)
    if queue is None:
        try:
            queue = await create_pool(RedisSettings.from_dsn(REDIS_URL))
        except (RedisError, OSError):
            logger.exception("Could not connect to the job queue")
            raise HTTPException(status_code=503, detail="Enhancement queue unavailable")
        app.state.queue = queue
    return queue


async def _ping_redis() -> None:
    # A client of its own: `get_queue`'s pool retries for seconds while Redis
    # is down, and a readiness probe must answer quickly.
    async with Redis.from_url(REDIS_URL) as redis:
        await redis.ping()


async def _is_reachable(name: str, ping: Callable[[], Awaitable[None]]) -> bool:
    try:
        async with asyncio.timeout(READINESS_TIMEOUT_SECONDS):
            await ping()
    except Exception:
        # The reason (which may name hosts) goes to the log, never the response.
        logger.warning("Readiness check failed: %s", name, exc_info=True)
        return False
    return True


@app.get("/healthz", response_model=Health)
async def healthz():
    """Liveness: the process is serving requests. Checks no dependency."""
    return Health()


@app.get("/readyz", response_model=Health, responses=_errors(503))
async def readyz():
    """Readiness: Redis and Supabase are reachable. 503 names what is not."""
    checks = {"redis": _ping_redis, "supabase": supabase_api.ping}
    reachable = await asyncio.gather(
        *(_is_reachable(name, ping) for name, ping in checks.items())
    )
    failed = [name for name, ok in zip(checks, reachable) if not ok]
    if failed:
        raise HTTPException(status_code=503, detail=f"Unavailable: {', '.join(failed)}")
    return Health()


def _sniff_image(contents: bytes) -> tuple[str, str]:
    """Return (content type, extension) of an accepted image, else raise 400."""
    try:
        with Image.open(io.BytesIO(contents)) as image:
            image_format = image.format
            image.verify()
    except (
        UnidentifiedImageError,
        Image.DecompressionBombError,
        OSError,
        SyntaxError,
        ValueError,
    ):
        raise HTTPException(status_code=400, detail="Invalid image file")

    if image_format not in ACCEPTED_FORMATS:
        raise HTTPException(status_code=400, detail="Only JPEG and PNG are supported")
    return ACCEPTED_FORMATS[image_format]


@app.post(
    "/photos/",
    status_code=202,
    response_model=PhotoCreated,
    responses={**_errors(400, 401, 413, 502, 503), 429: {"model": QuotaError}},
)
async def upload_photo(
    user_id: Annotated[str, Depends(current_user_id)],
    queue: Annotated[ArqRedis, Depends(get_queue)],
    file: UploadFile = File(...),
):
    """Record the photo as `pending`, store the original, and queue its enhancement.

    Returns immediately; the worker later sets the row's status to
    `completed` (with `processed_path`) or `failed`. Clients follow progress
    by reading their `photos` row from Supabase (or via Realtime).

    A User over their quota gets a 429 and nothing is stored.
    """
    started = clock.perf_counter()
    contents = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image is too large")
    content_type, extension = _sniff_image(contents)

    photo_id = str(uuid.uuid4())
    original_path = f"{user_id}/{photo_id}.{extension}"

    # `supabase_api` is synchronous, so its calls run in the threadpool to keep
    # a slow one from stalling the event loop.
    reservation = await run_in_threadpool(
        supabase_api.reserve_photo,
        photo_id,
        user_id,
        original_path,
        MODEL_NAME,
        MAX_PHOTOS_PER_USER,
        MAX_UPLOADS_PER_DAY,
    )
    if reservation is None:
        raise HTTPException(status_code=502, detail="Could not record the photo")
    if reservation != "reserved":
        return _quota_exceeded(reservation)

    if not await run_in_threadpool(
        supabase_api.upload_image,
        contents,
        supabase_api.IMAGES_BUCKET,
        original_path,
        content_type,
    ):
        await run_in_threadpool(supabase_api.release_photo, photo_id)
        await run_in_threadpool(
            supabase_api.delete_images, supabase_api.IMAGES_BUCKET, [original_path]
        )
        raise HTTPException(status_code=502, detail="Could not store the photo")

    # The row is visible before the object exists, so the photo or account can
    # be deleted mid-upload: don't leave the Original behind if so.
    if await run_in_threadpool(supabase_api.photo_is_gone, photo_id):
        await run_in_threadpool(
            supabase_api.delete_images, supabase_api.IMAGES_BUCKET, [original_path]
        )
        return PhotoCreated(id=uuid.UUID(photo_id), status="pending")

    try:
        # The photo id doubles as the job id, so a job is never queued twice.
        await queue.enqueue_job("enhance_photo", photo_id, _job_id=photo_id)
    except (RedisError, OSError):
        logger.exception("Could not enqueue enhancement for photo %s", photo_id)
        await run_in_threadpool(supabase_api.release_photo, photo_id)
        await run_in_threadpool(
            supabase_api.delete_images, supabase_api.IMAGES_BUCKET, [original_path]
        )
        raise HTTPException(status_code=503, detail="Enhancement queue unavailable")

    logger.info(
        "Enhancement queued",
        extra={"event": "job_queued", "job_id": photo_id},
    )
    # What an upload costs, measurable from the logs.
    logger.info(
        "Photo uploaded",
        extra={
            "event": "photo_uploaded",
            "size_bytes": len(contents),
            "duration_ms": round((clock.perf_counter() - started) * 1000, 1),
        },
    )
    return PhotoCreated(id=uuid.UUID(photo_id), status="pending")


@app.post(
    "/photos/{photo_id}/retry/",
    status_code=202,
    response_model=PhotoCreated,
    responses=_errors(401, 404, 409, 502, 503),
)
async def retry_photo(
    photo_id: uuid.UUID,
    user_id: Annotated[str, Depends(current_user_id)],
    queue: Annotated[ArqRedis, Depends(get_queue)],
):
    """Queue the enhancement of one of the caller's `failed` photos again.

    The photo goes back to `pending`, as after an upload. A retry is not an
    upload, so it does not count against the daily upload limit. A photo in
    any other status gets a 409.
    """
    job_id = str(photo_id)
    photo = await run_in_threadpool(supabase_api.get_photo, job_id, user_id)
    if photo is None:
        raise HTTPException(status_code=404, detail="Photo not found")
    not_failed = HTTPException(
        status_code=409, detail="Only a failed photo can be retried"
    )
    if photo["status"] != "failed":
        raise not_failed

    try:
        # arq refuses a job id whose result it still keeps (an hour by default),
        # and the sweeper's re-queue budget starts over for a new attempt.
        await queue.delete(result_key_prefix + job_id, requeue_count_key(job_id))
    except (RedisError, OSError):
        logger.exception("Could not clear the last job of photo %s", job_id)
        raise HTTPException(status_code=503, detail="Enhancement queue unavailable")

    # `pending` before the job is queued: the worker skips a `failed` photo.
    reset = await run_in_threadpool(supabase_api.requeue_failed_photo, job_id, user_id)
    if reset is None:
        raise HTTPException(status_code=502, detail="Could not retry the photo")
    if not reset:
        raise not_failed

    try:
        job = await queue.enqueue_job("enhance_photo", job_id, _job_id=job_id)
    except (RedisError, OSError):
        logger.exception("Could not enqueue enhancement for photo %s", job_id)
        await run_in_threadpool(supabase_api.mark_photo_failed, job_id)
        raise HTTPException(status_code=503, detail="Enhancement queue unavailable")
    if job is None:
        # The job that failed the photo has not returned yet.
        await run_in_threadpool(supabase_api.mark_photo_failed, job_id)
        raise HTTPException(
            status_code=409, detail="The last attempt is still finishing; try again"
        )

    return PhotoCreated(id=photo_id, status="pending")


@app.get("/quota/", response_model=Quota, responses=_errors(401, 502))
async def get_quota(user_id: Annotated[str, Depends(current_user_id)]):
    """The caller's photos stored and uploads today, with their limits.

    Counts come from the database function that enforces the limits, so they
    are what the next `POST /photos/` is checked against. Deleting a photo
    lowers `photos_stored` but not `uploads_today`.
    """
    usage = await run_in_threadpool(supabase_api.get_quota_usage, user_id)
    if usage is None:
        raise HTTPException(status_code=502, detail="Could not read the quota")
    return Quota(
        photos_stored=usage["photos"],
        photos_limit=MAX_PHOTOS_PER_USER,
        uploads_today=usage["uploads_today"],
        uploads_limit=MAX_UPLOADS_PER_DAY,
        resets_at=_next_reset(),
    )


@app.delete("/photos/{photo_id}/", status_code=204, responses=_errors(401, 404))
def delete_photo(
    photo_id: uuid.UUID,
    user_id: Annotated[str, Depends(current_user_id)],
):
    """Delete one of the caller's photos (both images and its row)."""
    if not supabase_api.delete_photo(str(photo_id), user_id):
        raise HTTPException(status_code=404, detail="Photo not found")
    return Response(status_code=204)


@app.delete("/account/", status_code=204, responses=_errors(400, 401))
def delete_account(
    user_id: Annotated[str, Depends(current_user_id)],
):
    """Erase the caller's account: the auth user (cascading rows), then storage."""
    if not supabase_api.delete_account(user_id):
        raise HTTPException(status_code=400, detail="Could not delete account")
    return Response(status_code=204)


def leaderboard_auth(x_leaderboard_secret: Annotated[str, Header()]) -> None:
    """Shared-secret check for the internal leaderboard endpoint.

    Not a user-auth flow: this is called by a local MLflow benchmark script
    that never receives any Supabase key. Fails closed if the secret isn't
    configured server-side.
    """
    expected = os.environ.get("LEADERBOARD_SHARED_SECRET", "")
    if not expected or not secrets.compare_digest(x_leaderboard_secret, expected):
        raise HTTPException(status_code=401, detail="Invalid leaderboard secret")


@app.post("/leaderboard/", status_code=201)
def record_leaderboard_entry(
    entry: LeaderboardEntry,
    _: None = Depends(leaderboard_auth),
):
    if not supabase_api.insert_leaderboard_entry(
        entry.model_name, entry.dataset_name, entry.metric_name, entry.score
    ):
        raise HTTPException(
            status_code=502, detail="Could not record leaderboard entry"
        )
    return {"detail": "recorded"}

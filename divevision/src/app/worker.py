"""arq worker that runs Enhancement Jobs queued by `POST /photos/`.

Run with `arq divevision.src.app.worker.WorkerSettings` (the `worker`
service in docker-compose.yml). The model is loaded once per worker process
on startup. Jobs use the Supabase service-role key, because a job can
outlive the access token of the user who uploaded the photo.

It also runs the periodic `sweep` job (see ADR-0002), which recovers photos
whose Enhancement Job was lost and erases deleted users' storage folders.
"""

import asyncio
import logging
import os
import socket
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta, timezone

import sentry_sdk
from arq import cron
from arq.connections import RedisSettings
from arq.constants import default_queue_name
from arq.jobs import Job, JobStatus
from arq.worker import Retry

from divevision.src.app import observability, supabase_api
from divevision.src.app.enhancement import (
    ENHANCED_CONTENT_TYPE,
    UnreadableImageError,
    enhance_image,
    load_model,
)
from divevision.src.app.job_keys import requeue_count_key

logger = logging.getLogger(__name__)

# After the imports (`supabase_api` loads `.env`), and before arq creates the
# worker, which Sentry's arq integration hooks.
observability.configure_logging("worker")
observability.init_error_reporting("worker")

# How often the queue depth is logged.
QUEUE_DEPTH_INTERVAL_SECONDS = 60

REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379")
# Ride out a Supabase outage of ~25 minutes: 10s, 20s, 40s, ... capped at 5 min.
MAX_TRIES = 10
RETRY_BASE_DELAY = 10
RETRY_MAX_DELAY = 300

# A `pending`/`processing` photo older than this with no job left is stuck.
STUCK_PHOTO_AFTER = timedelta(
    minutes=int(os.environ.get("STUCK_PHOTO_AFTER_MINUTES", "30"))
)
SWEEP_INTERVAL_MINUTES = int(os.environ.get("SWEEP_INTERVAL_MINUTES", "15"))
# A stuck photo is queued again this many times before it is marked `failed`.
MAX_REQUEUES = 3
# How long a photo's re-queue count is remembered in Redis.
REQUEUE_COUNT_TTL = timedelta(days=7)


def retry_delay(job_try: int) -> int:
    return min(RETRY_BASE_DELAY * 2 ** (job_try - 1), RETRY_MAX_DELAY)


def _retry_or_fail(photo_id: str, job_try: int) -> str:
    """Supabase is unavailable: retry the job later, or give up on the last try.

    Giving up makes a best-effort attempt to record `failed`.
    """
    if job_try < MAX_TRIES:
        logger.warning("Supabase unavailable for photo %s; retrying", photo_id)
        # Best effort: the outage that forces the retry may block this too.
        supabase_api.record_photo_retry(photo_id, job_try)
        raise Retry(defer=retry_delay(job_try))
    logger.error("Giving up on photo %s after %d tries", photo_id, job_try)
    if not supabase_api.mark_photo_failed(photo_id):
        logger.error(
            "Could not mark photo %s failed; it stays stuck until swept", photo_id
        )
    return "failed"


def process_photo(model, photo_id: str, job_try: int = 1) -> str:
    """Enhance one photo and record the outcome on its `photos` row.

    Returns the final status ("completed", "failed", or "skipped" when the
    row no longer exists or was already finished). Never raises for a bad
    photo: any failure is recorded as `failed` instead of retried. Raises
    `arq.worker.Retry` (with backoff) if Supabase can't be read or the final
    status can't be written, so the whole job runs again; on the last of
    `MAX_TRIES` it marks the row `failed` if it still can.
    """
    try:
        photo = supabase_api.find_photo(photo_id)
    except supabase_api.PhotoLookupError:
        return _retry_or_fail(photo_id, job_try)
    if photo is None:
        logger.info("Photo %s was deleted before it was processed", photo_id)
        return "skipped"
    if photo["status"] in ("completed", "failed"):
        return "skipped"

    if not supabase_api.mark_photo_processing(photo_id):
        logger.warning("Could not mark photo %s processing", photo_id)

    try:
        original = supabase_api.download_image(
            supabase_api.IMAGES_BUCKET, photo["original_path"]
        )
        if original is None:
            raise RuntimeError("could not download the original photo")

        processing_started = time.perf_counter()
        enhanced = enhance_image(model, original)
        # What a run costs, measurable from the logs.
        logger.info(
            "Photo enhanced",
            extra={
                "event": "photo_enhanced",
                "job_try": job_try,
                "size_bytes": len(original),
                "processing_ms": round(
                    (time.perf_counter() - processing_started) * 1000, 1
                ),
            },
        )

        processed_path = supabase_api.processed_path_for(photo["original_path"])
        if not supabase_api.upload_image(
            enhanced,
            supabase_api.PROCESSED_IMAGES_BUCKET,
            processed_path,
            ENHANCED_CONTENT_TYPE,
            upsert=True,  # a retried job overwrites its own earlier output
        ):
            raise RuntimeError("could not store the enhanced photo")
        thumbnail_path = supabase_api.store_thumbnail(
            photo_id, enhanced, photo["original_path"]
        )
        preview_path = supabase_api.store_preview(
            photo_id, enhanced, photo["original_path"]
        )
    except Exception as e:
        logger.exception("Enhancement failed for photo %s", photo_id)
        reason = (
            supabase_api.FAILURE_UNREADABLE_IMAGE
            if isinstance(e, UnreadableImageError)
            else supabase_api.FAILURE_INTERNAL_ERROR
        )
        if supabase_api.mark_photo_failed(photo_id, reason):
            return "failed"
        return _retry_or_fail(photo_id, job_try)

    if supabase_api.mark_photo_completed(
        photo_id, processed_path, thumbnail_path, preview_path
    ):
        return "completed"

    # The row vanished mid-job (photo or account deleted): don't leave an
    # orphaned enhanced image behind. If it still exists (or we can't tell),
    # the update itself failed, so retry rather than leave it `processing`.
    try:
        row_gone = supabase_api.find_photo(photo_id) is None
    except supabase_api.PhotoLookupError:
        row_gone = False
    if row_gone:
        supabase_api.delete_images(
            supabase_api.PROCESSED_IMAGES_BUCKET,
            [
                processed_path,
                supabase_api.thumbnail_path_for(photo["original_path"]),
                supabase_api.preview_path_for(photo["original_path"]),
            ],
        )
        return "skipped"
    return _retry_or_fail(photo_id, job_try)


@asynccontextmanager
async def _logged_job(ctx: dict, job: str) -> AsyncIterator[dict]:
    """Bind the job id to logs and errors, and log one `job_finished` line.

    The body sets `outcome` on the yielded dict, which goes into that line.
    """
    job_id = ctx.get("job_id")
    token = observability.job_id_var.set(job_id)
    sentry_sdk.set_tag("job_id", job_id)
    result: dict = {"outcome": "error"}
    started = time.perf_counter()
    try:
        yield result
    except Retry:
        result["outcome"] = "retry"
        raise
    except asyncio.CancelledError:
        # `job_timeout`, or the worker shutting down.
        result["outcome"] = "cancelled"
        raise
    finally:
        logger.info(
            "Job finished",
            extra={
                "event": "job_finished",
                "job": job,
                "job_try": ctx.get("job_try"),
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                **result,
            },
        )
        observability.job_id_var.reset(token)


async def enhance_photo(ctx: dict, photo_id: str) -> str:
    """arq job: enhance the photo `photo_id` (job id is the photo id too)."""
    # Inference and supabase-py calls are blocking; keep them off the event loop
    # so arq can still heartbeat and enforce `job_timeout`.
    async with _logged_job(ctx, "enhance_photo") as result:
        result["outcome"] = await asyncio.to_thread(
            process_photo, ctx["model"], photo_id, ctx["job_try"]
        )
    return result["outcome"]


def sweep_minutes(interval: int) -> set[int]:
    """The minutes of the hour at which to sweep every `interval` minutes."""
    if interval < 1 or interval > 60 or 60 % interval:
        raise ValueError(f"SWEEP_INTERVAL_MINUTES must divide 60, got {interval}")
    return set(range(0, 60, interval))


async def _recover_photo(redis, photo_id: str) -> str | None:
    """Re-queue or fail one old unfinished photo, if its job is gone.

    Returns "requeued", "failed", or None if nothing was done.
    """
    # The job id is the photo id. A queued, deferred or running job still owns
    # the photo (a long backlog is not stuck), and a finished job's result
    # blocks re-queueing until arq expires it.
    if await Job(photo_id, redis).status() != JobStatus.not_found:
        return None

    count_key = requeue_count_key(photo_id)
    if int(await redis.get(count_key) or 0) >= MAX_REQUEUES:
        if not await asyncio.to_thread(supabase_api.fail_unfinished_photo, photo_id):
            return None
        logger.error(
            "Photo %s still stuck after %d re-queues; marked failed",
            photo_id,
            MAX_REQUEUES,
            extra={"event": "photo_failed", "job_id": photo_id},
        )
        return "failed"

    if await redis.enqueue_job("enhance_photo", photo_id, _job_id=photo_id) is None:
        return None
    requeues = await redis.incr(count_key)
    await redis.expire(count_key, REQUEUE_COUNT_TTL)
    await asyncio.to_thread(supabase_api.record_photo_retry, photo_id, requeues)
    logger.warning("Re-queued stuck photo %s", photo_id)
    return "requeued"


async def sweep(ctx: dict) -> dict[str, int]:
    """Periodic arq job: recover stuck photos, then remove orphaned folders.

    Returns how many photos were re-queued and failed, and how many orphaned
    storage objects were deleted.
    """
    async with _logged_job(ctx, "sweep") as result:
        counts = {"requeued": 0, "failed": 0}
        cutoff = datetime.now(timezone.utc) - STUCK_PHOTO_AFTER
        for photo_id in await asyncio.to_thread(
            supabase_api.find_unfinished_photo_ids, cutoff
        ):
            outcome = await _recover_photo(ctx["redis"], photo_id)
            if outcome:
                counts[outcome] += 1
        counts["orphans_deleted"] = await asyncio.to_thread(
            supabase_api.delete_orphaned_folders
        )
        result.update(counts, outcome="completed")
    return counts


async def log_queue_depth(redis) -> None:
    """Log how many jobs are waiting, deferred for a retry, or running."""
    depth = await redis.zcard(default_queue_name)
    logger.info("Queue depth", extra={"event": "queue_depth", "queue_depth": depth})


async def _report_queue_depth(redis) -> None:
    # Not a cron job: that would wait behind the very backlog it should report.
    while True:
        try:
            await log_queue_depth(redis)
        except Exception:
            logger.warning("Could not read the queue depth", exc_info=True)
        await asyncio.sleep(QUEUE_DEPTH_INTERVAL_SECONDS)


async def startup(ctx: dict) -> None:
    # Again: without `--custom-log-dict`, the arq CLI has added its own handler.
    observability.configure_logging("worker")
    ctx["model"] = load_model()
    ctx["queue_depth_task"] = asyncio.create_task(_report_queue_depth(ctx["redis"]))


async def shutdown(ctx: dict) -> None:
    task = ctx.get("queue_depth_task")
    if task is not None:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


class WorkerSettings:
    functions = [enhance_photo]
    # Also at startup: a restart is when queued jobs are most likely lost.
    cron_jobs = [
        cron(
            sweep,
            minute=sweep_minutes(SWEEP_INTERVAL_MINUTES),
            run_at_startup=True,
            timeout=timedelta(minutes=SWEEP_INTERVAL_MINUTES),
        )
    ]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings.from_dsn(REDIS_URL)
    # One CPU-bound inference at a time per process; scale by adding workers.
    max_jobs = 1
    job_timeout = 300
    max_tries = MAX_TRIES
    # `arq --check` (the compose health check) looks for this key, which expires
    # soon after the worker stops refreshing it. Named per host, so that one live
    # worker does not vouch for another.
    health_check_interval = 30
    health_check_key = f"divevision:health:{socket.gethostname()}"

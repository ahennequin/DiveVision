import asyncio
import io
import socket
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import arq.worker
import httpx
import numpy as np
import pytest
import torch
from arq.jobs import JobStatus
from arq.worker import Retry, Worker, check_health, get_kwargs
from PIL import Image, ImageCms

import supabase
from divevision.src.app import enhancement, supabase_api, worker
from divevision.src.models import AbstractModel
from divevision.src.models.u_shape_model import UShapeModelWrapper

PHOTO_ID = "22222222-2222-2222-2222-222222222222"
ORIGINAL_PATH = f"user-123/{PHOTO_ID}.jpg"
PROCESSED_PATH = f"user-123/{PHOTO_ID}.jpg"
THUMBNAIL_PATH = f"user-123/{PHOTO_ID}_thumb.jpg"
PREVIEW_PATH = f"user-123/{PHOTO_ID}_preview.jpg"


class FakeModel:
    """Stands in for the U-Shape model: adds `change` to an 8x8 copy of its input."""

    name = "U-Shape"

    def __init__(self, change=0.0):
        self.change = change
        self.inputs = []

    def preprocessing(self, image):
        self.inputs.append(image)
        small = np.array(image.resize((8, 8)), dtype=np.float32) / 255
        return torch.from_numpy(small).permute(2, 0, 1)

    def forward(self, preprocessed_image):
        return preprocessed_image[None] + self.change

    def normalize_output(self, model_output):
        return model_output


def _image_bytes(mode="RGB", image_format="JPEG", size=(8, 4)):
    buffer = io.BytesIO()
    Image.new(mode, size).save(buffer, image_format)
    return buffer.getvalue()


@pytest.fixture
def photos(monkeypatch):
    """An in-memory `photos` table + storage, patched over supabase_api."""
    state = {
        "rows": {
            PHOTO_ID: {
                "id": PHOTO_ID,
                "status": "pending",
                "original_path": ORIGINAL_PATH,
                "processed_path": None,
                "thumbnail_path": None,
                "preview_path": None,
                "retry_count": 0,
                "failure_reason": None,
            }
        },
        "objects": {(supabase_api.IMAGES_BUCKET, ORIGINAL_PATH): _image_bytes()},
        "statuses": [],
        "content_types": {},
    }

    def update(photo_id, **values):
        row = state["rows"].get(photo_id)
        if row is None:
            return False
        row.update(values)
        if "status" in values:
            state["statuses"].append(values["status"])
        return True

    def upload(file, bucket, path, content_type, upsert=False):
        state["objects"][(bucket, path)] = file
        state["content_types"][(bucket, path)] = content_type
        return True

    def delete(bucket, paths):
        for path in paths:
            state["objects"].pop((bucket, path), None)
        return True

    monkeypatch.setattr(
        supabase_api, "find_photo", lambda photo_id: state["rows"].get(photo_id)
    )
    monkeypatch.setattr(
        supabase_api,
        "mark_photo_processing",
        lambda photo_id: update(photo_id, status="processing"),
    )
    monkeypatch.setattr(
        supabase_api,
        "mark_photo_completed",
        lambda photo_id, processed_path, thumbnail_path=None, preview_path=None: update(
            photo_id,
            status="completed",
            retry_count=0,
            processed_path=processed_path,
            thumbnail_path=thumbnail_path,
            preview_path=preview_path,
        ),
    )
    monkeypatch.setattr(
        supabase_api,
        "mark_photo_failed",
        lambda photo_id, reason=supabase_api.FAILURE_INTERNAL_ERROR: update(
            photo_id, status="failed", failure_reason=reason
        ),
    )
    monkeypatch.setattr(
        supabase_api,
        "record_photo_retry",
        lambda photo_id, retry_count: update(photo_id, retry_count=retry_count),
    )
    monkeypatch.setattr(
        supabase_api,
        "download_image",
        lambda bucket, path: state["objects"].get((bucket, path)),
    )
    monkeypatch.setattr(supabase_api, "upload_image", upload)
    monkeypatch.setattr(supabase_api, "delete_images", delete)
    return state


def test_process_photo_stores_enhanced_jpeg_and_completes(photos):
    model = FakeModel()

    assert worker.process_photo(model, PHOTO_ID) == "completed"

    assert photos["statuses"] == ["processing", "completed"]
    assert photos["rows"][PHOTO_ID]["processed_path"] == PROCESSED_PATH
    stored = (supabase_api.PROCESSED_IMAGES_BUCKET, PROCESSED_PATH)
    assert photos["content_types"][stored] == "image/jpeg"
    assert Image.open(io.BytesIO(photos["objects"][stored])).format == "JPEG"
    assert len(model.inputs) == 1


def test_process_photo_stores_a_thumbnail_next_to_the_enhanced_image(photos):
    assert worker.process_photo(FakeModel(), PHOTO_ID) == "completed"

    assert photos["rows"][PHOTO_ID]["thumbnail_path"] == THUMBNAIL_PATH
    stored = (supabase_api.PROCESSED_IMAGES_BUCKET, THUMBNAIL_PATH)
    assert photos["content_types"][stored] == "image/jpeg"
    assert Image.open(io.BytesIO(photos["objects"][stored])).format == "JPEG"


def test_process_photo_stores_a_1600_px_preview_without_gps(photos):
    big = io.BytesIO()
    exif = Image.Exif()
    exif.get_ifd(0x8825)[1] = "N"
    Image.new("RGB", (2400, 1200)).save(big, "JPEG", exif=exif)
    photos["objects"][(supabase_api.IMAGES_BUCKET, ORIGINAL_PATH)] = big.getvalue()

    assert worker.process_photo(FakeModel(), PHOTO_ID) == "completed"

    assert photos["rows"][PHOTO_ID]["preview_path"] == PREVIEW_PATH
    stored = (supabase_api.PROCESSED_IMAGES_BUCKET, PREVIEW_PATH)
    assert photos["content_types"][stored] == "image/jpeg"
    preview = Image.open(io.BytesIO(photos["objects"][stored]))
    assert preview.format == "JPEG"
    assert preview.size == (1600, 800)
    assert dict(preview.getexif()) == {}


@pytest.mark.parametrize("fails", ["upload", "make"])
def test_process_photo_completes_without_a_preview_when_it_cannot_be_stored(
    photos, monkeypatch, fails
):
    if fails == "upload":
        real_upload = supabase_api.upload_image
        monkeypatch.setattr(
            supabase_api,
            "upload_image",
            lambda file, bucket, path, *a, **kw: path != PREVIEW_PATH
            and real_upload(file, bucket, path, *a, **kw),
        )
    else:

        def broken(enhanced):
            raise OSError("cannot write")

        monkeypatch.setattr(supabase_api, "make_preview", broken)

    assert worker.process_photo(FakeModel(), PHOTO_ID) == "completed"

    row = photos["rows"][PHOTO_ID]
    assert row["processed_path"] == PROCESSED_PATH
    assert row["thumbnail_path"] == THUMBNAIL_PATH
    assert row["preview_path"] is None
    assert (supabase_api.PROCESSED_IMAGES_BUCKET, PREVIEW_PATH) not in photos["objects"]


@pytest.mark.parametrize("fails", ["upload", "make"])
def test_process_photo_completes_without_a_thumbnail_when_it_cannot_be_stored(
    photos, monkeypatch, fails
):
    if fails == "upload":
        real_upload = supabase_api.upload_image
        monkeypatch.setattr(
            supabase_api,
            "upload_image",
            lambda file, bucket, path, *a, **kw: path != THUMBNAIL_PATH
            and real_upload(file, bucket, path, *a, **kw),
        )
    else:

        def broken(enhanced):
            raise OSError("cannot write")

        monkeypatch.setattr(supabase_api, "make_thumbnail", broken)

    assert worker.process_photo(FakeModel(), PHOTO_ID) == "completed"

    row = photos["rows"][PHOTO_ID]
    assert row["processed_path"] == PROCESSED_PATH
    assert row["thumbnail_path"] is None
    assert (supabase_api.PROCESSED_IMAGES_BUCKET, THUMBNAIL_PATH) not in photos[
        "objects"
    ]


def test_process_photo_skips_deleted_photo(photos):
    del photos["rows"][PHOTO_ID]
    model = FakeModel()

    assert worker.process_photo(model, PHOTO_ID) == "skipped"
    assert model.inputs == []


@pytest.mark.parametrize("status", ["completed", "failed"])
def test_process_photo_skips_finished_photo(photos, status):
    photos["rows"][PHOTO_ID]["status"] = status
    model = FakeModel()

    assert worker.process_photo(model, PHOTO_ID) == "skipped"
    assert model.inputs == []


def test_process_photo_marks_failed_when_original_missing(photos):
    photos["objects"].clear()

    assert worker.process_photo(FakeModel(), PHOTO_ID) == "failed"
    assert photos["statuses"] == ["processing", "failed"]


def test_process_photo_fails_an_undecodable_original_as_unreadable(photos):
    photos["objects"][(supabase_api.IMAGES_BUCKET, ORIGINAL_PATH)] = b"not an image"
    model = FakeModel()

    assert worker.process_photo(model, PHOTO_ID) == "failed"
    assert photos["rows"][PHOTO_ID]["failure_reason"] == "unreadable_image"
    assert model.inputs == []


def test_process_photo_fails_a_model_error_as_an_internal_error(photos):
    class BrokenModel:
        def preprocessing(self, image):
            raise RuntimeError("CUDA out of memory")

    assert worker.process_photo(BrokenModel(), PHOTO_ID) == "failed"
    assert photos["rows"][PHOTO_ID]["failure_reason"] == "internal_error"


def test_process_photo_fails_a_missing_original_as_an_internal_error(photos):
    photos["objects"].clear()

    assert worker.process_photo(FakeModel(), PHOTO_ID) == "failed"
    assert photos["rows"][PHOTO_ID]["failure_reason"] == "internal_error"


def test_process_photo_marks_failed_when_model_raises(photos):
    class BrokenModel:
        def predict(self, image):
            raise RuntimeError("CUDA out of memory")

    assert worker.process_photo(BrokenModel(), PHOTO_ID) == "failed"
    assert photos["statuses"] == ["processing", "failed"]


def test_process_photo_marks_failed_when_upload_fails(photos, monkeypatch):
    monkeypatch.setattr(supabase_api, "upload_image", lambda *a, **kw: False)

    assert worker.process_photo(FakeModel(), PHOTO_ID) == "failed"
    assert photos["statuses"] == ["processing", "failed"]


def test_process_photo_removes_output_when_photo_deleted_mid_job(photos, monkeypatch):
    real_upload = supabase_api.upload_image

    def upload_then_user_deletes_photo(*args, **kwargs):
        result = real_upload(*args, **kwargs)
        del photos["rows"][PHOTO_ID]
        return result

    monkeypatch.setattr(supabase_api, "upload_image", upload_then_user_deletes_photo)

    assert worker.process_photo(FakeModel(), PHOTO_ID) == "skipped"
    assert (supabase_api.PROCESSED_IMAGES_BUCKET, PROCESSED_PATH) not in photos[
        "objects"
    ]
    assert (supabase_api.PROCESSED_IMAGES_BUCKET, THUMBNAIL_PATH) not in photos[
        "objects"
    ]
    assert (supabase_api.PROCESSED_IMAGES_BUCKET, PREVIEW_PATH) not in photos["objects"]


def _failing_lookup(photo_id):
    raise supabase_api.PhotoLookupError(photo_id)


def test_process_photo_retries_when_lookup_fails(photos, monkeypatch):
    monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)
    model = FakeModel()

    with pytest.raises(Retry):
        worker.process_photo(model, PHOTO_ID)
    assert model.inputs == []
    assert photos["statuses"] == []


def test_process_photo_signals_a_retry_after_a_supabase_outage(photos, monkeypatch):
    real_find = supabase_api.find_photo
    monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)
    with pytest.raises(Retry):
        worker.process_photo(FakeModel(), PHOTO_ID, 1)
    assert photos["rows"][PHOTO_ID]["retry_count"] == 1
    with pytest.raises(Retry):
        worker.process_photo(FakeModel(), PHOTO_ID, 2)
    assert photos["rows"][PHOTO_ID]["retry_count"] == 2

    monkeypatch.setattr(supabase_api, "find_photo", real_find)
    assert worker.process_photo(FakeModel(), PHOTO_ID, 3) == "completed"
    assert photos["rows"][PHOTO_ID]["retry_count"] == 0


def test_process_photo_signals_a_retry_when_completion_cannot_be_written(
    photos, monkeypatch
):
    monkeypatch.setattr(supabase_api, "mark_photo_completed", lambda *args: False)

    with pytest.raises(Retry):
        worker.process_photo(FakeModel(), PHOTO_ID, 1)
    assert photos["rows"][PHOTO_ID]["retry_count"] == 1


def test_process_photo_still_retries_when_the_retry_signal_cannot_be_written(
    photos, monkeypatch
):
    monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)
    monkeypatch.setattr(supabase_api, "record_photo_retry", lambda *a: False)

    with pytest.raises(Retry):
        worker.process_photo(FakeModel(), PHOTO_ID, 1)


def test_process_photo_fails_with_an_internal_error_on_the_last_lookup_try(
    photos, monkeypatch
):
    monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)

    worker.process_photo(FakeModel(), PHOTO_ID, worker.MAX_TRIES)
    assert photos["rows"][PHOTO_ID]["failure_reason"] == "internal_error"


def test_process_photo_backs_off_between_lookup_retries(photos, monkeypatch):
    monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)

    delays = []
    for job_try in range(1, worker.MAX_TRIES):
        with pytest.raises(Retry) as retry:
            worker.process_photo(FakeModel(), PHOTO_ID, job_try)
        delays.append(retry.value.defer_score)

    assert delays == sorted(delays)
    assert delays[0] < delays[-1] == worker.RETRY_MAX_DELAY * 1000
    assert sum(delays) / 1000 >= 20 * 60
    assert photos["statuses"] == []


def test_process_photo_marks_failed_on_last_lookup_try(photos, monkeypatch):
    monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)
    model = FakeModel()

    assert worker.process_photo(model, PHOTO_ID, worker.MAX_TRIES) == "failed"
    assert model.inputs == []
    assert photos["statuses"] == ["failed"]


def test_process_photo_logs_how_long_the_enhancement_took(photos, caplog):
    with caplog.at_level("INFO", logger=worker.logger.name):
        assert worker.process_photo(FakeModel(), PHOTO_ID, 2) == "completed"

    [record] = [
        r for r in caplog.records if getattr(r, "event", "") == "photo_enhanced"
    ]
    assert record.job_try == 2
    assert record.processing_ms >= 0
    assert record.size_bytes > 0


def test_process_photo_logs_when_last_try_cannot_mark_failed(
    photos, monkeypatch, caplog
):
    monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)
    monkeypatch.setattr(supabase_api, "mark_photo_failed", lambda *args: False)

    assert worker.process_photo(FakeModel(), PHOTO_ID, worker.MAX_TRIES) == "failed"
    assert any(
        record.levelname == "ERROR" and "stays stuck" in record.getMessage()
        for record in caplog.records
    )


def test_process_photo_keeps_output_when_completion_and_lookup_fail(
    photos, monkeypatch
):
    def completion_fails_then_lookup_fails(*args):
        monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)
        return False

    monkeypatch.setattr(
        supabase_api, "mark_photo_completed", completion_fails_then_lookup_fails
    )

    with pytest.raises(Retry):
        worker.process_photo(FakeModel(), PHOTO_ID)
    assert photos["statuses"] == ["processing"]
    assert (supabase_api.PROCESSED_IMAGES_BUCKET, PROCESSED_PATH) in photos["objects"]


def test_process_photo_retries_when_completion_fails_then_completes(
    photos, monkeypatch
):
    real_mark_completed = supabase_api.mark_photo_completed
    monkeypatch.setattr(supabase_api, "mark_photo_completed", lambda *args: False)
    model = FakeModel()

    with pytest.raises(Retry):
        worker.process_photo(model, PHOTO_ID, 1)
    assert photos["rows"][PHOTO_ID]["status"] == "processing"

    monkeypatch.setattr(supabase_api, "mark_photo_completed", real_mark_completed)
    assert worker.process_photo(model, PHOTO_ID, 2) == "completed"
    assert photos["statuses"] == ["processing", "processing", "completed"]
    assert len(model.inputs) == 2


def _delete_photo_via_api(photos, monkeypatch):
    monkeypatch.setattr(
        supabase_api,
        "get_photo",
        lambda photo_id, user_id: photos["rows"].get(photo_id),
    )
    monkeypatch.setattr(
        supabase_api,
        "delete_photo_row",
        lambda photo_id: photos["rows"].pop(photo_id, None) is not None,
    )
    return supabase_api.delete_photo(PHOTO_ID, "user-123")


def test_process_photo_marks_failed_when_completion_fails_on_last_try(
    photos, monkeypatch
):
    monkeypatch.setattr(supabase_api, "mark_photo_completed", lambda *args: False)

    assert worker.process_photo(FakeModel(), PHOTO_ID, worker.MAX_TRIES) == "failed"
    assert photos["statuses"] == ["processing", "failed"]
    assert photos["rows"][PHOTO_ID]["processed_path"] is None

    assert _delete_photo_via_api(photos, monkeypatch) is True
    assert photos["objects"] == {}


def test_deleting_photo_during_completion_retry_leaves_no_enhanced_image(
    photos, monkeypatch
):
    monkeypatch.setattr(supabase_api, "mark_photo_completed", lambda *args: False)
    with pytest.raises(Retry):
        worker.process_photo(FakeModel(), PHOTO_ID, 1)
    assert (supabase_api.PROCESSED_IMAGES_BUCKET, PROCESSED_PATH) in photos["objects"]

    assert _delete_photo_via_api(photos, monkeypatch) is True
    assert photos["objects"] == {}
    assert worker.process_photo(FakeModel(), PHOTO_ID, 2) == "skipped"


def test_process_photo_retries_when_failed_status_cannot_be_written(
    photos, monkeypatch
):
    photos["objects"].clear()
    monkeypatch.setattr(supabase_api, "mark_photo_failed", lambda *args: False)

    with pytest.raises(Retry) as retry:
        worker.process_photo(FakeModel(), PHOTO_ID, 3)
    assert retry.value.defer_score == worker.retry_delay(3) * 1000
    assert photos["rows"][PHOTO_ID]["status"] == "processing"


def test_process_photo_logs_when_failed_status_cannot_be_written_on_last_try(
    photos, monkeypatch, caplog
):
    photos["objects"].clear()
    monkeypatch.setattr(supabase_api, "mark_photo_failed", lambda *args: False)

    assert worker.process_photo(FakeModel(), PHOTO_ID, worker.MAX_TRIES) == "failed"
    assert any(
        record.levelname == "ERROR" and "stays stuck" in record.getMessage()
        for record in caplog.records
    )


def test_enhance_photo_job_uses_model_loaded_at_startup(photos, monkeypatch):
    model = FakeModel()
    monkeypatch.setattr(worker, "load_model", lambda: model)
    ctx: dict = {"job_try": 1, "redis": AsyncMock()}

    asyncio.run(worker.startup(ctx))
    assert asyncio.run(worker.enhance_photo(ctx, PHOTO_ID)) == "completed"
    assert len(model.inputs) == 1


@pytest.mark.parametrize(
    "content, error", [(None, FileNotFoundError), (b"tampered", ValueError)]
)
def test_worker_fails_at_startup_without_the_real_checkpoint(
    tmp_path, monkeypatch, content, error
):
    checkpoint = tmp_path / "weights.pth"
    if content is not None:
        checkpoint.write_bytes(content)
    monkeypatch.setattr(
        AbstractModel,
        "get_model",
        lambda name: UShapeModelWrapper(checkpoint_path=str(checkpoint)),
    )

    assert worker.WorkerSettings.on_startup is worker.startup
    with pytest.raises(error):
        asyncio.run(worker.startup({}))


def test_enhance_photo_job_gives_up_on_last_try(photos, monkeypatch):
    monkeypatch.setattr(supabase_api, "find_photo", _failing_lookup)
    ctx = {"model": FakeModel(), "job_try": worker.MAX_TRIES}

    assert asyncio.run(worker.enhance_photo(ctx, PHOTO_ID)) == "failed"
    assert photos["statuses"] == ["failed"]


# -- sweep ------------------------------------------------------------------------------

LIVE_USER = "33333333-3333-3333-3333-333333333333"
DELETED_USER = "44444444-4444-4444-4444-444444444444"
OTHER_LIVE_USER = "55555555-5555-5555-5555-555555555555"


class FakeRedis:
    """The parts of ArqRedis the sweep uses, with job ids mapped to a status."""

    def __init__(self):
        self.jobs = {}
        self.values = {}

    async def enqueue_job(self, function, *args, _job_id):
        assert (function, args) == ("enhance_photo", (_job_id,))
        if _job_id in self.jobs:
            return None
        self.jobs[_job_id] = JobStatus.queued
        return _job_id

    async def get(self, key):
        return self.values.get(key)

    async def incr(self, key):
        self.values[key] = int(self.values.get(key, 0)) + 1
        return self.values[key]

    async def expire(self, key, ttl):
        pass


@pytest.fixture
def redis(monkeypatch):
    fake = FakeRedis()

    class FakeJob:
        def __init__(self, job_id, redis):
            self.job_id = job_id

        async def status(self):
            return fake.jobs.get(self.job_id, JobStatus.not_found)

    monkeypatch.setattr(worker, "Job", FakeJob)
    return fake


@pytest.fixture
def stale(photos, monkeypatch):
    """Sweepable `photos`: rows carry their age, and no folder is orphaned."""
    photos["rows"][PHOTO_ID]["age"] = timedelta(hours=1)

    def find_unfinished(created_before):
        now = datetime.now(timezone.utc)
        return [
            photo_id
            for photo_id, row in photos["rows"].items()
            if row["status"] in ("pending", "processing")
            and now - row["age"] < created_before
        ]

    def fail_unfinished(photo_id):
        photos["rows"][photo_id]["status"] = "failed"
        photos["rows"][photo_id]["failure_reason"] = "internal_error"
        return True

    monkeypatch.setattr(supabase_api, "find_unfinished_photo_ids", find_unfinished)
    monkeypatch.setattr(supabase_api, "fail_unfinished_photo", fail_unfinished)
    monkeypatch.setattr(supabase_api, "delete_orphaned_folders", lambda: 0)
    return photos


def _sweep(redis):
    return asyncio.run(worker.sweep({"redis": redis}))


@pytest.mark.parametrize("status", ["pending", "processing"])
def test_sweep_requeues_stuck_photo_whose_job_is_lost(stale, redis, status):
    stale["rows"][PHOTO_ID]["status"] = status

    assert _sweep(redis) == {"requeued": 1, "failed": 0, "orphans_deleted": 0}
    assert redis.jobs == {PHOTO_ID: JobStatus.queued}
    assert stale["rows"][PHOTO_ID]["status"] == status


def test_sweep_signals_each_requeue_and_a_completed_photo_clears_it(
    stale, redis, monkeypatch
):
    for expected in range(1, worker.MAX_REQUEUES + 1):
        assert _sweep(redis)["requeued"] == 1
        assert stale["rows"][PHOTO_ID]["retry_count"] == expected
        redis.jobs.clear()  # lost again

    assert worker.process_photo(FakeModel(), PHOTO_ID) == "completed"
    assert stale["rows"][PHOTO_ID]["retry_count"] == 0


@pytest.mark.parametrize("status", ["pending", "processing"])
def test_sweep_fails_stuck_photo_after_max_requeues(stale, redis, status):
    stale["rows"][PHOTO_ID]["status"] = status
    for _ in range(worker.MAX_REQUEUES):
        assert _sweep(redis)["requeued"] == 1
        redis.jobs.clear()  # lost again

    assert _sweep(redis) == {"requeued": 0, "failed": 1, "orphans_deleted": 0}
    assert redis.jobs == {}
    assert stale["rows"][PHOTO_ID]["status"] == "failed"
    assert stale["rows"][PHOTO_ID]["failure_reason"] == "internal_error"


def test_sweep_leaves_fresh_photo_alone(stale, redis):
    stale["rows"][PHOTO_ID]["age"] = timedelta(minutes=1)

    assert _sweep(redis) == {"requeued": 0, "failed": 0, "orphans_deleted": 0}
    assert redis.jobs == {}
    assert stale["rows"][PHOTO_ID]["status"] == "pending"


@pytest.mark.parametrize(
    "job_status",
    [JobStatus.deferred, JobStatus.queued, JobStatus.in_progress, JobStatus.complete],
)
def test_sweep_leaves_old_photo_with_a_job_alone(stale, redis, job_status):
    redis.jobs[PHOTO_ID] = job_status
    redis.values[f"divevision:requeues:{PHOTO_ID}"] = worker.MAX_REQUEUES

    assert _sweep(redis) == {"requeued": 0, "failed": 0, "orphans_deleted": 0}
    assert stale["rows"][PHOTO_ID]["status"] == "pending"


class FakeBucket:
    def __init__(self, paths):
        self.paths = set(paths)

    def list(self, folder, options):
        prefix = f"{folder}/" if folder else ""
        entries = {}
        for path in self.paths:
            if path.startswith(prefix):
                name, slash, _ = path[len(prefix) :].partition("/")
                entries[name] = {"name": name, "id": None if slash else path}
        start = options["offset"]
        return [entries[n] for n in sorted(entries)][start : start + options["limit"]]

    def remove(self, paths):
        self.paths -= set(paths)


@pytest.fixture
def storage(monkeypatch):
    """Both buckets, holding a live and a deleted user's folders."""
    client = MagicMock()
    buckets = {
        supabase_api.IMAGES_BUCKET: FakeBucket(
            [f"{LIVE_USER}/a.jpg", f"{DELETED_USER}/b.jpg", f"{DELETED_USER}/c.jpg"]
            + ["not-a-user/d.jpg"]
        ),
        supabase_api.PROCESSED_IMAGES_BUCKET: FakeBucket(
            [f"{LIVE_USER}/a.png", f"{DELETED_USER}/thumbs/b.png"]
        ),
    }

    users = [SimpleNamespace(id=LIVE_USER), SimpleNamespace(id=OTHER_LIVE_USER)]

    def list_users(page, per_page):
        # Supabase Auth numbers pages from 1.
        return users[(page - 1) * per_page : page * per_page] if page >= 1 else []

    def get_user_by_id(user_id):
        if user_id == DELETED_USER:
            raise supabase.AuthApiError("User not found", 404, "user_not_found")

    client.storage.from_.side_effect = buckets.__getitem__
    client.auth.admin.list_users.side_effect = list_users
    client.auth.admin.get_user_by_id.side_effect = get_user_by_id
    monkeypatch.setattr(supabase_api, "get_admin_client", lambda: client)
    # Small pages, so listing has to paginate.
    monkeypatch.setattr(supabase_api, "_PAGE_SIZE", 1)
    return SimpleNamespace(client=client, buckets=buckets)


def _all_paths(storage):
    return set().union(*(bucket.paths for bucket in storage.buckets.values()))


def test_sweep_removes_only_deleted_users_folders(redis, storage, monkeypatch):
    monkeypatch.setattr(supabase_api, "find_unfinished_photo_ids", lambda before: [])

    assert _sweep(redis)["orphans_deleted"] == 3
    assert _all_paths(storage) == {
        f"{LIVE_USER}/a.jpg",
        f"{LIVE_USER}/a.png",
        "not-a-user/d.jpg",
    }


def test_orphan_sweep_only_looks_up_users_missing_from_the_listing(storage):
    assert supabase_api.delete_orphaned_folders() == 3
    storage.client.auth.admin.get_user_by_id.assert_called_once_with(DELETED_USER)


def test_orphan_sweep_keeps_unlisted_folder_unless_auth_confirms_it_is_gone(storage):
    storage.client.auth.admin.list_users.side_effect = lambda page, per_page: []
    storage.client.auth.admin.get_user_by_id.side_effect = None

    assert supabase_api.delete_orphaned_folders() == 0
    assert f"{LIVE_USER}/a.jpg" in _all_paths(storage)
    assert f"{DELETED_USER}/b.jpg" in _all_paths(storage)


@pytest.mark.parametrize(
    "error",
    [
        supabase.AuthApiError("bad key", 401, "bad_jwt"),
        supabase.AuthRetryableError("gateway timeout", 504),
        httpx.ConnectError("unreachable"),
    ],
)
def test_orphan_sweep_keeps_everything_when_users_cannot_be_listed(storage, error):
    before = _all_paths(storage)
    storage.client.auth.admin.list_users.side_effect = error

    assert supabase_api.delete_orphaned_folders() == 0
    assert _all_paths(storage) == before
    storage.client.auth.admin.get_user_by_id.assert_not_called()


@pytest.mark.parametrize(
    "error",
    [
        supabase.AuthApiError("bad key", 401, "bad_jwt"),
        supabase.AuthApiError("no route", 404, None),
        supabase.AuthRetryableError("gateway timeout", 504),
        httpx.ConnectError("unreachable"),
    ],
)
def test_orphan_sweep_keeps_folders_when_user_lookup_is_uncertain(storage, error):
    before = _all_paths(storage)
    storage.client.auth.admin.get_user_by_id.side_effect = error

    assert supabase_api.delete_orphaned_folders() == 0
    assert _all_paths(storage) == before


def test_orphan_sweep_carries_on_when_one_bucket_cannot_be_listed(storage, monkeypatch):
    def unreachable(folder, options):
        raise httpx.ConnectError("unreachable")

    monkeypatch.setattr(
        storage.buckets[supabase_api.IMAGES_BUCKET], "list", unreachable
    )

    assert supabase_api.delete_orphaned_folders() == 1


@pytest.mark.parametrize("interval, count", [(1, 60), (15, 4), (60, 1)])
def test_sweep_minutes(interval, count):
    assert len(worker.sweep_minutes(interval)) == count


@pytest.mark.parametrize("interval", [0, 7, 90])
def test_sweep_minutes_rejects_uneven_intervals(interval):
    with pytest.raises(ValueError):
        worker.sweep_minutes(interval)


def test_worker_settings_register_the_sweep():
    (job,) = worker.WorkerSettings.cron_jobs
    assert job.coroutine is worker.sweep
    assert job.run_at_startup


def test_worker_settings_register_the_job():
    assert worker.enhance_photo in worker.WorkerSettings.functions
    assert worker.WorkerSettings.on_startup is worker.startup
    assert worker.WorkerSettings.max_tries == worker.MAX_TRIES


# -- enhancement.enhance_image ---------------------------------------------------------


def _encode(image, image_format="JPEG", **options):
    buffer = io.BytesIO()
    image.save(buffer, image_format, **options)
    return buffer.getvalue()


def _enhance(original, model=None):
    out = enhancement.enhance_image(model or FakeModel(), original)
    return Image.open(io.BytesIO(out))


@pytest.mark.parametrize("image_format", ["JPEG", "PNG"])
@pytest.mark.parametrize("size", [(8, 4), (640, 360), (301, 1000)])
def test_enhance_image_returns_a_jpeg_of_the_input_size(size, image_format):
    enhanced = _enhance(_image_bytes(size=size, image_format=image_format))

    assert enhanced.format == "JPEG"
    assert enhanced.size == size


@pytest.mark.parametrize(
    "size, expected",
    [((400, 200), (100, 50)), ((200, 400), (50, 100)), ((100, 80), (100, 80))],
)
def test_enhance_image_caps_the_long_edge(monkeypatch, size, expected):
    monkeypatch.setattr(enhancement, "MAX_LONG_EDGE", 100)

    assert _enhance(_image_bytes(size=size)).size == expected


@pytest.mark.parametrize("image_format", ["JPEG", "PNG"])
def test_enhance_image_output_carries_no_exif_or_gps(image_format):
    exif = Image.Exif()
    exif[0x010F] = "DiveCam"  # Make
    exif[0x8825] = {1: "N", 2: (43.0, 17.0, 0.0)}  # GPS IFD
    original = _encode(Image.new("RGB", (8, 4)), image_format, exif=exif)
    assert Image.open(io.BytesIO(original)).getexif().get_ifd(0x8825)

    out = enhancement.enhance_image(FakeModel(), original)

    enhanced = Image.open(io.BytesIO(out))
    assert dict(enhanced.getexif()) == {}
    assert enhanced.getexif().get_ifd(0x8825) == {}
    assert not {"exif", "xmp", "comment"} & set(enhanced.info)
    assert b"DiveCam" not in out


# -- enhancement.make_thumbnail --------------------------------------------------------


def _thumbnail(enhanced):
    return Image.open(io.BytesIO(enhancement.make_thumbnail(enhanced)))


@pytest.mark.parametrize(
    "size, expected",
    [
        ((2048, 1024), (512, 256)),
        ((1000, 3000), (171, 512)),
        ((512, 512), (512, 512)),
        ((300, 200), (300, 200)),  # never scaled up
    ],
)
def test_make_thumbnail_caps_the_long_edge_at_512(size, expected):
    thumbnail = _thumbnail(_image_bytes(size=size))

    assert thumbnail.format == "JPEG"
    assert thumbnail.size == expected


def test_make_thumbnail_carries_no_exif_or_gps():
    exif = Image.Exif()
    exif[0x010F] = "DiveCam"  # Make
    exif[0x8825] = {1: "N", 2: (43.0, 17.0, 0.0)}  # GPS IFD
    enhanced = _encode(Image.new("RGB", (800, 600)), exif=exif)

    out = enhancement.make_thumbnail(enhanced)

    thumbnail = Image.open(io.BytesIO(out))
    assert dict(thumbnail.getexif()) == {}
    assert not {"exif", "xmp", "comment"} & set(thumbnail.info)
    assert b"DiveCam" not in out


def test_enhanced_image_and_thumbnail_of_a_geotagged_original_carry_no_gps():
    exif = Image.Exif()
    exif[0x8825] = {1: "N", 2: (43.0, 17.0, 30.0), 3: "E", 4: (5.0, 22.0, 0.0)}
    exif[0x8769] = {0x9003: "2026:12:20 14:05:09"}
    original = _encode(Image.new("RGB", (800, 600)), exif=exif)
    assert Image.open(io.BytesIO(original)).getexif().get_ifd(0x8825)

    enhanced = enhancement.enhance_image(FakeModel(), original)
    thumbnail = enhancement.make_thumbnail(enhanced)

    for out in (enhanced, thumbnail):
        image = Image.open(io.BytesIO(out))
        assert image.getexif().get_ifd(0x8825) == {}
        assert image.getexif().get_ifd(0x8769) == {}
        assert "exif" not in image.info


def _original_thumbnail(original):
    return Image.open(io.BytesIO(enhancement.make_original_thumbnail(original)))


@pytest.mark.parametrize(
    "size, expected",
    [((2048, 1024), (512, 256)), ((300, 200), (300, 200))],
)
def test_make_original_thumbnail_caps_the_long_edge_at_512(size, expected):
    thumbnail = _original_thumbnail(_image_bytes(size=size))

    assert thumbnail.format == "JPEG"
    assert thumbnail.size == expected


def test_original_thumbnail_of_a_geotagged_original_carries_no_exif_or_gps():
    exif = Image.Exif()
    exif[0x010F] = "DiveCam"
    exif[0x8825] = {1: "N", 2: (43.0, 17.0, 30.0), 3: "E", 4: (5.0, 22.0, 0.0)}
    exif[0x8769] = {0x9003: "2026:12:20 14:05:09"}
    original = _encode(Image.new("RGB", (800, 600)), exif=exif)
    assert Image.open(io.BytesIO(original)).getexif().get_ifd(0x8825)

    out = enhancement.make_original_thumbnail(original)

    thumbnail = Image.open(io.BytesIO(out))
    assert dict(thumbnail.getexif()) == {}
    assert thumbnail.getexif().get_ifd(0x8825) == {}
    assert not {"exif", "xmp", "comment"} & set(thumbnail.info)
    assert b"DiveCam" not in out


def test_original_thumbnail_applies_the_exif_orientation():
    exif = Image.Exif()
    exif[0x0112] = 6  # stored sideways; displays rotated 90° clockwise
    original = _encode(Image.new("RGB", (1024, 512)), exif=exif)

    assert _original_thumbnail(original).size == (256, 512)


def test_original_thumbnail_of_a_png_with_alpha_is_a_jpeg():
    buffer = io.BytesIO()
    Image.new("RGBA", (64, 64), (0, 0, 0, 0)).save(buffer, "PNG")

    thumbnail = _original_thumbnail(buffer.getvalue())

    assert thumbnail.format == "JPEG"
    assert thumbnail.mode == "RGB"


def test_store_original_thumbnail_uploads_next_to_the_enhanced_thumbnail(monkeypatch):
    uploads = []
    monkeypatch.setattr(
        supabase_api,
        "upload_image",
        lambda file, bucket, path, content_type, upsert=False: uploads.append(
            (bucket, path, content_type, upsert)
        )
        or True,
    )

    path = supabase_api.store_original_thumbnail(
        "photo-1", _image_bytes(), "user-123/a.png"
    )

    assert path == "user-123/a_orig_thumb.jpg"
    assert uploads == [(supabase_api.PROCESSED_IMAGES_BUCKET, path, "image/jpeg", True)]


def test_store_original_thumbnail_is_none_when_it_cannot_be_made_or_stored(
    monkeypatch,
):
    monkeypatch.setattr(supabase_api, "upload_image", lambda *a, **kw: False)
    assert supabase_api.store_original_thumbnail("p", _image_bytes(), "u/a.png") is None
    assert (
        supabase_api.store_original_thumbnail("p", b"not an image", "u/a.png") is None
    )


@pytest.mark.parametrize(
    "size, expected",
    [((3200, 1600), (1600, 800)), ((1000, 800), (1000, 800))],
)
def test_make_preview_caps_the_long_edge_at_1600(size, expected):
    preview = Image.open(
        io.BytesIO(enhancement.make_preview(_image_bytes(size=size)))
    )

    assert preview.format == "JPEG"
    assert preview.size == expected


def test_previews_of_a_geotagged_original_carry_no_exif_or_gps():
    exif = Image.Exif()
    exif[0x010F] = "DiveCam"
    exif[0x8825] = {1: "N", 2: (43.0, 17.0, 30.0), 3: "E", 4: (5.0, 22.0, 0.0)}
    exif[0x8769] = {0x9003: "2026:12:20 14:05:09"}
    original = _encode(Image.new("RGB", (2400, 1800)), exif=exif)
    assert Image.open(io.BytesIO(original)).getexif().get_ifd(0x8825)

    enhanced = enhancement.enhance_image(FakeModel(), original)
    for out in (
        enhancement.make_original_preview(original),
        enhancement.make_preview(enhanced),
    ):
        image = Image.open(io.BytesIO(out))
        assert max(image.size) == 1600
        assert dict(image.getexif()) == {}
        assert image.getexif().get_ifd(0x8825) == {}
        assert not {"exif", "xmp", "comment"} & set(image.info)
        assert b"DiveCam" not in out


def test_original_preview_applies_the_exif_orientation():
    exif = Image.Exif()
    exif[0x0112] = 6  # stored sideways; displays rotated 90° clockwise
    original = _encode(Image.new("RGB", (3200, 1600)), exif=exif)

    preview = Image.open(io.BytesIO(enhancement.make_original_preview(original)))

    assert preview.size == (800, 1600)


def test_original_preview_of_a_png_with_alpha_is_a_jpeg():
    buffer = io.BytesIO()
    Image.new("RGBA", (64, 64), (0, 0, 0, 0)).save(buffer, "PNG")

    preview = Image.open(io.BytesIO(enhancement.make_original_preview(buffer.getvalue())))

    assert preview.format == "JPEG"
    assert preview.mode == "RGB"


def test_store_previews_upload_next_to_the_thumbnails(monkeypatch):
    uploads = []
    monkeypatch.setattr(
        supabase_api,
        "upload_image",
        lambda file, bucket, path, content_type, upsert=False: uploads.append(
            (bucket, path, content_type, upsert)
        )
        or True,
    )

    original = supabase_api.store_original_preview(
        "photo-1", _image_bytes(), "user-123/a.png"
    )
    enhanced = supabase_api.store_preview("photo-1", _image_bytes(), "user-123/a.png")

    assert original == "user-123/a_orig_preview.jpg"
    assert enhanced == "user-123/a_preview.jpg"
    bucket = supabase_api.PROCESSED_IMAGES_BUCKET
    assert uploads == [
        (bucket, original, "image/jpeg", True),
        (bucket, enhanced, "image/jpeg", True),
    ]


def test_store_previews_are_none_when_they_cannot_be_made_or_stored(monkeypatch):
    monkeypatch.setattr(supabase_api, "upload_image", lambda *a, **kw: False)
    assert supabase_api.store_original_preview("p", _image_bytes(), "u/a.png") is None
    assert supabase_api.store_preview("p", _image_bytes(), "u/a.png") is None
    assert supabase_api.store_original_preview("p", b"not an image", "u/a.png") is None
    assert supabase_api.store_preview("p", b"not an image", "u/a.png") is None


def test_thumbnail_of_enhanced_image_keeps_the_exif_orientation_applied():
    stored = Image.new("RGB", (1024, 512))
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: rotate 90° clockwise to display

    enhanced = enhancement.enhance_image(FakeModel(), _encode(stored, exif=exif))
    thumbnail = _thumbnail(enhanced)

    assert thumbnail.size == (256, 512)  # portrait, like the Enhanced Image


def test_enhance_image_applies_exif_orientation():
    stored = Image.new("RGB", (64, 32))
    stored.paste((255, 0, 0), (0, 0, 32, 32))  # left half red, as stored
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: rotate 90° clockwise to display
    model = FakeModel()

    enhanced = _enhance(_encode(stored, exif=exif), model)

    assert model.inputs[0].size == enhanced.size == (32, 64)
    top, bottom = enhanced.getpixel((16, 8)), enhanced.getpixel((16, 56))
    assert top[0] > 240 and bottom[0] < 15  # the red half is now on top


def test_enhance_image_applies_the_models_colour_change():
    original = _encode(Image.new("RGB", (64, 48), (60, 90, 120)), "PNG")

    enhanced = _enhance(original, FakeModel(change=0.2))

    pixels = np.asarray(enhanced, dtype=float)
    np.testing.assert_allclose(
        pixels, np.broadcast_to([111, 141, 171], pixels.shape), atol=2
    )


@pytest.mark.parametrize("change", [0.0, 0.2])
def test_residual_transfer_keeps_the_originals_detail(change):
    pixels = np.random.default_rng(0).integers(0, 256, (48, 64, 3), dtype=np.uint8)

    enhanced = enhancement._transfer_residual(
        FakeModel(change), Image.fromarray(pixels)
    )

    expected = np.clip(np.rint(pixels + change * 255), 0, 255)
    np.testing.assert_allclose(np.asarray(enhanced, dtype=float), expected, atol=1)


def test_enhance_image_uses_the_jpeg_quality_setting(monkeypatch):
    noise = np.random.default_rng(0).integers(0, 256, (64, 64, 3), dtype=np.uint8)
    original = _encode(Image.fromarray(noise), "PNG")

    sizes = []
    for quality in (30, 95):
        monkeypatch.setattr(enhancement, "JPEG_QUALITY", quality)
        sizes.append(len(enhancement.enhance_image(FakeModel(), original)))

    assert sizes[0] < sizes[1]


@pytest.mark.parametrize("mode, kept", [("RGB", True), ("RGBA", True), ("L", False)])
def test_enhance_image_keeps_only_an_rgb_colour_profile(mode, kept):
    # Stands in for a camera's wide-gamut profile; only its bytes matter here.
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    original = _encode(Image.new(mode, (8, 4)), "PNG", icc_profile=profile)

    enhanced = _enhance(original)

    assert enhanced.info.get("icc_profile") == (profile if kept else None)


def test_enhance_image_feeds_model_rgb_for_rgba_png():
    model = FakeModel()
    enhancement.enhance_image(model, _image_bytes(mode="RGBA", image_format="PNG"))
    assert model.inputs[0].mode == "RGB"


def test_model_name_matches_u_shape_wrapper():
    from divevision.src.models.u_shape_model import UShapeModelWrapper

    assert enhancement.MODEL_NAME == UShapeModelWrapper.name


def test_api_does_not_import_the_model():
    import subprocess
    import sys

    # The API must stay free of PyTorch/model weights; only the worker loads them.
    code = (
        "import sys; import divevision.src.app.main; "
        "assert 'divevision.src.models' not in sys.modules; "
        "assert 'torch' not in sys.modules"
    )
    subprocess.run([sys.executable, "-c", code], check=True)


class HealthRedis:
    """The parts of ArqRedis that recording and checking worker health use."""

    default_queue_name = "arq:queue"

    def __init__(self):
        self.now = 0.0
        self.values = {}

    async def psetex(self, key, milliseconds, value):
        self.values[key] = (value, self.now + milliseconds / 1000)

    async def get(self, key):
        value, expires_at = self.values.get(key, (None, 0.0))
        return value if self.now < expires_at else None

    async def zcard(self, key):
        return 0

    async def close(self, close_connection_pool=False):
        pass


def _record_heartbeat(redis, health_check_key):
    """Record health the way a running arq worker does on each poll."""

    async def record():
        settings = get_kwargs(worker.WorkerSettings)
        settings["health_check_key"] = health_check_key
        running = Worker(**settings, redis_pool=redis, handle_signals=False)
        await running.record_health()

    asyncio.run(record())


@pytest.fixture
def health_redis(monkeypatch):
    redis = HealthRedis()

    async def create_pool(settings):
        return redis

    monkeypatch.setattr(arq.worker, "create_pool", create_pool)
    return redis


def test_worker_health_check_fails_before_any_heartbeat(health_redis):
    assert check_health(worker.WorkerSettings) == 1


def test_worker_health_check_passes_after_this_hosts_heartbeat(health_redis):
    _record_heartbeat(health_redis, worker.WorkerSettings.health_check_key)

    assert check_health(worker.WorkerSettings) == 0


def test_worker_health_check_fails_once_heartbeat_goes_stale(health_redis):
    _record_heartbeat(health_redis, worker.WorkerSettings.health_check_key)

    # A stopped worker must read unhealthy within a couple of compose checks (30s).
    health_redis.now += 60

    assert check_health(worker.WorkerSettings) == 1


def test_worker_health_check_ignores_another_hosts_heartbeat(health_redis):
    this_host = socket.gethostname()
    other_key = worker.WorkerSettings.health_check_key.replace(this_host, "other-host")
    _record_heartbeat(health_redis, other_key)

    assert check_health(worker.WorkerSettings) == 1

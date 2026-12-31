import asyncio
import io
import threading
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from redis.exceptions import ConnectionError as RedisConnectionError

from divevision.src.app import main, supabase_api
from divevision.src.app.main import app

client = TestClient(app)

AUTH_HEADERS = {"Authorization": "Bearer access"}
USER_ID = "11111111-1111-1111-1111-111111111111"
PHOTO_ID = "22222222-2222-2222-2222-222222222222"
LEADERBOARD_ENTRY = {
    "model_name": "U-Shape",
    "dataset_name": "UIEB",
    "metric_name": "ssim",
    "score": 0.9,
}


class FakeQueue:
    def __init__(self, error: Exception | None = None):
        self.jobs = []
        self.error = error

    async def enqueue_job(self, function, *args, _job_id=None):
        if self.error is not None:
            raise self.error
        self.jobs.append((function, args, _job_id))
        return object()


@pytest.fixture
def queue():
    fake = FakeQueue()
    app.dependency_overrides[main.get_queue] = lambda: fake
    yield fake
    app.dependency_overrides.pop(main.get_queue, None)


@pytest.fixture
def signed_in(monkeypatch):
    """Accept the `access` token as USER_ID's, reject anything else."""
    monkeypatch.setattr(
        supabase_api,
        "get_user_id",
        lambda token: USER_ID if token == "access" else None,
    )


@pytest.fixture
def storage(monkeypatch):
    """Record storage/row writes; every call succeeds unless overridden."""
    calls = {"uploads": [], "deleted_images": [], "created": [], "deleted_rows": []}
    monkeypatch.setattr(
        supabase_api,
        "upload_image",
        lambda file, bucket, path, content_type, upsert=False: calls["uploads"].append(
            (bucket, path, content_type)
        )
        or True,
    )
    monkeypatch.setattr(
        supabase_api,
        "delete_images",
        lambda bucket, paths: calls["deleted_images"].append((bucket, paths)) or True,
    )
    monkeypatch.setattr(
        supabase_api,
        "reserve_photo",
        lambda photo_id, user_id, original_path, model_name, *limits: calls[
            "created"
        ].append((photo_id, user_id, original_path, model_name))
        or "reserved",
    )
    monkeypatch.setattr(
        supabase_api,
        "release_photo",
        lambda photo_id: calls["deleted_rows"].append(photo_id) or True,
    )
    monkeypatch.setattr(supabase_api, "photo_is_gone", lambda photo_id: False)
    calls["metadata"] = []
    monkeypatch.setattr(
        supabase_api,
        "record_photo_metadata",
        lambda photo_id, metadata: calls["metadata"].append((photo_id, metadata))
        or True,
    )
    calls["original_thumbnails"] = []
    calls["original_thumbnail_paths"] = []

    def store_original_thumbnail(photo_id, original, original_path):
        path = supabase_api.original_thumbnail_path_for(original_path)
        calls["original_thumbnails"].append((photo_id, path))
        return path

    monkeypatch.setattr(
        supabase_api, "store_original_thumbnail", store_original_thumbnail
    )
    monkeypatch.setattr(
        supabase_api,
        "record_original_thumbnail_path",
        lambda photo_id, path: calls["original_thumbnail_paths"].append(
            (photo_id, path)
        )
        or True,
    )
    calls["original_previews"] = []
    calls["original_preview_paths"] = []

    def store_original_preview(photo_id, original, original_path):
        path = supabase_api.original_preview_path_for(original_path)
        calls["original_previews"].append((photo_id, path))
        return path

    monkeypatch.setattr(supabase_api, "store_original_preview", store_original_preview)
    monkeypatch.setattr(
        supabase_api,
        "record_original_preview_path",
        lambda photo_id, path: calls["original_preview_paths"].append((photo_id, path))
        or True,
    )
    return calls


def _image_bytes(image_format="PNG"):
    buffer = io.BytesIO()
    Image.new("RGB", (16, 16)).save(buffer, image_format)
    return buffer.getvalue()


def _upload(content, filename="foo.png", content_type="image/png", headers=None):
    return client.post(
        "/photos/",
        files={"file": (filename, content, content_type)},
        headers=AUTH_HEADERS if headers is None else headers,
    )


# -- auth ------------------------------------------------------------------------


def test_removed_endpoints_are_gone():
    assert client.post("/signup/", json={}).status_code == 404
    assert client.post("/login/", json={}).status_code == 404
    assert client.post("/image/").status_code == 404


def test_upload_requires_bearer_token(signed_in, queue, storage):
    response = _upload(_image_bytes(), headers={})
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert storage["uploads"] == []


def test_upload_rejects_invalid_token(signed_in, queue, storage):
    response = _upload(_image_bytes(), headers={"Authorization": "Bearer forged"})
    assert response.status_code == 401
    assert storage["uploads"] == []


# -- POST /photos/ -----------------------------------------------------------------


@pytest.mark.parametrize(
    "image_format, content_type, extension",
    [("PNG", "image/png", "png"), ("JPEG", "image/jpeg", "jpg")],
)
def test_upload_stores_original_records_pending_and_enqueues(
    signed_in, queue, storage, image_format, content_type, extension
):
    response = _upload(_image_bytes(image_format))

    assert response.status_code == 202
    body = response.json()
    assert body["status"] == "pending"
    photo_id = body["id"]

    original_path = f"{USER_ID}/{photo_id}.{extension}"
    assert storage["uploads"] == [
        (supabase_api.IMAGES_BUCKET, original_path, content_type)
    ]
    assert storage["created"] == [(photo_id, USER_ID, original_path, "U-Shape")]
    assert queue.jobs == [("enhance_photo", (photo_id,), photo_id)]


def test_upload_rejects_non_image(signed_in, queue, storage):
    response = _upload(b"not an image", filename="foo.txt", content_type="text/plain")
    assert response.status_code == 400
    assert storage["uploads"] == []
    assert queue.jobs == []


def test_upload_rejects_decompression_bomb(signed_in, queue, storage, monkeypatch):
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 100)
    response = _upload(_image_bytes())
    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid image file"
    assert storage["uploads"] == []
    assert queue.jobs == []


def test_upload_rejects_unsupported_format(signed_in, queue, storage):
    response = _upload(
        _image_bytes("GIF"), filename="foo.gif", content_type="image/gif"
    )
    assert response.status_code == 400
    assert storage["uploads"] == []


def test_upload_rejects_too_large(signed_in, queue, storage, monkeypatch):
    monkeypatch.setattr(main, "MAX_UPLOAD_BYTES", 10)
    response = _upload(_image_bytes())
    assert response.status_code == 413
    assert storage["uploads"] == []


def test_upload_releases_reservation_when_original_cannot_be_stored(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(supabase_api, "upload_image", lambda *a, **kw: False)
    response = _upload(_image_bytes())
    assert response.status_code == 502
    [(photo_id, _, original_path, _)] = storage["created"]
    assert storage["deleted_rows"] == [photo_id]
    assert storage["deleted_images"] == [(supabase_api.IMAGES_BUCKET, [original_path])]
    assert queue.jobs == []


def test_upload_stores_nothing_when_row_cannot_be_recorded(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(supabase_api, "reserve_photo", lambda *a: None)
    response = _upload(_image_bytes())
    assert response.status_code == 502
    assert storage["uploads"] == []
    assert queue.jobs == []


def test_upload_removes_original_when_photo_is_deleted_mid_upload(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(supabase_api, "photo_is_gone", lambda photo_id: True)
    response = _upload(_image_bytes())
    assert response.status_code == 202
    assert response.json()["status"] == "pending"
    [(_, _, original_path, _)] = storage["created"]
    assert storage["deleted_images"] == [
        (supabase_api.IMAGES_BUCKET, [original_path]),
        (
            supabase_api.PROCESSED_IMAGES_BUCKET,
            [
                supabase_api.original_thumbnail_path_for(original_path),
                supabase_api.original_preview_path_for(original_path),
            ],
        ),
    ]
    assert queue.jobs == []


def test_upload_logs_its_size_and_duration(signed_in, queue, storage, caplog):
    image = _image_bytes()
    with caplog.at_level("INFO", logger=main.logger.name):
        assert _upload(image).status_code == 202

    [record] = [
        r for r in caplog.records if getattr(r, "event", "") == "photo_uploaded"
    ]
    assert record.size_bytes == len(image)
    assert record.duration_ms >= 0


def test_quota_defaults():
    assert (main.MAX_PHOTOS_PER_USER, main.MAX_UPLOADS_PER_DAY) == (50, 10)


def test_quota_reports_usage_limits_and_reset(signed_in, monkeypatch):
    monkeypatch.setattr(main, "MAX_PHOTOS_PER_USER", 7)
    monkeypatch.setattr(main, "MAX_UPLOADS_PER_DAY", 3)
    seen = []
    monkeypatch.setattr(
        supabase_api,
        "get_quota_usage",
        lambda user_id: seen.append(user_id) or {"photos": 2, "uploads_today": 3},
    )

    response = client.get("/quota/", headers={"Authorization": "Bearer access"})

    assert response.status_code == 200
    body = response.json()
    resets_at = datetime.fromisoformat(body.pop("resets_at"))
    assert body == {
        "photos_stored": 2,
        "photos_limit": 7,
        "uploads_today": 3,
        "uploads_limit": 3,
    }
    now = datetime.now(timezone.utc)
    assert resets_at.utcoffset() == timedelta(0)
    assert (resets_at.hour, resets_at.minute, resets_at.second) == (0, 0, 0)
    assert now < resets_at <= now + timedelta(days=1)
    assert seen == [USER_ID]


def test_quota_requires_a_token(signed_in, monkeypatch):
    monkeypatch.setattr(
        supabase_api, "get_quota_usage", lambda user_id: pytest.fail("no token")
    )
    assert client.get("/quota/").status_code == 401
    assert (
        client.get("/quota/", headers={"Authorization": "Bearer nope"}).status_code
        == 401
    )


def test_quota_is_502_when_usage_cannot_be_read(signed_in, monkeypatch):
    monkeypatch.setattr(supabase_api, "get_quota_usage", lambda user_id: None)
    response = client.get("/quota/", headers={"Authorization": "Bearer access"})
    assert response.status_code == 502


@pytest.mark.parametrize(
    "code, message, has_retry_after",
    [
        ("photo_limit_reached", "limit of 7 photos", False),
        ("daily_upload_limit_reached", "limit of 3 uploads per day", True),
    ],
)
def test_upload_over_quota_is_429_and_stores_nothing(
    signed_in, queue, storage, monkeypatch, code, message, has_retry_after
):
    limits = []
    monkeypatch.setattr(main, "MAX_PHOTOS_PER_USER", 7)
    monkeypatch.setattr(main, "MAX_UPLOADS_PER_DAY", 3)
    monkeypatch.setattr(
        supabase_api, "reserve_photo", lambda *a: limits.extend(a[4:]) or code
    )

    response = _upload(_image_bytes())

    assert response.status_code == 429
    assert response.json()["code"] == code
    assert message in response.json()["detail"]
    assert ("retry-after" in response.headers) == has_retry_after
    if has_retry_after:
        assert 0 < int(response.headers["retry-after"]) <= 24 * 60 * 60
    assert limits == [7, 3]
    assert storage["uploads"] == []
    assert queue.jobs == []


def test_upload_rolls_back_when_queue_rejects_job(signed_in, storage):
    failing_queue = FakeQueue(error=RedisConnectionError("redis down"))
    app.dependency_overrides[main.get_queue] = lambda: failing_queue
    try:
        response = _upload(_image_bytes())
    finally:
        app.dependency_overrides.pop(main.get_queue, None)

    assert response.status_code == 503
    [(photo_id, _, original_path, _)] = storage["created"]
    assert storage["deleted_rows"] == [photo_id]
    assert storage["deleted_images"] == [
        (supabase_api.IMAGES_BUCKET, [original_path]),
        (
            supabase_api.PROCESSED_IMAGES_BUCKET,
            [
                supabase_api.original_thumbnail_path_for(original_path),
                supabase_api.original_preview_path_for(original_path),
            ],
        ),
    ]


def test_upload_returns_503_when_queue_unreachable(signed_in, storage, monkeypatch):
    async def unreachable(settings):
        raise RedisConnectionError("redis down")

    monkeypatch.setattr(main, "create_pool", unreachable)
    monkeypatch.setattr(app.state, "queue", None, raising=False)

    response = _upload(_image_bytes())

    assert response.status_code == 503
    assert storage["uploads"] == []


# -- DELETE /photos/{id}/ and /account/ -----------------------------------------------


def test_delete_photo(signed_in, monkeypatch):
    calls = []
    monkeypatch.setattr(
        supabase_api,
        "delete_photo",
        lambda photo_id, user_id: calls.append((photo_id, user_id)) or True,
    )
    response = client.delete(f"/photos/{PHOTO_ID}/", headers=AUTH_HEADERS)
    assert response.status_code == 204
    assert calls == [(PHOTO_ID, USER_ID)]


def test_delete_photo_not_found(signed_in, monkeypatch):
    monkeypatch.setattr(supabase_api, "delete_photo", lambda photo_id, user_id: False)
    response = client.delete(f"/photos/{PHOTO_ID}/", headers=AUTH_HEADERS)
    assert response.status_code == 404


def test_delete_photo_rejects_malformed_id(signed_in):
    response = client.delete("/photos/not-a-uuid/", headers=AUTH_HEADERS)
    assert response.status_code == 422


def test_delete_photo_requires_auth(signed_in):
    response = client.delete(f"/photos/{PHOTO_ID}/")
    assert response.status_code == 401


def test_delete_account(signed_in, monkeypatch):
    calls = []
    monkeypatch.setattr(
        supabase_api, "delete_account", lambda user_id: calls.append(user_id) or True
    )
    response = client.delete("/account/", headers=AUTH_HEADERS)
    assert response.status_code == 204
    assert calls == [USER_ID]


def test_delete_account_failure(signed_in, monkeypatch):
    monkeypatch.setattr(supabase_api, "delete_account", lambda user_id: False)
    response = client.delete("/account/", headers=AUTH_HEADERS)
    assert response.status_code == 400


def test_delete_account_requires_auth(signed_in):
    response = client.delete("/account/", headers={"Authorization": "Bearer forged"})
    assert response.status_code == 401


# -- event loop ------------------------------------------------------------------


@pytest.mark.parametrize(
    "slow_call, request_kwargs, expected_status",
    [
        (
            "upload_image",
            {
                "method": "POST",
                "url": "/photos/",
                "files": {"file": ("foo.png", _image_bytes(), "image/png")},
            },
            202,
        ),
        (
            "reserve_photo",
            {
                "method": "POST",
                "url": "/photos/",
                "files": {"file": ("foo.png", _image_bytes(), "image/png")},
            },
            202,
        ),
        ("delete_photo", {"method": "DELETE", "url": f"/photos/{PHOTO_ID}/"}, 204),
        ("delete_account", {"method": "DELETE", "url": "/account/"}, 204),
        (
            "insert_leaderboard_entry",
            {
                "method": "POST",
                "url": "/leaderboard/",
                "json": LEADERBOARD_ENTRY,
                "headers": {"X-Leaderboard-Secret": "top-secret"},
            },
            201,
        ),
    ],
)
def test_slow_supabase_call_does_not_block_other_requests(
    signed_in,
    queue,
    storage,
    monkeypatch,
    slow_call,
    request_kwargs,
    expected_status,
):
    monkeypatch.setenv("LEADERBOARD_SHARED_SECRET", "top-secret")
    started, release = threading.Event(), threading.Event()
    released_in_time = []

    def slow(*args, **kwargs):
        started.set()
        # Times out only if the second request can't run while this one waits.
        released_in_time.append(release.wait(timeout=5))
        return "reserved" if slow_call == "reserve_photo" else True

    monkeypatch.setattr(supabase_api, slow_call, slow)

    async def scenario():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://test", headers=AUTH_HEADERS
        ) as async_client:
            slow_request = asyncio.create_task(async_client.request(**request_kwargs))
            assert await asyncio.to_thread(started.wait, 5)
            other = await async_client.get("/openapi.json")
            release.set()
            return await slow_request, other

    slow_response, other_response = asyncio.run(scenario())

    assert released_in_time == [True]
    assert other_response.status_code == 200
    assert slow_response.status_code == expected_status


# -- CORS ----------------------------------------------------------------------------


def test_cors_allows_configured_expo_origin():
    origin = main.CORS_ALLOWED_ORIGINS[0]
    response = client.options(
        "/photos/",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


def test_cors_allows_the_quota_read_and_exposes_retry_after():
    origin = main.CORS_ALLOWED_ORIGINS[0]
    preflight = client.options(
        "/quota/",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert preflight.status_code == 200
    assert "GET" in preflight.headers["access-control-allow-methods"]

    actual = client.get("/quota/", headers={"Origin": origin})
    assert "Retry-After" in actual.headers["access-control-expose-headers"]


def test_cors_rejects_unknown_origin():
    response = client.options(
        "/photos/",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in response.headers


# -- POST /leaderboard/ (unchanged) ----------------------------------------------------


def test_leaderboard_rejects_missing_secret(monkeypatch):
    monkeypatch.setenv("LEADERBOARD_SHARED_SECRET", "top-secret")
    response = client.post("/leaderboard/", json=LEADERBOARD_ENTRY)
    assert response.status_code == 422  # missing required header


def test_leaderboard_rejects_wrong_secret(monkeypatch):
    monkeypatch.setenv("LEADERBOARD_SHARED_SECRET", "top-secret")
    response = client.post(
        "/leaderboard/",
        json=LEADERBOARD_ENTRY,
        headers={"X-Leaderboard-Secret": "wrong"},
    )
    assert response.status_code == 401


def test_leaderboard_rejects_when_secret_not_configured(monkeypatch):
    monkeypatch.delenv("LEADERBOARD_SHARED_SECRET", raising=False)
    response = client.post(
        "/leaderboard/",
        json=LEADERBOARD_ENTRY,
        headers={"X-Leaderboard-Secret": ""},
    )
    assert response.status_code == 401


def test_leaderboard_accepts_correct_secret(monkeypatch):
    monkeypatch.setenv("LEADERBOARD_SHARED_SECRET", "top-secret")
    recorded = []
    monkeypatch.setattr(
        supabase_api,
        "insert_leaderboard_entry",
        lambda model_name, dataset_name, metric_name, score: recorded.append(
            (model_name, dataset_name, metric_name, score)
        )
        or True,
    )

    response = client.post(
        "/leaderboard/",
        json=LEADERBOARD_ENTRY,
        headers={"X-Leaderboard-Secret": "top-secret"},
    )

    assert response.status_code == 201
    assert recorded == [("U-Shape", "UIEB", "ssim", 0.9)]


def test_openapi_snapshot_is_current():
    """The Expo client's API types are generated from this committed schema."""
    from divevision.src.app import export_openapi

    committed = export_openapi.DEFAULT_PATH.read_text()
    assert (
        committed == export_openapi.render_schema()
    ), "client/openapi.json is stale: run `npm run api:update` in client/"


# -- health and readiness ----------------------------------------------------------


@pytest.fixture
def dependencies(monkeypatch):
    """Fake Redis and Supabase pings; set a name to an exception to break it."""
    errors: dict[str, Exception | None] = {"redis": None, "supabase": None}

    def fake_ping(name):
        async def ping():
            if errors[name] is not None:
                raise errors[name]

        return ping

    monkeypatch.setattr(main, "_ping_redis", fake_ping("redis"))
    monkeypatch.setattr(supabase_api, "ping", fake_ping("supabase"))
    return errors


def test_healthz_needs_no_dependency_or_auth(dependencies):
    dependencies["redis"] = RedisConnectionError("down")
    dependencies["supabase"] = OSError("down")
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readyz_is_ok_when_dependencies_answer(dependencies):
    response = client.get("/readyz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize(
    ("broken", "detail"),
    [
        (["redis"], "Unavailable: redis"),
        (["supabase"], "Unavailable: supabase"),
        (["redis", "supabase"], "Unavailable: redis, supabase"),
    ],
)
def test_readyz_names_only_what_failed(dependencies, broken, detail):
    for name in broken:
        dependencies[name] = OSError("cannot reach secret-host.internal")
    response = client.get("/readyz")
    assert response.status_code == 503
    assert response.json() == {"detail": detail}


def test_readyz_times_out_a_hanging_dependency(dependencies, monkeypatch):
    async def hang():
        await asyncio.sleep(60)

    monkeypatch.setattr(main, "READINESS_TIMEOUT_SECONDS", 0.01)
    monkeypatch.setattr(supabase_api, "ping", hang)
    response = client.get("/readyz")
    assert response.status_code == 503
    assert response.json() == {"detail": "Unavailable: supabase"}


@pytest.mark.parametrize("error", [None, RedisConnectionError("down")])
def test_ping_redis_pings_and_closes_its_client(monkeypatch, error):
    redis = MagicMock()
    redis.__aenter__.return_value = redis
    redis.ping = AsyncMock(side_effect=error)
    monkeypatch.setattr(main.Redis, "from_url", lambda url: redis)

    if error is None:
        asyncio.run(main._ping_redis())
    else:
        with pytest.raises(RedisConnectionError):
            asyncio.run(main._ping_redis())
    redis.ping.assert_awaited_once()
    redis.__aexit__.assert_awaited_once()


# -- capture metadata ------------------------------------------------------------


def _exif_jpeg(exif_data: dict, gps: dict | None = None, exif_ifd: dict | None = None):
    exif = Image.Exif()
    for tag, value in exif_data.items():
        exif[tag] = value
    if exif_ifd is not None:
        exif[0x8769] = exif_ifd
    if gps is not None:
        exif[0x8825] = gps
    buffer = io.BytesIO()
    Image.new("RGB", (16, 16)).save(buffer, "JPEG", exif=exif)
    return buffer.getvalue()


TAKEN = {0x9003: "2026:12:20 14:05:09"}
GPS = {1: "N", 2: (43.0, 17.0, 30.0), 3: "W", 4: (5.0, 22.0, 0.0)}


def _stored_metadata(storage):
    [(_, row)] = storage["metadata"]
    return row


def test_upload_stores_capture_date_and_position(signed_in, queue, storage):
    response = _upload(_exif_jpeg({}, gps=GPS, exif_ifd=TAKEN), "a.jpg", "image/jpeg")
    assert response.status_code == 202
    row = _stored_metadata(storage)
    assert row["captured_at"] == "2026-12-20T14:05:09"  # as written, no zone
    assert row["latitude"] == pytest.approx(43 + 17 / 60 + 30 / 3600)
    assert row["longitude"] == pytest.approx(-(5 + 22 / 60))


def test_upload_stores_capture_date_without_position(signed_in, queue, storage):
    assert _upload(_exif_jpeg({}, exif_ifd=TAKEN), "a.jpg", "image/jpeg").is_success
    assert _stored_metadata(storage) == {
        "captured_at": "2026-12-20T14:05:09",
        "latitude": None,
        "longitude": None,
    }


def test_upload_ignores_digitized_date_without_original_date(signed_in, queue, storage):
    exif_ifd = {0x9004: "2026:12:21 09:00:00"}
    assert _upload(_exif_jpeg({}, exif_ifd=exif_ifd), "a.jpg", "image/jpeg").is_success
    assert _stored_metadata(storage)["captured_at"] is None


def test_upload_without_exif_stores_null_metadata(signed_in, queue, storage):
    assert _upload(_image_bytes()).status_code == 202
    assert _stored_metadata(storage) == {
        "captured_at": None,
        "latitude": None,
        "longitude": None,
    }


@pytest.mark.parametrize(
    "exif_ifd, gps",
    [
        ({0x9003: "not a date"}, {1: "N", 2: (1.0, 2.0), 3: "E", 4: (1.0, 2.0)}),
        ({0x9003: "2026:13:45 99:99:99"}, {1: "X", 2: (1.0, 0.0, 0.0), 3: "E"}),
        (
            {0x9003: b"\xff\xfe"},
            {1: "N", 2: (91.0, 0.0, 0.0), 3: "E", 4: (0.0, 0.0, 0.0)},
        ),
        (
            {0x9003: 12345},
            {1: "N", 2: (1000.0, 0.0, 0.0), 3: "E", 4: (1.0, 0.0, 0.0)},
        ),
    ],
)
def test_upload_with_malformed_exif_still_succeeds_with_null_metadata(
    signed_in, queue, storage, exif_ifd, gps
):
    response = _upload(
        _exif_jpeg({}, gps=gps, exif_ifd=exif_ifd), "a.jpg", "image/jpeg"
    )
    assert response.status_code == 202
    assert _stored_metadata(storage) == {
        "captured_at": None,
        "latitude": None,
        "longitude": None,
    }
    assert len(queue.jobs) == 1


def test_upload_with_truncated_exif_still_succeeds(signed_in, queue, storage):
    good = _exif_jpeg({}, gps=GPS, exif_ifd=TAKEN)
    # Corrupt the EXIF segment (just after SOI + APP1 header) but keep a valid JPEG.
    broken = good[:14] + b"\x00" * 24 + good[38:]
    assert _upload(broken, "a.jpg", "image/jpeg").status_code == 202
    assert len(storage["metadata"]) == 1
    assert len(queue.jobs) == 1


def test_upload_still_enhances_when_metadata_cannot_be_recorded(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(supabase_api, "record_photo_metadata", lambda *a: False)
    assert _upload(
        _exif_jpeg({}, gps=GPS, exif_ifd=TAKEN), "a.jpg", "image/jpeg"
    ).is_success
    assert len(queue.jobs) == 1


# -- thumbnail of the Original ------------------------------------------------------


def test_upload_stores_and_records_the_original_thumbnail(signed_in, queue, storage):
    response = _upload(_image_bytes("JPEG"), "a.jpg", "image/jpeg")
    assert response.status_code == 202
    photo_id = response.json()["id"]
    path = f"{USER_ID}/{photo_id}_orig_thumb.jpg"
    assert storage["original_thumbnails"] == [(photo_id, path)]
    assert storage["original_thumbnail_paths"] == [(photo_id, path)]


def test_upload_still_enhances_when_the_original_thumbnail_cannot_be_stored(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(supabase_api, "store_original_thumbnail", lambda *a: None)
    assert _upload(_image_bytes()).status_code == 202
    assert storage["original_thumbnail_paths"] == []
    assert len(queue.jobs) == 1


def test_upload_still_enhances_when_the_thumbnail_path_cannot_be_recorded(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(
        supabase_api, "record_original_thumbnail_path", lambda *a: False
    )
    assert _upload(_image_bytes()).status_code == 202
    assert len(queue.jobs) == 1


def test_upload_removes_the_original_thumbnail_when_photo_is_deleted_mid_upload(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(supabase_api, "photo_is_gone", lambda photo_id: True)
    assert _upload(_image_bytes()).status_code == 202
    [(photo_id, thumbnail_path)] = storage["original_thumbnails"]
    assert (
        supabase_api.PROCESSED_IMAGES_BUCKET,
        [thumbnail_path, storage["original_previews"][0][1]],
    ) in storage["deleted_images"]


def test_upload_removes_the_original_thumbnail_when_queue_rejects_job(
    signed_in, storage
):
    failing_queue = FakeQueue(error=RedisConnectionError("redis down"))
    app.dependency_overrides[main.get_queue] = lambda: failing_queue
    try:
        assert _upload(_image_bytes()).status_code == 503
    finally:
        app.dependency_overrides.pop(main.get_queue, None)
    [(_, thumbnail_path)] = storage["original_thumbnails"]
    assert (
        supabase_api.PROCESSED_IMAGES_BUCKET,
        [thumbnail_path, storage["original_previews"][0][1]],
    ) in storage["deleted_images"]


# -- preview of the Original --------------------------------------------------------


def test_upload_stores_and_records_the_original_preview(signed_in, queue, storage):
    response = _upload(_image_bytes("JPEG"), "a.jpg", "image/jpeg")
    assert response.status_code == 202
    photo_id = response.json()["id"]
    path = f"{USER_ID}/{photo_id}_orig_preview.jpg"
    assert storage["original_previews"] == [(photo_id, path)]
    assert storage["original_preview_paths"] == [(photo_id, path)]


def test_upload_still_enhances_when_the_original_preview_cannot_be_stored(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(supabase_api, "store_original_preview", lambda *a: None)
    assert _upload(_image_bytes()).status_code == 202
    assert storage["original_preview_paths"] == []
    assert len(queue.jobs) == 1


def test_upload_still_enhances_when_the_preview_path_cannot_be_recorded(
    signed_in, queue, storage, monkeypatch
):
    monkeypatch.setattr(supabase_api, "record_original_preview_path", lambda *a: False)
    assert _upload(_image_bytes()).status_code == 202
    assert len(queue.jobs) == 1

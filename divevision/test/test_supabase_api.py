import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import httpx
import pytest
import storage3
import supabase

from divevision.src.app import supabase_api


def _postgrest_error(message="boom"):
    return supabase.PostgrestAPIError(
        {"message": message, "code": "500", "hint": None, "details": None}
    )


def _storage_error(message="boom"):
    return storage3.exceptions.StorageApiError(message=message, code="500", status=500)


@pytest.fixture
def mock_client(monkeypatch):
    client = MagicMock()
    monkeypatch.setattr(supabase_api, "get_client", lambda: client)
    return client


@pytest.fixture
def mock_admin_client(monkeypatch):
    client = MagicMock()
    monkeypatch.setattr(supabase_api, "get_admin_client", lambda: client)
    return client


# -- get_user_id -------------------------------------------------------------------


def test_get_user_id_returns_verified_user(mock_client):
    mock_client.auth.get_user.return_value = SimpleNamespace(
        user=SimpleNamespace(id="user-123")
    )
    assert supabase_api.get_user_id("access") == "user-123"
    mock_client.auth.get_user.assert_called_once_with("access")


def test_get_user_id_rejects_invalid_token(mock_client):
    mock_client.auth.get_user.side_effect = supabase.AuthApiError(
        message="invalid JWT", status=401, code="bad_jwt"
    )
    assert supabase_api.get_user_id("forged") is None


def test_get_user_id_handles_missing_user(mock_client):
    mock_client.auth.get_user.return_value = None
    assert supabase_api.get_user_id("access") is None


# -- storage -----------------------------------------------------------------------


def test_upload_image(mock_admin_client):
    assert (
        supabase_api.upload_image(
            b"bytes", supabase_api.IMAGES_BUCKET, "user-123/a.png", "image/png"
        )
        is True
    )
    mock_admin_client.storage.from_.assert_called_with(supabase_api.IMAGES_BUCKET)
    upload = mock_admin_client.storage.from_.return_value.upload
    assert upload.call_args.kwargs == {
        "path": "user-123/a.png",
        "file": b"bytes",
        "file_options": {"content-type": "image/png", "upsert": "false"},
    }


def test_upload_image_upsert(mock_admin_client):
    supabase_api.upload_image(
        b"bytes",
        supabase_api.PROCESSED_IMAGES_BUCKET,
        "user-123/a.png",
        "image/png",
        upsert=True,
    )
    upload = mock_admin_client.storage.from_.return_value.upload
    assert upload.call_args.kwargs["file_options"]["upsert"] == "true"


def test_upload_image_storage_error(mock_admin_client):
    mock_admin_client.storage.from_.return_value.upload.side_effect = _storage_error()
    assert (
        supabase_api.upload_image(
            b"bytes", supabase_api.IMAGES_BUCKET, "user-123/a.png", "image/png"
        )
        is False
    )


def test_download_image(mock_admin_client):
    mock_admin_client.storage.from_.return_value.download.return_value = b"bytes"
    assert (
        supabase_api.download_image(supabase_api.IMAGES_BUCKET, "user-123/a.png")
        == b"bytes"
    )


def test_download_image_storage_error(mock_admin_client):
    mock_admin_client.storage.from_.return_value.download.side_effect = _storage_error()
    assert (
        supabase_api.download_image(supabase_api.IMAGES_BUCKET, "user-123/a.png")
        is None
    )


def test_delete_images_batches_requests(mock_admin_client, monkeypatch):
    monkeypatch.setattr(supabase_api, "_PAGE_SIZE", 2)
    assert supabase_api.delete_images("images", ["a", "b", "c"]) is True
    remove = mock_admin_client.storage.from_.return_value.remove
    assert [c.args[0] for c in remove.call_args_list] == [["a", "b"], ["c"]]


def test_delete_images_noop_for_empty_list(mock_admin_client):
    assert supabase_api.delete_images("images", []) is True
    mock_admin_client.storage.from_.return_value.remove.assert_not_called()


def test_delete_images_storage_error(mock_admin_client):
    mock_admin_client.storage.from_.return_value.remove.side_effect = _storage_error()
    assert supabase_api.delete_images("images", ["a"]) is False


def test_upload_image_timeout(mock_admin_client):
    upload = mock_admin_client.storage.from_.return_value.upload
    upload.side_effect = httpx.ReadTimeout("slow")
    assert (
        supabase_api.upload_image(
            b"bytes", supabase_api.IMAGES_BUCKET, "user-123/a.png", "image/png"
        )
        is False
    )


# -- photos table ------------------------------------------------------------------


def test_reserve_photo(mock_admin_client):
    mock_admin_client.rpc.return_value.execute.return_value = SimpleNamespace(
        data="reserved"
    )
    assert (
        supabase_api.reserve_photo(
            "photo-1", "user-123", "user-123/a.png", "U-Shape", 200, 30
        )
        == "reserved"
    )
    mock_admin_client.rpc.assert_called_once_with(
        "reserve_photo",
        {
            "p_photo_id": "photo-1",
            "p_user_id": "user-123",
            "p_original_path": "user-123/a.png",
            "p_model_name": "U-Shape",
            "p_max_photos": 200,
            "p_max_uploads_per_day": 30,
        },
    )


def test_reserve_photo_failure(mock_admin_client):
    mock_admin_client.rpc.return_value.execute.side_effect = _postgrest_error()
    assert (
        supabase_api.reserve_photo(
            "photo-1", "user-123", "user-123/a.png", "U-Shape", 200, 30
        )
        is None
    )


def test_get_quota_usage(mock_admin_client):
    mock_admin_client.rpc.return_value.execute.return_value = SimpleNamespace(
        data=[{"photos": 4, "uploads_today": 6}]
    )
    assert supabase_api.get_quota_usage("user-123") == {"photos": 4, "uploads_today": 6}
    mock_admin_client.rpc.assert_called_once_with(
        "quota_usage", {"p_user_id": "user-123"}
    )


def test_get_quota_usage_failure(mock_admin_client):
    mock_admin_client.rpc.return_value.execute.side_effect = _postgrest_error()
    assert supabase_api.get_quota_usage("user-123") is None


def test_release_photo(mock_admin_client):
    assert supabase_api.release_photo("photo-1") is True
    mock_admin_client.rpc.assert_called_once_with(
        "release_photo", {"p_photo_id": "photo-1"}
    )


def test_release_photo_failure(mock_admin_client):
    mock_admin_client.rpc.return_value.execute.side_effect = httpx.ConnectError("x")
    assert supabase_api.release_photo("photo-1") is False


@pytest.mark.parametrize(
    "lookup, gone",
    [
        (lambda photo_id: None, True),
        (lambda photo_id: {"id": photo_id}, False),
        (MagicMock(side_effect=supabase_api.PhotoLookupError("photo-1")), False),
    ],
)
def test_photo_is_gone_only_when_confirmed(monkeypatch, lookup, gone):
    monkeypatch.setattr(supabase_api, "find_photo", lookup)
    assert supabase_api.photo_is_gone("photo-1") is gone


def test_get_photo_scoped_to_owner(mock_admin_client):
    query = mock_admin_client.table.return_value.select.return_value.eq.return_value
    query.eq.return_value.execute.return_value = SimpleNamespace(
        data=[{"id": "photo-1"}]
    )

    assert supabase_api.get_photo("photo-1", user_id="user-123") == {"id": "photo-1"}
    query.eq.assert_called_once_with("user_id", "user-123")


def test_get_photo_none_on_postgrest_error(mock_admin_client):
    query = mock_admin_client.table.return_value.select.return_value.eq.return_value
    query.eq.return_value.execute.side_effect = _postgrest_error()
    assert supabase_api.get_photo("photo-1", user_id="user-123") is None


def test_find_photo_unscoped_for_worker(mock_admin_client):
    query = mock_admin_client.table.return_value.select.return_value.eq.return_value
    query.execute.return_value = SimpleNamespace(data=[{"id": "photo-1"}])

    assert supabase_api.find_photo("photo-1") == {"id": "photo-1"}
    query.eq.assert_not_called()


def test_find_photo_not_found(mock_admin_client):
    query = mock_admin_client.table.return_value.select.return_value.eq.return_value
    query.execute.return_value = SimpleNamespace(data=[])
    assert supabase_api.find_photo("photo-1") is None


def test_find_photo_raises_on_postgrest_error(mock_admin_client):
    query = mock_admin_client.table.return_value.select.return_value.eq.return_value
    query.execute.side_effect = _postgrest_error()
    with pytest.raises(supabase_api.PhotoLookupError):
        supabase_api.find_photo("photo-1")


@pytest.mark.parametrize(
    "error",
    [
        httpx.ConnectError("unreachable"),
        httpx.ReadTimeout("timed out"),
        httpx.RemoteProtocolError("disconnected"),
    ],
)
def test_find_photo_raises_on_transport_error(mock_admin_client, error):
    query = mock_admin_client.table.return_value.select.return_value.eq.return_value
    query.execute.side_effect = error
    with pytest.raises(supabase_api.PhotoLookupError):
        supabase_api.find_photo("photo-1")


def _update_call(mock_admin_client, data):
    update = mock_admin_client.table.return_value.update
    update.return_value.eq.return_value.execute.return_value = SimpleNamespace(
        data=data
    )
    return update


def test_mark_photo_processing(mock_admin_client):
    update = _update_call(mock_admin_client, [{"id": "photo-1"}])
    assert supabase_api.mark_photo_processing("photo-1") is True
    update.assert_called_once_with({"status": "processing"})


def test_record_photo_metadata(mock_admin_client):
    update = _update_call(mock_admin_client, [{"id": "photo-1"}])
    metadata = {
        "captured_at": "2026-12-20T14:05:09",
        "latitude": 43.3,
        "longitude": -5.4,
    }
    assert supabase_api.record_photo_metadata("photo-1", metadata) is True
    update.assert_called_once_with(metadata)


def test_mark_photo_completed(mock_admin_client):
    update = _update_call(mock_admin_client, [{"id": "photo-1"}])
    assert supabase_api.mark_photo_completed("photo-1", "user-123/a.png") is True
    update.assert_called_once_with(
        {
            "status": "completed",
            "retry_count": 0,
            "processed_path": "user-123/a.png",
            "thumbnail_path": None,
            "preview_path": None,
        }
    )


def test_mark_photo_completed_records_the_thumbnail_and_preview_paths(
    mock_admin_client,
):
    update = _update_call(mock_admin_client, [{"id": "photo-1"}])
    assert (
        supabase_api.mark_photo_completed(
            "photo-1",
            "user-123/a.jpg",
            "user-123/a_thumb.jpg",
            "user-123/a_preview.jpg",
        )
        is True
    )
    update.assert_called_once_with(
        {
            "status": "completed",
            "retry_count": 0,
            "processed_path": "user-123/a.jpg",
            "thumbnail_path": "user-123/a_thumb.jpg",
            "preview_path": "user-123/a_preview.jpg",
        }
    )


@pytest.mark.parametrize("original", ["user-123/a.jpg", "user-123/a.png"])
def test_thumbnails_are_stored_next_to_the_enhanced_image(original):
    assert supabase_api.thumbnail_path_for(original) == "user-123/a_thumb.jpg"


def test_mark_photo_completed_false_when_row_gone(mock_admin_client):
    _update_call(mock_admin_client, [])
    assert supabase_api.mark_photo_completed("photo-1", "user-123/a.png") is False


def test_mark_photo_failed(mock_admin_client):
    update = _update_call(mock_admin_client, [{"id": "photo-1"}])
    assert supabase_api.mark_photo_failed("photo-1") is True
    update.assert_called_once_with(
        {"status": "failed", "failure_reason": "internal_error"}
    )


def test_mark_photo_failed_records_the_reason(mock_admin_client):
    update = _update_call(mock_admin_client, [{"id": "photo-1"}])
    assert supabase_api.mark_photo_failed("photo-1", "unreadable_image") is True
    update.assert_called_once_with(
        {"status": "failed", "failure_reason": "unreadable_image"}
    )


def test_record_photo_retry(mock_admin_client):
    update = _update_call(mock_admin_client, [{"id": "photo-1"}])
    assert supabase_api.record_photo_retry("photo-1", 2) is True
    update.assert_called_once_with({"retry_count": 2})


def test_mark_photo_failed_postgrest_error(mock_admin_client):
    update = mock_admin_client.table.return_value.update
    update.return_value.eq.return_value.execute.side_effect = _postgrest_error()
    assert supabase_api.mark_photo_failed("photo-1") is False


def test_mark_photo_failed_transport_error(mock_admin_client):
    update = mock_admin_client.table.return_value.update
    update.return_value.eq.return_value.execute.side_effect = httpx.ConnectError("down")
    assert supabase_api.mark_photo_failed("photo-1") is False


@pytest.mark.parametrize("original", ["user-123/a.jpg", "user-123/a.png"])
def test_enhanced_images_are_stored_as_jpg(original):
    assert supabase_api.processed_path_for(original) == "user-123/a.jpg"


# The row's `processed_path` is a PNG here: Photos enhanced before JPEG output.
def test_delete_photo_removes_objects_and_row(mock_admin_client, monkeypatch):
    monkeypatch.setattr(
        supabase_api,
        "get_photo",
        lambda photo_id, user_id: {
            "id": photo_id,
            "original_path": "user-123/a.jpg",
            "processed_path": "user-123/a.png",
            "thumbnail_path": "user-123/a_thumb.jpg",
        },
    )
    calls = []
    monkeypatch.setattr(
        supabase_api,
        "delete_photo_row",
        lambda photo_id: calls.append(("row", photo_id)) or True,
    )
    monkeypatch.setattr(
        supabase_api,
        "delete_images",
        lambda bucket, paths: calls.append((bucket, paths)) or True,
    )

    assert supabase_api.delete_photo("photo-1", "user-123") is True

    assert calls == [
        ("row", "photo-1"),
        (supabase_api.IMAGES_BUCKET, ["user-123/a.jpg"]),
        (
            supabase_api.PROCESSED_IMAGES_BUCKET,
            [
                "user-123/a.jpg",
                "user-123/a.png",
                "user-123/a_orig_preview.jpg",
                "user-123/a_orig_thumb.jpg",
                "user-123/a_preview.jpg",
                "user-123/a_thumb.jpg",
            ],
        ),
    ]


def test_delete_photo_keeps_objects_when_row_delete_fails(monkeypatch):
    monkeypatch.setattr(
        supabase_api,
        "get_photo",
        lambda photo_id, user_id: {
            "id": photo_id,
            "original_path": "user-123/a.jpg",
            "processed_path": "user-123/a.png",
        },
    )
    monkeypatch.setattr(supabase_api, "delete_photo_row", lambda photo_id: False)
    deleted = []
    monkeypatch.setattr(
        supabase_api,
        "delete_images",
        lambda bucket, paths: deleted.append((bucket, paths)) or True,
    )

    assert supabase_api.delete_photo("photo-1", "user-123") is False
    assert deleted == []


def test_delete_photo_removes_enhanced_image_without_processed_path(
    mock_admin_client, monkeypatch
):
    monkeypatch.setattr(
        supabase_api,
        "get_photo",
        lambda photo_id, user_id: {
            "id": photo_id,
            "original_path": "user-123/a.jpg",
            "processed_path": None,
        },
    )
    deleted = []
    monkeypatch.setattr(
        supabase_api,
        "delete_images",
        lambda bucket, paths: deleted.append((bucket, paths)) or True,
    )

    assert supabase_api.delete_photo("photo-1", "user-123") is True

    assert deleted == [
        (supabase_api.IMAGES_BUCKET, ["user-123/a.jpg"]),
        (
            supabase_api.PROCESSED_IMAGES_BUCKET,
            [
                "user-123/a.jpg",
                "user-123/a_orig_preview.jpg",
                "user-123/a_orig_thumb.jpg",
                "user-123/a_preview.jpg",
                "user-123/a_thumb.jpg",
            ],
        ),
    ]


def test_delete_photo_checks_owner(mock_admin_client, monkeypatch):
    seen = []
    monkeypatch.setattr(
        supabase_api,
        "get_photo",
        lambda photo_id, user_id: seen.append(user_id),
    )
    assert supabase_api.delete_photo("photo-1", "user-b") is False
    assert seen == ["user-b"]
    mock_admin_client.table.return_value.delete.assert_not_called()


# -- delete_account ----------------------------------------------------------------


def test_delete_account_removes_photos_and_auth_user(mock_admin_client, monkeypatch):
    monkeypatch.setattr(supabase_api, "_PAGE_SIZE", 2)
    query = (
        mock_admin_client.table.return_value.select.return_value.eq.return_value.order.return_value
    )
    query.range.return_value.execute.side_effect = [
        SimpleNamespace(
            data=[
                {"original_path": "user-123/a.jpg", "processed_path": "user-123/a.png"},
                {"original_path": "user-123/b.jpg", "processed_path": None},
            ]
        ),
        SimpleNamespace(
            data=[{"original_path": "user-123/c.png", "processed_path": None}]
        ),
    ]
    calls = []
    mock_admin_client.auth.admin.delete_user.side_effect = lambda user_id: calls.append(
        ("user", user_id)
    )
    monkeypatch.setattr(
        supabase_api,
        "delete_images",
        lambda bucket, paths: calls.append((bucket, paths)) or True,
    )

    assert supabase_api.delete_account("user-123") is True

    eq = mock_admin_client.table.return_value.select.return_value.eq
    assert {c.args for c in eq.call_args_list} == {("user_id", "user-123")}
    assert [c.args for c in query.range.call_args_list] == [(0, 1), (2, 3)]
    assert calls == [
        ("user", "user-123"),
        (
            supabase_api.IMAGES_BUCKET,
            ["user-123/a.jpg", "user-123/b.jpg", "user-123/c.png"],
        ),
        (
            supabase_api.PROCESSED_IMAGES_BUCKET,
            [
                "user-123/a.jpg",
                "user-123/a.png",
                "user-123/a_orig_preview.jpg",
                "user-123/a_orig_thumb.jpg",
                "user-123/a_preview.jpg",
                "user-123/a_thumb.jpg",
                "user-123/b.jpg",
                "user-123/b_orig_preview.jpg",
                "user-123/b_orig_thumb.jpg",
                "user-123/b_preview.jpg",
                "user-123/b_thumb.jpg",
                "user-123/c.jpg",
                "user-123/c_orig_preview.jpg",
                "user-123/c_orig_thumb.jpg",
                "user-123/c_preview.jpg",
                "user-123/c_thumb.jpg",
            ],
        ),
    ]


def test_delete_account_aborts_when_photos_unreadable(mock_admin_client):
    query = (
        mock_admin_client.table.return_value.select.return_value.eq.return_value.order.return_value
    )
    query.range.return_value.execute.side_effect = _postgrest_error()
    assert supabase_api.delete_account("user-123") is False
    mock_admin_client.auth.admin.delete_user.assert_not_called()


def test_delete_account_admin_delete_failure(mock_admin_client, monkeypatch):
    query = (
        mock_admin_client.table.return_value.select.return_value.eq.return_value.order.return_value
    )
    query.range.return_value.execute.return_value = SimpleNamespace(
        data=[{"original_path": "user-123/a.jpg", "processed_path": None}]
    )
    mock_admin_client.auth.admin.delete_user.side_effect = supabase.AuthApiError(
        message="boom", status=500, code=None
    )
    deleted = []
    monkeypatch.setattr(
        supabase_api,
        "delete_images",
        lambda bucket, paths: deleted.append((bucket, paths)) or True,
    )
    assert supabase_api.delete_account("user-123") is False
    assert deleted == []


# -- leaderboard -------------------------------------------------------------------


def test_insert_leaderboard_entry_success(mock_admin_client):
    assert supabase_api.insert_leaderboard_entry("U-Shape", "UIEB", "ssim", 0.9) is True
    mock_admin_client.table.assert_called_with("leaderboard")
    mock_admin_client.table.return_value.insert.assert_called_once_with(
        {
            "model_name": "U-Shape",
            "dataset_name": "UIEB",
            "metric_name": "ssim",
            "score": 0.9,
        }
    )


def test_insert_leaderboard_entry_failure(mock_admin_client):
    mock_admin_client.table.return_value.insert.return_value.execute.side_effect = (
        _postgrest_error()
    )
    assert (
        supabase_api.insert_leaderboard_entry("U-Shape", "UIEB", "ssim", 0.9) is False
    )


# -- sweeping ----------------------------------------------------------------------


def test_find_unfinished_photo_ids_filters_by_status_and_age(mock_admin_client):
    query = mock_admin_client.table.return_value.select.return_value
    filtered = query.in_.return_value.lt.return_value.order.return_value
    filtered.range.return_value.execute.return_value = SimpleNamespace(
        data=[{"id": "photo-1"}]
    )
    cutoff = datetime(2026, 1, 1, tzinfo=timezone.utc)

    assert supabase_api.find_unfinished_photo_ids(cutoff) == ["photo-1"]
    query.in_.assert_called_once_with("status", ["pending", "processing"])
    query.in_.return_value.lt.assert_called_once_with("created_at", cutoff.isoformat())


def test_find_unfinished_photo_ids_returns_nothing_on_error(mock_admin_client):
    mock_admin_client.table.side_effect = _postgrest_error()
    assert supabase_api.find_unfinished_photo_ids(datetime.now(timezone.utc)) == []


@pytest.mark.parametrize("data, expected", [([{"id": "photo-1"}], True), ([], False)])
def test_fail_unfinished_photo_only_updates_unfinished_rows(
    mock_admin_client, data, expected
):
    update = mock_admin_client.table.return_value.update
    filtered = update.return_value.eq.return_value.in_
    filtered.return_value.execute.return_value = SimpleNamespace(data=data)

    assert supabase_api.fail_unfinished_photo("photo-1") is expected
    update.assert_called_once_with(
        {"status": "failed", "failure_reason": "internal_error"}
    )
    filtered.assert_called_once_with("status", ["pending", "processing"])


def test_fail_unfinished_photo_handles_error(mock_admin_client):
    mock_admin_client.table.side_effect = _postgrest_error()
    assert supabase_api.fail_unfinished_photo("photo-1") is False


# -- ping --------------------------------------------------------------------------


@pytest.mark.parametrize("status", [200, 503])
def test_ping_checks_auth_health(monkeypatch, status):
    requests = []

    def handler(request):
        requests.append(request)
        return httpx.Response(status)

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda: real_client(transport=httpx.MockTransport(handler)),
    )
    monkeypatch.setattr(supabase_api, "SUPABASE_URL", "http://supabase.test")
    monkeypatch.setattr(supabase_api, "SUPABASE_KEY", "anon-key")

    if status == 200:
        asyncio.run(supabase_api.ping())
    else:
        with pytest.raises(httpx.HTTPStatusError):
            asyncio.run(supabase_api.ping())
    assert str(requests[0].url) == "http://supabase.test/auth/v1/health"
    assert requests[0].headers["apikey"] == "anon-key"


# -- thumbnail backfill queries ----------------------------------------------------


def test_find_photos_missing_thumbnail_asks_for_completed_photos_without_one(
    mock_admin_client,
):
    query = mock_admin_client.table.return_value.select.return_value
    query = query.eq.return_value.is_.return_value.not_.is_.return_value
    query.order.return_value.limit.return_value.gt.return_value.execute.return_value = (
        SimpleNamespace(data=[{"id": "b"}])
    )

    assert supabase_api.find_photos_missing_thumbnail("a", 10) == [{"id": "b"}]
    mock_admin_client.table.assert_called_with("photos")
    mock_admin_client.table.return_value.select.return_value.eq.assert_called_with(
        "status", "completed"
    )
    query.order.return_value.limit.assert_called_with(10)
    query.order.return_value.limit.return_value.gt.assert_called_with("id", "a")


def test_find_photos_missing_thumbnail_raises_when_the_query_fails(mock_admin_client):
    query = mock_admin_client.table.return_value.select.return_value
    query = query.eq.return_value.is_.return_value.not_.is_.return_value
    query.order.return_value.limit.return_value.execute.side_effect = _postgrest_error()

    with pytest.raises(supabase_api.PhotoLookupError):
        supabase_api.find_photos_missing_thumbnail(None, 10)


def test_set_thumbnail_path_only_fills_an_empty_one(mock_admin_client):
    update = mock_admin_client.table.return_value.update
    chain = update.return_value.eq.return_value.eq.return_value.is_.return_value
    chain.execute.return_value = SimpleNamespace(data=[{"id": "photo-1"}])

    assert supabase_api.set_thumbnail_path("photo-1", "user-123/a_thumb.jpg") is True
    update.assert_called_once_with({"thumbnail_path": "user-123/a_thumb.jpg"})
    chain.execute.assert_called_once()


def test_set_thumbnail_path_is_false_when_nothing_matched_or_it_errors(
    mock_admin_client,
):
    chain = mock_admin_client.table.return_value.update.return_value
    chain = chain.eq.return_value.eq.return_value.is_.return_value
    chain.execute.return_value = SimpleNamespace(data=[])
    assert supabase_api.set_thumbnail_path("photo-1", "p") is False

    chain.execute.side_effect = _postgrest_error()
    assert supabase_api.set_thumbnail_path("photo-1", "p") is False

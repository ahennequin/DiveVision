"""The sweep's Supabase queries, run against a real (local) Supabase stack.

Same setup as `test_rls_integration.py` (see its docstring); skipped unless
SUPABASE_TEST_* points at a local `supabase start` stack.
"""

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from divevision.src.app import supabase_api
from divevision.test.test_rls_integration import (
    BUCKETS,
    _admin,
    _new_user,
    _png,
    pytestmark,  # noqa: F401  (same integration marker and skip condition)
)

CUTOFF = datetime(2026, 1, 1, tzinfo=timezone.utc)


@pytest.fixture
def admin(monkeypatch):
    client = _admin()
    monkeypatch.setattr(supabase_api, "get_admin_client", lambda: client)
    return client


@pytest.fixture
def user(admin):
    user_id, _ = _new_user(admin)
    yield user_id
    admin.auth.admin.delete_user(user_id)  # cascades to photos rows


def _photo(admin, user_id: str, status: str, created_at: datetime) -> str:
    photo_id = str(uuid.uuid4())
    admin.table("photos").insert(
        {
            "id": photo_id,
            "user_id": user_id,
            "original_path": f"{user_id}/{photo_id}.png",
            "status": status,
            "model_name": "U-Shape",
            "created_at": created_at.isoformat(),
        }
    ).execute()
    return photo_id


def _status(admin, photo_id: str) -> str:
    return (
        admin.table("photos")
        .select("status")
        .eq("id", photo_id)
        .execute()
        .data[0]["status"]
    )


def test_find_unfinished_photo_ids_returns_only_old_pending_and_processing(admin, user):
    old = CUTOFF - timedelta(seconds=1)
    new = CUTOFF + timedelta(seconds=1)
    expected = {
        _photo(admin, user, "pending", old),
        _photo(admin, user, "processing", old),
    }
    others = {
        _photo(admin, user, "completed", old),
        _photo(admin, user, "failed", old),
        _photo(admin, user, "pending", new),
        _photo(admin, user, "processing", new),
        # Exactly at the cutoff is not "older than" it.
        _photo(admin, user, "pending", CUTOFF),
    }

    found = set(supabase_api.find_unfinished_photo_ids(CUTOFF))

    assert found & (expected | others) == expected


def test_find_unfinished_photo_ids_reads_every_page(admin, user, monkeypatch):
    monkeypatch.setattr(supabase_api, "_PAGE_SIZE", 2)
    old = CUTOFF - timedelta(days=1)
    expected = {_photo(admin, user, "pending", old) for _ in range(5)}

    assert expected <= set(supabase_api.find_unfinished_photo_ids(CUTOFF))


@pytest.mark.parametrize("status", ["pending", "processing"])
def test_fail_unfinished_photo_fails_an_unfinished_photo(admin, user, status):
    photo_id = _photo(admin, user, status, CUTOFF)

    assert supabase_api.fail_unfinished_photo(photo_id) is True
    assert _status(admin, photo_id) == "failed"


def test_fail_unfinished_photo_leaves_a_completed_photo_alone(admin, user):
    photo_id = _photo(admin, user, "completed", CUTOFF)

    assert supabase_api.fail_unfinished_photo(photo_id) is False
    assert _status(admin, photo_id) == "completed"


def test_fail_unfinished_photo_reports_a_missing_photo(admin):
    assert supabase_api.fail_unfinished_photo(str(uuid.uuid4())) is False


def test_delete_orphaned_folders_erases_only_deleted_users_objects(admin):
    live, _ = _new_user(admin)
    deleted, _ = _new_user(admin)
    paths = {user_id: f"{user_id}/{uuid.uuid4()}.png" for user_id in (live, deleted)}
    try:
        for bucket in BUCKETS:
            for path in paths.values():
                admin.storage.from_(bucket).upload(
                    path=path, file=_png(), file_options={"content-type": "image/png"}
                )
        admin.auth.admin.delete_user(deleted)

        supabase_api.delete_orphaned_folders()

        for bucket in BUCKETS:
            assert admin.storage.from_(bucket).list(deleted) == []
            names = [entry["name"] for entry in admin.storage.from_(bucket).list(live)]
            assert paths[live].split("/", 1)[1] in names
    finally:
        for bucket in BUCKETS:
            admin.storage.from_(bucket).remove(list(paths.values()))
        admin.auth.admin.delete_user(live)


# -- thumbnail backfill (migration 20261217090000) -----------------------------------


def test_backfill_thumbnails_against_the_real_schema(admin, user):
    """The `thumbnail_path` column exists, and the backfill fills it and storage."""
    from divevision.src.app import backfill_thumbnails

    uploaded = []

    def completed(thumbnail_path=None):
        photo_id = str(uuid.uuid4())
        processed = f"{user}/{photo_id}.jpg"
        admin.table("photos").insert(
            {
                "id": photo_id,
                "user_id": user,
                "original_path": f"{user}/{photo_id}.png",
                "status": "completed",
                "processed_path": processed,
                "thumbnail_path": thumbnail_path,
                "model_name": "U-Shape",
            }
        ).execute()
        uploaded.append(processed)
        admin.storage.from_("processedimages").upload(
            path=processed,
            file=_png(),
            file_options={"content-type": "image/jpeg"},
        )
        return photo_id

    def thumbnail_path(photo_id):
        return (
            admin.table("photos")
            .select("thumbnail_path")
            .eq("id", photo_id)
            .execute()
            .data[0]["thumbnail_path"]
        )

    try:
        todo = completed()
        done = completed(thumbnail_path="already.jpg")
        other = _photo(admin, user, "pending", CUTOFF)

        dry = backfill_thumbnails.run(dry_run=True)
        assert dry.found >= 1 and thumbnail_path(todo) is None

        counts = backfill_thumbnails.run()
        assert counts.failed == 0 and counts.done >= 1
        assert thumbnail_path(todo) == f"{user}/{todo}_thumb.jpg"
        assert thumbnail_path(done) == "already.jpg"
        assert thumbnail_path(other) is None
        names = [e["name"] for e in admin.storage.from_("processedimages").list(user)]
        assert f"{todo}_thumb.jpg" in names

        assert backfill_thumbnails.run().found == 0  # idempotent
    finally:
        admin.storage.from_("processedimages").remove(
            uploaded + [p.replace(".jpg", "_thumb.jpg") for p in uploaded]
        )

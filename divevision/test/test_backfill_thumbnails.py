import io

import pytest
from PIL import Image

from divevision.src.app import backfill_thumbnails, supabase_api

BUCKET = supabase_api.PROCESSED_IMAGES_BUCKET


def _jpeg(size=(1024, 768)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size).save(buffer, "JPEG")
    return buffer.getvalue()


def _row(n, status="completed", thumbnail_path=None, processed=True):
    return {
        "id": f"{n:08d}-0000-0000-0000-000000000000",
        "status": status,
        "original_path": f"user/{n}.png",
        "processed_path": f"user/{n}.jpg" if processed else None,
        "thumbnail_path": thumbnail_path,
    }


@pytest.fixture
def store(monkeypatch):
    """An in-memory `photos` table + storage, patched over supabase_api."""
    state = {"rows": {}, "objects": {}, "fail_download": set()}

    def add(*rows):
        for row in rows:
            state["rows"][row["id"]] = row
            if row["processed_path"]:
                state["objects"][(BUCKET, row["processed_path"])] = _jpeg()

    def missing(after_id, limit):
        rows = sorted(state["rows"].values(), key=lambda r: r["id"])
        return [
            {k: r[k] for k in ("id", "original_path", "processed_path")}
            for r in rows
            if r["status"] == "completed"
            and r["thumbnail_path"] is None
            and r["processed_path"]
            and (after_id is None or r["id"] > after_id)
        ][:limit]

    def download(bucket, path):
        if path in state["fail_download"]:
            return None
        return state["objects"].get((bucket, path))

    def upload(file, bucket, path, content_type, upsert=False):
        state["objects"][(bucket, path)] = file
        return True

    def set_path(photo_id, path):
        row = state["rows"].get(photo_id)
        if row is None or row["thumbnail_path"] is not None:
            return False
        row["thumbnail_path"] = path
        return True

    def delete(bucket, paths):
        for path in paths:
            state["objects"].pop((bucket, path), None)
        return True

    state["add"] = add
    monkeypatch.setattr(supabase_api, "find_photos_missing_thumbnail", missing)
    monkeypatch.setattr(supabase_api, "download_image", download)
    monkeypatch.setattr(supabase_api, "upload_image", upload)
    monkeypatch.setattr(supabase_api, "set_thumbnail_path", set_path)
    monkeypatch.setattr(supabase_api, "delete_images", delete)
    monkeypatch.setattr(
        supabase_api, "find_photo", lambda photo_id: state["rows"].get(photo_id)
    )
    return state


def test_backfill_gives_a_completed_photo_its_thumbnail(store):
    row = _row(1)
    store["add"](row)

    counts = backfill_thumbnails.run()

    assert (counts.found, counts.done, counts.failed) == (1, 1, 0)
    assert row["thumbnail_path"] == "user/1_thumb.jpg"
    thumbnail = Image.open(io.BytesIO(store["objects"][(BUCKET, "user/1_thumb.jpg")]))
    assert thumbnail.format == "JPEG"
    assert max(thumbnail.size) == 512


def test_backfill_uses_the_workers_thumbnail_code(store, monkeypatch):
    store["add"](_row(1))
    monkeypatch.setattr(supabase_api, "make_thumbnail", lambda enhanced: b"thumb")

    backfill_thumbnails.run()

    assert store["objects"][(BUCKET, "user/1_thumb.jpg")] == b"thumb"


def test_backfill_leaves_other_photos_alone(store):
    done = _row(1, thumbnail_path="user/1_thumb.jpg")
    pending = _row(2, status="pending", processed=False)
    failed = _row(3, status="failed", processed=False)
    store["add"](done, pending, failed)

    counts = backfill_thumbnails.run()

    assert counts.found == 0
    assert (BUCKET, "user/1_thumb.jpg") not in store["objects"]
    assert pending["thumbnail_path"] is None and failed["thumbnail_path"] is None


def test_backfill_is_idempotent(store):
    store["add"](_row(1), _row(2))

    first = backfill_thumbnails.run()
    second = backfill_thumbnails.run()

    assert first.done == 2
    assert (second.found, second.done) == (0, 0)


def test_dry_run_reports_counts_and_changes_nothing(store):
    rows = [_row(n) for n in range(1, 4)]
    store["add"](*rows)
    before = dict(store["objects"])

    counts = backfill_thumbnails.run(dry_run=True)

    assert (counts.found, counts.done, counts.failed) == (3, 0, 0)
    assert all(r["thumbnail_path"] is None for r in rows)
    assert store["objects"] == before


def test_a_failing_photo_is_logged_and_does_not_stop_the_run(store, caplog):
    first, bad, last = _row(1), _row(2), _row(3)
    store["add"](first, bad, last)
    store["fail_download"].add(bad["processed_path"])

    counts = backfill_thumbnails.run()

    assert (counts.found, counts.done, counts.failed) == (3, 2, 1)
    assert bad["thumbnail_path"] is None
    assert first["thumbnail_path"] and last["thumbnail_path"]
    assert bad["id"] in caplog.text


def test_an_unexpected_error_on_one_photo_does_not_stop_the_run(store, monkeypatch):
    first, bad = _row(1), _row(2)
    store["add"](first, bad)
    real = supabase_api.set_thumbnail_path

    def explode(photo_id, path):
        if photo_id == first["id"]:
            raise RuntimeError("boom")
        return real(photo_id, path)

    monkeypatch.setattr(supabase_api, "set_thumbnail_path", explode)

    counts = backfill_thumbnails.run()

    assert (counts.done, counts.failed) == (1, 1)
    assert bad["thumbnail_path"]


def test_a_failed_photo_is_retried_by_the_next_run(store):
    bad = _row(1)
    store["add"](bad)
    store["fail_download"].add(bad["processed_path"])
    assert backfill_thumbnails.run().failed == 1

    store["fail_download"].clear()
    counts = backfill_thumbnails.run()

    assert (counts.done, counts.failed) == (1, 0)
    assert bad["thumbnail_path"]


def test_backfill_reads_every_page(store, monkeypatch):
    monkeypatch.setattr(backfill_thumbnails, "PAGE_SIZE", 2)
    rows = [_row(n) for n in range(1, 6)]
    store["add"](*rows)
    # One photo that can never succeed must not make the paging loop.
    store["fail_download"].add(rows[1]["processed_path"])

    counts = backfill_thumbnails.run()

    assert (counts.found, counts.done, counts.failed) == (5, 4, 1)


def test_a_photo_deleted_mid_run_leaves_no_orphan_thumbnail(store, monkeypatch):
    row = _row(1)
    store["add"](row)

    def delete_row(photo_id, path):
        store["rows"].pop(photo_id)
        return False

    monkeypatch.setattr(supabase_api, "set_thumbnail_path", delete_row)

    counts = backfill_thumbnails.run()

    assert counts.failed == 0
    assert (BUCKET, "user/1_thumb.jpg") not in store["objects"]


def test_main_exit_code_reflects_failures(store):
    bad = _row(1)
    store["add"](bad)
    store["fail_download"].add(bad["processed_path"])

    assert backfill_thumbnails.main(["prog", "--dry-run"]) == 0
    assert backfill_thumbnails.main(["prog"]) == 1
    store["fail_download"].clear()
    assert backfill_thumbnails.main(["prog"]) == 0


def test_main_reports_a_listing_failure(monkeypatch):
    def broken(after_id, limit):
        raise supabase_api.PhotoLookupError("")

    monkeypatch.setattr(supabase_api, "find_photos_missing_thumbnail", broken)

    assert backfill_thumbnails.main(["prog"]) == 2

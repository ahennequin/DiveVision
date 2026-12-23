"""The upload quota of `POST /photos/`, against a real (local) Supabase stack.

The limits are enforced by `reserve_photo` in the database, so only a real one
can show they hold. Run like test_rls_integration.py (see its docstring).
"""

import io
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
import supabase
from fastapi.testclient import TestClient
from PIL import Image

from divevision.src.app import main, supabase_api

URL = os.environ.get("SUPABASE_TEST_URL", "")
ANON_KEY = os.environ.get("SUPABASE_TEST_ANON_KEY", "")
SERVICE_ROLE_KEY = os.environ.get("SUPABASE_TEST_SERVICE_ROLE_KEY", "")

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(
        not (URL and ANON_KEY and SERVICE_ROLE_KEY),
        reason="needs a local Supabase stack (set SUPABASE_TEST_URL, "
        "SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_ROLE_KEY)",
    ),
]

PASSWORD = "integration-test-password"
client = TestClient(main.app)


class FakeQueue:
    async def enqueue_job(self, function, *args, _job_id=None):
        pass


def _png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4)).save(buffer, "PNG")
    return buffer.getvalue()


@pytest.fixture
def user(monkeypatch):
    """A signed-in user, with the API pointed at the test stack."""
    monkeypatch.setattr(supabase_api, "SUPABASE_URL", URL)
    monkeypatch.setattr(supabase_api, "SUPABASE_KEY", ANON_KEY)
    monkeypatch.setattr(supabase_api, "SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE_KEY)
    main.app.dependency_overrides[main.get_queue] = lambda: FakeQueue()

    admin = supabase.create_client(URL, SERVICE_ROLE_KEY)
    email = f"quota-{uuid.uuid4().hex[:12]}@example.com"
    user_id = admin.auth.admin.create_user(
        {"email": email, "password": PASSWORD, "email_confirm": True}
    ).user.id
    signed_in = supabase.create_client(URL, ANON_KEY)
    session = signed_in.auth.sign_in_with_password(
        {"email": email, "password": PASSWORD}
    ).session

    yield {
        "id": user_id,
        "admin": admin,
        "client": signed_in,
        "headers": {"Authorization": f"Bearer {session.access_token}"},
    }

    main.app.dependency_overrides.pop(main.get_queue, None)
    supabase_api.delete_account(user_id)


def _limits(monkeypatch, photos, per_day):
    monkeypatch.setattr(main, "MAX_PHOTOS_PER_USER", photos)
    monkeypatch.setattr(main, "MAX_UPLOADS_PER_DAY", per_day)


def _upload(user):
    return client.post(
        "/photos/",
        files={"file": ("a.png", _png(), "image/png")},
        headers=user["headers"],
    )


def _delete(user, photo_id):
    response = client.delete(f"/photos/{photo_id}/", headers=user["headers"])
    assert response.status_code == 204


def _stored(user) -> tuple[int, int]:
    """(rows, Original objects) the user has."""
    rows = user["admin"].table("photos").select("id").eq("user_id", user["id"])
    objects = user["admin"].storage.from_(supabase_api.IMAGES_BUCKET).list(user["id"])
    return len(rows.execute().data), len(objects)


def _quota(user) -> dict:
    response = client.get("/quota/", headers=user["headers"])
    assert response.status_code == 200
    return response.json()


def test_quota_route_matches_what_uploads_enforce(user, monkeypatch):
    _limits(monkeypatch, photos=3, per_day=2)
    assert _quota(user) | {"resets_at": None} == {
        "photos_stored": 0,
        "photos_limit": 3,
        "uploads_today": 0,
        "uploads_limit": 2,
        "resets_at": None,
    }

    first = _upload(user).json()["id"]
    assert _upload(user).status_code == 202
    usage = _quota(user)
    assert (usage["photos_stored"], usage["uploads_today"]) == (2, 2)
    # At the daily limit per the route, the upload is refused as such.
    assert _upload(user).json()["code"] == "daily_upload_limit_reached"

    # Deleting frees stored room but not the day's upload.
    _delete(user, first)
    usage = _quota(user)
    assert (usage["photos_stored"], usage["uploads_today"]) == (1, 2)
    assert _upload(user).json()["code"] == "daily_upload_limit_reached"

    # Reset time agrees with the Retry-After of that refusal.
    resets_at = datetime.fromisoformat(usage["resets_at"])
    retry_after = int(_upload(user).headers["retry-after"])
    remaining = (resets_at - datetime.now(timezone.utc)).total_seconds()
    assert abs(remaining - retry_after) <= 5


def test_quota_route_reports_the_total_cap(user, monkeypatch):
    _limits(monkeypatch, photos=1, per_day=10)
    assert _upload(user).status_code == 202
    usage = _quota(user)
    assert (usage["photos_stored"], usage["photos_limit"]) == (1, 1)
    assert _upload(user).json()["code"] == "photo_limit_reached"


def test_uploads_under_both_limits_are_accepted(user, monkeypatch):
    _limits(monkeypatch, photos=3, per_day=3)
    assert [_upload(user).status_code for _ in range(2)] == [202, 202]
    assert _stored(user) == (2, 2)


def test_daily_limit_rejects_and_stores_nothing(user, monkeypatch):
    _limits(monkeypatch, photos=10, per_day=2)
    assert [_upload(user).status_code for _ in range(2)] == [202, 202]

    response = _upload(user)

    assert response.status_code == 429
    assert response.json()["code"] == "daily_upload_limit_reached"
    assert _stored(user) == (2, 2)


def test_deleting_a_photo_does_not_give_the_daily_upload_back(user, monkeypatch):
    _limits(monkeypatch, photos=10, per_day=1)
    _delete(user, _upload(user).json()["id"])

    assert _upload(user).json()["code"] == "daily_upload_limit_reached"


def test_daily_limit_starts_again_the_next_day(user, monkeypatch):
    _limits(monkeypatch, photos=10, per_day=1)
    assert _upload(user).status_code == 202
    yesterday = datetime.now(timezone.utc).date() - timedelta(days=1)
    user["admin"].table("upload_counts").update({"day": yesterday.isoformat()}).eq(
        "user_id", user["id"]
    ).execute()

    assert _upload(user).status_code == 202


def test_total_cap_rejects_and_deleting_a_photo_frees_it(user, monkeypatch):
    _limits(monkeypatch, photos=2, per_day=10)
    first = _upload(user).json()["id"]
    assert _upload(user).status_code == 202

    response = _upload(user)
    assert response.status_code == 429
    assert response.json()["code"] == "photo_limit_reached"
    assert _stored(user) == (2, 2)

    _delete(user, first)
    assert _upload(user).status_code == 202
    assert _stored(user) == (2, 2)


@pytest.mark.parametrize("limits", [(3, 100), (100, 3)])
def test_concurrent_uploads_cannot_exceed_a_limit(user, monkeypatch, limits):
    _limits(monkeypatch, *limits)

    with ThreadPoolExecutor(max_workers=12) as pool:
        statuses = list(pool.map(lambda _: _upload(user).status_code, range(12)))

    assert sorted(statuses) == [202] * 3 + [429] * 9
    assert _stored(user) == (3, 3)


def test_failed_upload_gives_the_daily_upload_back(user, monkeypatch):
    _limits(monkeypatch, photos=10, per_day=1)
    with monkeypatch.context() as broken:
        broken.setattr(supabase_api, "upload_image", lambda *a: False)
        assert _upload(user).status_code == 502
    assert _stored(user) == (0, 0)

    assert _upload(user).status_code == 202


def test_clients_cannot_reach_the_quota(user):
    reserve = {
        "p_photo_id": str(uuid.uuid4()),
        "p_user_id": user["id"],
        "p_original_path": f"{user['id']}/x.png",
        "p_model_name": "U-Shape",
        "p_max_photos": 1000,
        "p_max_uploads_per_day": 1000,
    }
    for call in (
        lambda c: c.rpc("reserve_photo", reserve),
        lambda c: c.rpc("release_photo", {"p_photo_id": str(uuid.uuid4())}),
        lambda c: c.rpc("quota_usage", {"p_user_id": user["id"]}),
        lambda c: c.table("upload_counts").select("*"),
        lambda c: c.table("upload_counts").delete().eq("user_id", user["id"]),
    ):
        for caller in (user["client"], supabase.create_client(URL, ANON_KEY)):
            with pytest.raises(supabase.PostgrestAPIError, match="42501"):
                call(caller).execute()

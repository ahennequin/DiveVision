import logging
import os
import uuid
from datetime import datetime

import httpx
import storage3
import supabase
from dotenv import load_dotenv

from divevision.src.app.enhancement import (
    ENHANCED_CONTENT_TYPE,
    ENHANCED_EXTENSION,
    make_original_preview,
    make_original_thumbnail,
    make_preview,
    make_thumbnail,
)

logger = logging.getLogger(__name__)

load_dotenv()

SUPABASE_URL: str = os.environ.get("SUPABASE_URL", "")
SUPABASE_KEY: str = os.environ.get("SUPABASE_KEY", "")
SUPABASE_SERVICE_ROLE_KEY: str = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

IMAGES_BUCKET = "images"
PROCESSED_IMAGES_BUCKET = "processedimages"


def processed_path_for(original_path: str) -> str:
    """`<user_id>/<photo_id>.<ext>` -> `<user_id>/<photo_id>.jpg`."""
    return f"{original_path.rsplit('.', 1)[0]}.{ENHANCED_EXTENSION}"


def thumbnail_path_for(original_path: str) -> str:
    """`<user_id>/<photo_id>.<ext>` -> `<user_id>/<photo_id>_thumb.jpg`."""
    return f"{original_path.rsplit('.', 1)[0]}_thumb.{ENHANCED_EXTENSION}"


def original_thumbnail_path_for(original_path: str) -> str:
    """`<user_id>/<photo_id>.<ext>` -> `<user_id>/<photo_id>_orig_thumb.jpg`."""
    return f"{original_path.rsplit('.', 1)[0]}_orig_thumb.{ENHANCED_EXTENSION}"


def preview_path_for(original_path: str) -> str:
    """`<user_id>/<photo_id>.<ext>` -> `<user_id>/<photo_id>_preview.jpg`."""
    return f"{original_path.rsplit('.', 1)[0]}_preview.{ENHANCED_EXTENSION}"


def original_preview_path_for(original_path: str) -> str:
    """`<user_id>/<photo_id>.<ext>` -> `<user_id>/<photo_id>_orig_preview.jpg`."""
    return f"{original_path.rsplit('.', 1)[0]}_orig_preview.{ENHANCED_EXTENSION}"


# PostgREST's `max_rows` (supabase/config.toml) and Storage's per-request
# remove limit are both 1000.
_PAGE_SIZE = 1000

_AUTH_ERRORS = (supabase.AuthApiError, supabase.AuthError)
_STORAGE_ERRORS = (storage3.exceptions.StorageApiError, supabase.AuthApiError)
_POSTGREST_ERRORS = (
    supabase.PostgrestAPIError,
    supabase.AuthApiError,
    httpx.HTTPError,
)


def get_client() -> supabase.Client:
    """Build a fresh, unauthenticated Supabase client using the public anon key.

    Only used to verify a caller's access token. A new client is created per
    call so no auth state is ever shared between concurrent requests.
    """
    return supabase.create_client(SUPABASE_URL, SUPABASE_KEY)


def get_admin_client() -> supabase.Client:
    """Build a client authenticated with the service-role key.

    Clients have read-only, owner-scoped access to `photos` and both buckets
    (see supabase/migrations/), so every write - by the API on behalf of a
    verified user, or by the worker after that user's token has expired -
    goes through this client. The key bypasses RLS and must never be handed
    to a caller outside the backend.
    """
    return supabase.create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)


async def ping() -> None:
    """Raise unless Supabase answers its Auth health check."""
    async with httpx.AsyncClient() as client:
        response = await client.get(
            f"{SUPABASE_URL}/auth/v1/health", headers={"apikey": SUPABASE_KEY}
        )
    response.raise_for_status()


def get_user_id(access_token: str) -> str | None:
    """Verify a Supabase access token with Supabase Auth and return its user id.

    Returns None if the token is invalid, expired, or revoked.
    """
    try:
        response = get_client().auth.get_user(access_token)
    except _AUTH_ERRORS as e:
        logger.info("Rejected access token: %s", e)
        return None

    if response is None or response.user is None:
        return None
    return response.user.id


# -- storage -------------------------------------------------------------------


def upload_image(
    file: bytes,
    bucket: str,
    path: str,
    content_type: str,
    upsert: bool = False,
) -> bool:
    """Upload image bytes to `bucket` at `path` (`<user_id>/<file>`)."""
    try:
        get_admin_client().storage.from_(bucket).upload(
            path=path,
            file=file,
            file_options={
                "content-type": content_type,
                "upsert": "true" if upsert else "false",
            },
        )
    except (*_STORAGE_ERRORS, httpx.HTTPError) as e:
        logger.error(e)
        return False
    else:
        return True


def store_thumbnail(photo_id: str, enhanced: bytes, original_path: str) -> str | None:
    """Store the gallery thumbnail of `enhanced`; return its path, or None.

    Used by the worker for each new photo and by the thumbnail backfill, so both
    make it the same way. Best effort: the Enhanced Image is the product, so a
    thumbnail that cannot be made or stored leaves the photo without one (the
    gallery shows a placeholder) rather than failing it.
    """
    thumbnail_path = thumbnail_path_for(original_path)
    try:
        if upload_image(
            make_thumbnail(enhanced),
            PROCESSED_IMAGES_BUCKET,
            thumbnail_path,
            ENHANCED_CONTENT_TYPE,
            upsert=True,
        ):
            return thumbnail_path
    except Exception:
        logger.exception("Could not make the thumbnail of photo %s", photo_id)
        return None
    logger.warning("Could not store the thumbnail of photo %s", photo_id)
    return None


def store_original_thumbnail(
    photo_id: str, original: bytes, original_path: str
) -> str | None:
    """Store the gallery thumbnail of the Original; return its path, or None.

    Lets the gallery show a photo that is still processing, or failed, without
    downloading the full-size Original. Best effort: without it the gallery
    shows a placeholder.
    """
    thumbnail_path = original_thumbnail_path_for(original_path)
    try:
        if upload_image(
            make_original_thumbnail(original),
            PROCESSED_IMAGES_BUCKET,
            thumbnail_path,
            ENHANCED_CONTENT_TYPE,
            upsert=True,
        ):
            return thumbnail_path
    except Exception:
        logger.exception("Could not make the Original thumbnail of photo %s", photo_id)
        return None
    logger.warning("Could not store the Original thumbnail of photo %s", photo_id)
    return None


def store_preview(photo_id: str, enhanced: bytes, original_path: str) -> str | None:
    """Store the Photo screen preview of `enhanced`; return its path, or None.

    Best effort, like `store_thumbnail`: without it the Photo screen falls back
    to the full-size Enhanced Image.
    """
    preview_path = preview_path_for(original_path)
    try:
        if upload_image(
            make_preview(enhanced),
            PROCESSED_IMAGES_BUCKET,
            preview_path,
            ENHANCED_CONTENT_TYPE,
            upsert=True,
        ):
            return preview_path
    except Exception:
        logger.exception("Could not make the preview of photo %s", photo_id)
        return None
    logger.warning("Could not store the preview of photo %s", photo_id)
    return None


def store_original_preview(
    photo_id: str, original: bytes, original_path: str
) -> str | None:
    """Store the Photo screen preview of the Original; return its path, or None.

    Best effort: without it the Photo screen falls back to the full-size Original.
    """
    preview_path = original_preview_path_for(original_path)
    try:
        if upload_image(
            make_original_preview(original),
            PROCESSED_IMAGES_BUCKET,
            preview_path,
            ENHANCED_CONTENT_TYPE,
            upsert=True,
        ):
            return preview_path
    except Exception:
        logger.exception("Could not make the Original preview of photo %s", photo_id)
        return None
    logger.warning("Could not store the Original preview of photo %s", photo_id)
    return None


def download_image(bucket: str, path: str) -> bytes | None:
    try:
        return get_admin_client().storage.from_(bucket).download(path)
    except _STORAGE_ERRORS as e:
        logger.error(e)
        return None


def delete_images(bucket: str, paths: list[str]) -> bool:
    bucket_api = get_admin_client().storage.from_(bucket)
    try:
        # Storage caps how many objects one remove request may name.
        for start in range(0, len(paths), _PAGE_SIZE):
            bucket_api.remove(paths[start : start + _PAGE_SIZE])
    except (*_STORAGE_ERRORS, httpx.HTTPError) as e:
        logger.error(e)
        return False
    else:
        return True


def _delete_photo_objects(photos: list[dict]) -> None:
    """Best-effort removal of the original, enhanced and thumbnail objects of `photos`.

    The enhanced and thumbnail objects are also removed at their derived paths,
    since the worker uploads them before their paths are recorded on the row.
    """
    originals = [p["original_path"] for p in photos if p["original_path"]]
    delete_images(IMAGES_BUCKET, originals)
    processed = {processed_path_for(path) for path in originals}
    processed.update(p["processed_path"] for p in photos if p["processed_path"])
    processed.update(thumbnail_path_for(path) for path in originals)
    processed.update(original_thumbnail_path_for(path) for path in originals)
    processed.update(preview_path_for(path) for path in originals)
    processed.update(original_preview_path_for(path) for path in originals)
    for column in (
        "thumbnail_path",
        "original_thumbnail_path",
        "preview_path",
        "original_preview_path",
    ):
        processed.update(p[column] for p in photos if p.get(column))
    delete_images(PROCESSED_IMAGES_BUCKET, sorted(processed))


# -- photos table ----------------------------------------------------------------


def reserve_photo(
    photo_id: str,
    user_id: str,
    original_path: str,
    model_name: str,
    max_photos: int,
    max_uploads_per_day: int,
) -> str | None:
    """Insert a `pending` photos row for `user_id` if their quota allows it.

    Returns "reserved", the limit that refused it ("photo_limit_reached" or
    "daily_upload_limit_reached"), or None if the call failed. The database
    checks and inserts atomically (supabase/migrations/).
    """
    try:
        response = (
            get_admin_client()
            .rpc(
                "reserve_photo",
                {
                    "p_photo_id": photo_id,
                    "p_user_id": user_id,
                    "p_original_path": original_path,
                    "p_model_name": model_name,
                    "p_max_photos": max_photos,
                    "p_max_uploads_per_day": max_uploads_per_day,
                },
            )
            .execute()
        )
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return None
    return response.data


def get_quota_usage(user_id: str) -> dict | None:
    """The caller's `photos` stored and `uploads_today`, or None if the call failed.

    Read by the same database function `reserve_photo` enforces the limits
    with, so what is reported is what the next upload is checked against.
    """
    try:
        response = (
            get_admin_client().rpc("quota_usage", {"p_user_id": user_id}).execute()
        )
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return None
    data = response.data
    if isinstance(data, list):
        data = data[0] if data else None
    return data


def release_photo(photo_id: str) -> bool:
    """Drop a reserved row and give its daily upload back."""
    try:
        get_admin_client().rpc("release_photo", {"p_photo_id": photo_id}).execute()
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return False
    else:
        return True


class PhotoLookupError(Exception):
    """Reading a photos row failed, so whether it exists is unknown."""


def _photo_query(photo_id: str):
    return get_admin_client().table("photos").select("*").eq("id", photo_id)


def find_photo(photo_id: str) -> dict | None:
    """Fetch a photos row for the worker, regardless of owner.

    Returns None only when the row is confirmed missing; raises
    `PhotoLookupError` when the lookup itself fails.
    """
    try:
        response = _photo_query(photo_id).execute()
    except _POSTGREST_ERRORS as e:
        raise PhotoLookupError(photo_id) from e
    return response.data[0] if response.data else None


def photo_is_gone(photo_id: str) -> bool:
    """True only if the row is confirmed missing."""
    try:
        return find_photo(photo_id) is None
    except PhotoLookupError:
        return False


def get_photo(photo_id: str, user_id: str) -> dict | None:
    """Fetch a photos row only if it belongs to `user_id`, else None.

    The admin client bypasses RLS, so this owner filter is the access check.
    """
    try:
        response = _photo_query(photo_id).eq("user_id", user_id).execute()
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return None
    return response.data[0] if response.data else None


def _update_photo(photo_id: str, values: dict) -> bool:
    """Update a photos row; False if it errored or no longer exists."""
    try:
        response = (
            get_admin_client()
            .table("photos")
            .update(values)
            .eq("id", photo_id)
            .execute()
        )
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return False
    else:
        return bool(response.data)


def record_photo_metadata(photo_id: str, metadata: dict) -> bool:
    """Store the capture date and position read from the Original's EXIF."""
    return _update_photo(photo_id, metadata)


def record_original_thumbnail_path(photo_id: str, path: str) -> bool:
    """Record where the Original's thumbnail is stored (best effort)."""
    return _update_photo(photo_id, {"original_thumbnail_path": path})


def record_original_preview_path(photo_id: str, path: str) -> bool:
    """Record where the Original's preview is stored (best effort)."""
    return _update_photo(photo_id, {"original_preview_path": path})


def mark_photo_processing(photo_id: str) -> bool:
    return _update_photo(photo_id, {"status": "processing"})


def record_photo_retry(photo_id: str, retry_count: int) -> bool:
    """Tell the owner's client the server is retrying `photo_id` (best effort)."""
    return _update_photo(photo_id, {"retry_count": retry_count})


def mark_photo_completed(
    photo_id: str,
    processed_path: str,
    thumbnail_path: str | None = None,
    preview_path: str | None = None,
) -> bool:
    return _update_photo(
        photo_id,
        {
            "status": "completed",
            "retry_count": 0,
            "processed_path": processed_path,
            "thumbnail_path": thumbnail_path,
            "preview_path": preview_path,
        },
    )


def find_photos_missing_thumbnail(after_id: str | None, limit: int) -> list[dict]:
    """Up to `limit` `completed` photos with no thumbnail, in id order after `after_id`.

    Each row has `id`, `original_path` and `processed_path`. Paging by id (not
    by offset) keeps a page stable while earlier rows gain a thumbnail. Raises
    `PhotoLookupError` if the query fails, so a caller never mistakes an outage
    for "nothing left to do".
    """
    query = (
        get_admin_client()
        .table("photos")
        .select("id, original_path, processed_path")
        .eq("status", "completed")
        .is_("thumbnail_path", "null")
        .not_.is_("processed_path", "null")
        .order("id")
        .limit(limit)
    )
    if after_id is not None:
        query = query.gt("id", after_id)
    try:
        return query.execute().data
    except _POSTGREST_ERRORS as e:
        raise PhotoLookupError(after_id or "") from e


def set_thumbnail_path(photo_id: str, thumbnail_path: str) -> bool:
    """Record a thumbnail for a `completed` photo that has none; False if not done.

    Never overwrites an existing `thumbnail_path`, so a backfill racing a
    re-enhancement cannot clobber it.
    """
    try:
        response = (
            get_admin_client()
            .table("photos")
            .update({"thumbnail_path": thumbnail_path})
            .eq("id", photo_id)
            .eq("status", "completed")
            .is_("thumbnail_path", "null")
            .execute()
        )
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return False
    else:
        return bool(response.data)


# Why a photo failed; the values of `photos.failure_reason`.
FAILURE_UNREADABLE_IMAGE = "unreadable_image"
FAILURE_INTERNAL_ERROR = "internal_error"


def mark_photo_failed(photo_id: str, reason: str = FAILURE_INTERNAL_ERROR) -> bool:
    return _update_photo(photo_id, {"status": "failed", "failure_reason": reason})


def delete_photo_row(photo_id: str) -> bool:
    try:
        get_admin_client().table("photos").delete().eq("id", photo_id).execute()
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return False
    else:
        return True


def delete_photo(photo_id: str, user_id: str) -> bool:
    """Delete one of `user_id`'s photos: its row, then both storage objects.

    The row goes first so an in-flight Enhancement Job fails to complete it
    and removes its own output. Returns False if the photo does not exist,
    belongs to someone else, or its row could not be deleted.
    """
    photo = get_photo(photo_id, user_id=user_id)
    if photo is None or not delete_photo_row(photo_id):
        return False

    _delete_photo_objects([photo])
    return True


def delete_account(user_id: str) -> bool:
    """Erase a user: the auth user itself, then every photo's storage objects.

    Deleting the auth user cascades (via the `photos.user_id` foreign key)
    to remove every `photos` row, so rows do not need to be deleted one by
    one here - only the storage objects, which have no such cascade. Their
    paths are read first, and the rows go before the objects so an in-flight
    Enhancement Job fails to complete and removes its own output.
    """
    client = get_admin_client()
    photos: list[dict] = []
    try:
        # PostgREST caps each response (`max_rows`), so page through them all.
        while True:
            page = (
                client.table("photos")
                .select(
                    "original_path, processed_path, thumbnail_path, "
                    "original_thumbnail_path, preview_path, original_preview_path"
                )
                .eq("user_id", user_id)
                .order("id")
                .range(len(photos), len(photos) + _PAGE_SIZE - 1)
                .execute()
            )
            photos.extend(page.data)
            if len(page.data) < _PAGE_SIZE:
                break
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return False

    try:
        client.auth.admin.delete_user(user_id)
    except _AUTH_ERRORS as e:
        logger.error(e)
        return False

    _delete_photo_objects(photos)
    return True


# -- sweeping --------------------------------------------------------------------

_UNFINISHED_STATUSES = ["pending", "processing"]
# Every bucket holding per-user `<user_id>/` folders.
_USER_BUCKETS = (IMAGES_BUCKET, PROCESSED_IMAGES_BUCKET)
_SWEEP_ERRORS = (*_STORAGE_ERRORS, httpx.HTTPError)


def find_unfinished_photo_ids(created_before: datetime) -> list[str]:
    """Ids of `pending`/`processing` photos created before `created_before`.

    Returns an empty list if the query fails; the next sweep tries again.
    """
    client = get_admin_client()
    ids: list[str] = []
    try:
        while True:
            page = (
                client.table("photos")
                .select("id")
                .in_("status", _UNFINISHED_STATUSES)
                .lt("created_at", created_before.isoformat())
                .order("id")
                .range(len(ids), len(ids) + _PAGE_SIZE - 1)
                .execute()
            )
            ids.extend(row["id"] for row in page.data)
            if len(page.data) < _PAGE_SIZE:
                return ids
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return []


def fail_unfinished_photo(photo_id: str) -> bool:
    """Mark a photo `failed` unless it has finished (or vanished) meanwhile."""
    try:
        response = (
            get_admin_client()
            .table("photos")
            .update({"status": "failed", "failure_reason": FAILURE_INTERNAL_ERROR})
            .eq("id", photo_id)
            .in_("status", _UNFINISHED_STATUSES)
            .execute()
        )
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return False
    else:
        return bool(response.data)


def _list_entries(bucket_api, folder: str) -> list[dict]:
    """Every entry directly under `folder` ("" is the bucket root)."""
    entries: list[dict] = []
    while True:
        page = bucket_api.list(folder, {"limit": _PAGE_SIZE, "offset": len(entries)})
        entries.extend(page)
        if len(page) < _PAGE_SIZE:
            return entries


def _list_files(bucket_api, folder: str) -> list[str]:
    """Paths of every object under `folder`, including in subfolders."""
    paths: list[str] = []
    for entry in _list_entries(bucket_api, folder):
        path = f"{folder}/{entry['name']}"
        # Storage reports a subfolder as an entry without an object id.
        if entry.get("id") is None:
            paths.extend(_list_files(bucket_api, path))
        else:
            paths.append(path)
    return paths


def _user_is_gone(user_id: str) -> bool:
    """True only if Supabase Auth confirms that no such user exists.

    Any other outcome (outage, bad key, unexpected response) is False, so an
    uncertain lookup never leads to deleting someone's photos.
    """
    try:
        get_admin_client().auth.admin.get_user_by_id(user_id)
    except supabase.AuthApiError as e:
        if e.status == 404 and e.code == "user_not_found":
            return True
        logger.error("Could not look up user %s: %s", user_id, e)
    except (supabase.AuthError, httpx.HTTPError) as e:
        logger.error("Could not look up user %s: %s", user_id, e)
    return False


def _existing_user_ids() -> set[str] | None:
    """Ids of every user in Supabase Auth, or None if they can't be listed."""
    users_api = get_admin_client().auth.admin
    ids: set[str] = set()
    page = 1
    try:
        while True:
            users = users_api.list_users(page=page, per_page=_PAGE_SIZE)
            ids.update(user.id for user in users)
            if len(users) < _PAGE_SIZE:
                return ids
            page += 1
    except (supabase.AuthError, httpx.HTTPError) as e:
        logger.error("Could not list users: %s", e)
        return None


def delete_orphaned_folders() -> int:
    """Delete the storage folders of users who no longer exist.

    Catches what `delete_account`'s best-effort removal left behind. Only
    folders named like a user id are considered. Users are listed once per
    sweep; a folder whose user is not listed is only deleted once Auth also
    confirms that user is gone. A failure is logged and left for the next
    sweep. Returns the number of objects deleted.
    """
    existing = _existing_user_ids()
    if existing is None:
        return 0
    client = get_admin_client()
    gone: dict[str, bool] = {}
    deleted = 0
    for bucket in _USER_BUCKETS:
        bucket_api = client.storage.from_(bucket)
        try:
            folders = [
                entry["name"]
                for entry in _list_entries(bucket_api, "")
                if entry.get("id") is None
            ]
        except _SWEEP_ERRORS as e:
            logger.error("Could not list bucket %s: %s", bucket, e)
            continue

        for folder in folders:
            try:
                uuid.UUID(folder)
            except ValueError:
                logger.warning("Ignoring folder %s/%s: not a user id", bucket, folder)
                continue
            if folder in existing:
                continue
            if folder not in gone:
                gone[folder] = _user_is_gone(folder)
            if not gone[folder]:
                continue
            try:
                paths = _list_files(bucket_api, folder)
            except _SWEEP_ERRORS as e:
                logger.error("Could not list %s/%s: %s", bucket, folder, e)
                continue
            if delete_images(bucket, paths):
                logger.info(
                    "Deleted %d orphaned objects from %s/%s", len(paths), bucket, folder
                )
                deleted += len(paths)
    return deleted


# -- leaderboard -------------------------------------------------------------------


def insert_leaderboard_entry(
    model_name: str,
    dataset_name: str,
    metric_name: str,
    score: float,
) -> bool:
    """Write a leaderboard row using the service-role key.

    Called from the `/leaderboard` endpoint on behalf of a local benchmark
    script, which never receives any Supabase key itself.
    """
    try:
        get_admin_client().table("leaderboard").insert(
            {
                "model_name": model_name,
                "dataset_name": dataset_name,
                "metric_name": metric_name,
                "score": score,
            }
        ).execute()
    except _POSTGREST_ERRORS as e:
        logger.error(e)
        return False
    else:
        return True

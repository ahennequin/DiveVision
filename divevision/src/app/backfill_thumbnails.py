"""Give photos enhanced before thumbnails existed their gallery thumbnail.

Finds `completed` photos with no `thumbnail_path`, makes each thumbnail from the
stored Enhanced Image the way the worker does for a new photo
(`supabase_api.store_thumbnail`), and records its path. Safe to stop and re-run:
a photo that already has a thumbnail is never selected, and one that failed is
retried by the next run. Uses the service-role key, like the worker, so run it
where the API's `.env` is available:

    poetry run python -m divevision.src.app.backfill_thumbnails [--dry-run]

`--dry-run` only reports how many photos would be processed.
"""

import argparse
import logging
import sys
from dataclasses import dataclass

from divevision.src.app import observability, supabase_api

logger = logging.getLogger(__name__)

PAGE_SIZE = 100


@dataclass
class Counts:
    found: int = 0
    done: int = 0
    failed: int = 0


def backfill_photo(photo: dict) -> bool:
    """Make and record the thumbnail of one photo; False (and log why) if it failed."""
    photo_id = photo["id"]
    enhanced = supabase_api.download_image(
        supabase_api.PROCESSED_IMAGES_BUCKET, photo["processed_path"]
    )
    if enhanced is None:
        logger.error("Could not download the enhanced image of photo %s", photo_id)
        return False
    thumbnail_path = supabase_api.store_thumbnail(
        photo_id, enhanced, photo["original_path"]
    )
    if thumbnail_path is None:
        return False
    if supabase_api.set_thumbnail_path(photo_id, thumbnail_path):
        return True
    # The row is gone (photo or account deleted) or no longer needs one: don't
    # leave an orphaned thumbnail object behind. If it has since gained a
    # thumbnail at this same path, that one is the object we just wrote over.
    try:
        row = supabase_api.find_photo(photo_id)
    except supabase_api.PhotoLookupError:
        logger.error("Could not record the thumbnail of photo %s", photo_id)
        return False
    if row is None:
        supabase_api.delete_images(
            supabase_api.PROCESSED_IMAGES_BUCKET, [thumbnail_path]
        )
        logger.info("Photo %s was deleted during the backfill", photo_id)
        return True
    if row.get("thumbnail_path"):
        return True
    logger.error("Could not record the thumbnail of photo %s", photo_id)
    return False


def run(dry_run: bool = False) -> Counts:
    """Backfill every photo without a thumbnail; one photo's failure does not stop the run.

    Raises `supabase_api.PhotoLookupError` if the photos cannot be listed.
    """
    counts = Counts()
    after_id = None
    while True:
        page = supabase_api.find_photos_missing_thumbnail(after_id, PAGE_SIZE)
        for photo in page:
            counts.found += 1
            if dry_run:
                continue
            try:
                ok = backfill_photo(photo)
            except Exception:
                logger.exception("Backfill failed for photo %s", photo["id"])
                ok = False
            if ok:
                counts.done += 1
            else:
                counts.failed += 1
        if len(page) < PAGE_SIZE:
            return counts
        after_id = page[-1]["id"]


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument(
        "--dry-run", action="store_true", help="only report how many photos need one"
    )
    args = parser.parse_args(argv[1:])

    observability.configure_logging("backfill")
    try:
        counts = run(dry_run=args.dry_run)
    except supabase_api.PhotoLookupError:
        logger.exception("Could not list the photos without a thumbnail")
        return 2
    if args.dry_run:
        logger.info("Dry run: %d photos need a thumbnail", counts.found)
    else:
        logger.info(
            "Thumbnail backfill finished: %d found, %d done, %d failed",
            counts.found,
            counts.done,
            counts.failed,
        )
    return 1 if counts.failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

-- Paths of the previews the Photo screen shows in place of the full-size
-- images: a ~1600 px, EXIF-free JPEG (about 300 kB) of the Original
-- (`original_preview_path`, written by the API at upload) and of the Enhanced
-- Image (`preview_path`, written by the worker with `processed_path`), both in
-- the `processedimages` bucket next to the thumbnails. The client loads the
-- full-size files only when the User downloads them. Null for photos uploaded
-- before these columns existed (no backfill) and for any whose preview could
-- not be stored; the Photo screen then falls back to the full-size file.
--
-- No policy or grant changes: clients keep owner-only SELECT on `photos` and on
-- the `processedimages` bucket (first path segment = auth.uid()), which covers
-- the preview objects too, and still have no write access.

alter table public.photos
    add column preview_path text,
    add column original_preview_path text;

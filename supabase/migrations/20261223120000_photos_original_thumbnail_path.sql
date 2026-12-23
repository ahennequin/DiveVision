-- Path of the thumbnail of a photo's Original (a ~512 px, EXIF-free JPEG in
-- the `processedimages` bucket, next to the Enhanced Image's thumbnail). The
-- API writes it at upload, so the gallery can show a photo that is still
-- processing, or failed, without downloading the full-size Original. Null for
-- photos uploaded before this column existed (no backfill) and for any whose
-- thumbnail could not be stored.
--
-- No policy or grant changes: clients keep owner-only SELECT on `photos` and on
-- the `processedimages` bucket (first path segment = auth.uid()), which covers
-- the object too, and still have no write access.

alter table public.photos add column original_thumbnail_path text;

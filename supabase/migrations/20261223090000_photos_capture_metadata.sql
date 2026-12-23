-- Capture date and GPS position read from the Original's EXIF at upload.
--
-- `captured_at` is the camera's clock as written, with no time zone assumed
-- (EXIF has none), hence `timestamp` and not `timestamptz`. Latitude and
-- longitude are decimal degrees (WGS 84). All three are null when the photo
-- had none, when its EXIF could not be read, and for photos uploaded before
-- this column existed (no backfill).
--
-- The position is personal data. No policy or grant changes: clients keep
-- owner-only SELECT on `photos` (which covers the new columns, and Realtime)
-- and still have no write access. The Enhanced Image and the thumbnail stay
-- EXIF-free.

alter table public.photos
    add column captured_at timestamp,
    add column latitude double precision
        check (latitude between -90 and 90),
    add column longitude double precision
        check (longitude between -180 and 180);

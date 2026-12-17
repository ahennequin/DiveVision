-- Path of a photo's gallery thumbnail (a ~512 px JPEG next to the Enhanced
-- Image, in the `processedimages` bucket). Written by the worker together with
-- `processed_path`; null for photos enhanced before thumbnails existed, and for
-- any whose thumbnail could not be stored.
--
-- No policy or grant changes: clients keep owner-only SELECT on `photos` and on
-- the `processedimages` bucket (first path segment = auth.uid()), which covers
-- the thumbnail object too, and still have no write access.

alter table public.photos add column thumbnail_path text;

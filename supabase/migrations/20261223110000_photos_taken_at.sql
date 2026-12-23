-- The date a photo is listed under in the gallery: its EXIF capture date, else its upload
-- date. The gallery pages and groups by this one value, so a page boundary never splits a day.
--
-- `captured_at` has no time zone (the camera's clock as written), so the upload time is
-- read in UTC to make the two comparable. The gallery lists a photo with no capture date
-- under its local upload day, so near midnight this order can disagree with the day
-- headings; the client sorts its day groups by day to keep them newest first. Generated and stored, so the client can `order` by it; no policy or grant
-- changes (owner-only SELECT on `photos` already covers every column).

alter table public.photos
    add column taken_at timestamp
        generated always as (coalesce(captured_at, created_at at time zone 'UTC')) stored;

create index photos_user_taken_at_idx on public.photos (user_id, taken_at desc, id desc);

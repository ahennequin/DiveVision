-- Tell the owner's client that the server is retrying an enhancement, and why a
-- photo failed.
--
-- `retry_count`: how many times the server has had to retry this photo's
-- enhancement because of an outage (the worker, after a Supabase failure) or a
-- lost job (the sweeper's re-queue). 0 for a photo that has gone straight
-- through. While the status is `pending`/`processing`, a value above 0 means
-- "a problem occurred, retrying automatically". The worker resets it to 0 when
-- the photo completes. An enhancement that raises is not retried, so it never
-- counts here.
--
-- `failure_reason`: set together with status `failed`; null otherwise.
--   unreadable_image  the Original could not be decoded as an image
--   internal_error    anything else (model error, storage or database trouble,
--                     a job that stayed stuck after every re-queue)
-- Photos that failed before this migration keep a null reason; clients treat it
-- as an internal error.
--
-- No policy or grant changes: clients keep owner-only SELECT on `photos` (rows
-- and Realtime events, so both columns reach only the owner) and still have no
-- write access. Only the backend's service-role key writes them.

alter table public.photos
    add column retry_count smallint not null default 0
        constraint photos_retry_count_check check (retry_count >= 0),
    add column failure_reason text
        constraint photos_failure_reason_check
        check (failure_reason in ('unreadable_image', 'internal_error'));

# Enhancement runs in a queued worker; Supabase RLS is the per-user read boundary

The app used to enhance photos synchronously inside `POST /image/` and proxy sign-up/sign-in
through the API (the #4 redesign chose "stay synchronous, no job queue"). For the Expo client
(issue #16) that is reversed:

- **Async enhancement.** `POST /photos/` stores the Original, inserts a `pending` `photos` row,
  enqueues an arq job on Redis, and returns at once. A separate worker container loads the
  U-Shape model once and runs jobs, so heavy PyTorch inference scales independently of the API
  (and the API process no longer imports PyTorch at all). If Supabase can't be read or the
  final status can't be written, the job retries with capped backoff (`MAX_TRIES` in
  `worker.py`, about 25 minutes). A Photo left stuck after that is recovered by the sweeper
  below (this supersedes the earlier "accepted limitation, with no sweeper").
- **A periodic sweep in the worker.** An arq cron job (`sweep` in `worker.py`, every
  `SWEEP_INTERVAL_MINUTES` and at startup) covers two gaps:
  - *Stuck Photos.* Redis is not persisted, and a job can give up without writing a status. A
    `pending`/`processing` Photo older than `STUCK_PHOTO_AFTER_MINUTES` whose job arq no longer
    has is re-queued rather than failed, since the usual cause is a lost job and the Original is
    still stored. After `MAX_REQUEUES` (3) it is marked `failed`, so a Photo that keeps crashing
    the worker cannot loop. An old Photo whose job is still queued or running is left alone. The
    count lives in Redis (no schema change), so losing Redis resets it.
  - *Orphaned storage.* Account erasure removes objects best-effort. The sweep deletes the
    `<user_id>/` folders in `images` and `processedimages` only when Supabase Auth answers
    `user_not_found`; any other error keeps them. It lists Users once per sweep (one Auth call
    per 1000 Users) and only looks up folders whose User is not listed, so it stays short; it
    shares the worker's single job slot, so its own timeout is one sweep interval. It does not
    catch objects left behind when a single Photo of a live User is deleted.
- **Supabase is the auth and read path.** Clients sign in with Supabase directly and read their
  Photos (rows, storage objects, Realtime events) straight from it. The API only verifies the
  access token and keeps the operations that need the model or admin rights.
- **Clients never write.** RLS gives clients owner-only SELECT on `photos` and both buckets, and
  no INSERT/UPDATE/DELETE. All writes use the service-role key inside backend containers — the
  worker needs it anyway because jobs outlive user tokens.

Policies are additive on purpose: public sharing later is a new column plus an extra SELECT
policy on `photos`/`processedimages`, never on `images` (Originals may carry GPS/EXIF data).

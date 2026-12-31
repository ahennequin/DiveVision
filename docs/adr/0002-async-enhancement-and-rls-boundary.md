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
    count lives in Redis, so losing Redis resets it; the client-visible `retry_count` is a copy.
  - *Orphaned storage.* Account erasure removes objects best-effort. The sweep deletes the
    `<user_id>/` folders in `images` and `processedimages` only when Supabase Auth answers
    `user_not_found`; any other error keeps them. It lists Users once per sweep (one Auth call
    per 1000 Users) and only looks up folders whose User is not listed, so it stays short; it
    shares the worker's single job slot, so its own timeout is one sweep interval. It does not
    catch objects left behind when a single Photo of a live User is deleted.
- **The row tells the client about retries and failures.** `photos.retry_count` is 0 for a Photo
  that went straight through. The worker sets it to the try number when it retries after a
  Supabase failure, and the sweeper sets it to the re-queue count when it re-queues a stuck
  Photo; the worker resets it to 0 when the Photo completes. While the status is
  `pending`/`processing`, a count above 0 means "a problem occurred, the server is trying
  again". Setting it is best effort (the outage that forces a retry may block it too). An
  enhancement that raises is not retried, so it never counts. `photos.failure_reason` is set
  with the status `failed`: `unreadable_image` when the Original cannot be decoded,
  `internal_error` for everything else (model or storage error, retries exhausted, a Photo the
  sweeper gave up on). Rows that failed before the column existed have a null reason. Both
  columns are covered by the owner-only SELECT policy and Realtime, and clients still cannot
  write.
- **Supabase is the auth and read path.** Clients sign in with Supabase directly and read their
  Photos (rows, storage objects, Realtime events) straight from it. The API only verifies the
  access token and keeps the operations that need the model or admin rights.
- **Clients never write.** RLS gives clients owner-only SELECT on `photos` and both buckets, and
  no INSERT/UPDATE/DELETE. All writes use the service-role key inside backend containers — the
  worker needs it anyway because jobs outlive user tokens.

Policies are additive on purpose: public sharing later is an extra SELECT policy on
`processedimages`, never on `images` (Originals may carry GPS/EXIF data). It must not be a row
policy on `photos` either, since RLS filters rows, not columns, and that would expose each shared
photo's capture date and GPS position; whoever designs sharing picks a column-restricted path
(for example a view or a separate table) at that time.

The capture date and GPS position read from an Original's EXIF at upload live on the `photos` row
(`captured_at`, `latitude`, `longitude`), under the same owner-only SELECT and no client writes;
the Enhanced Image, thumbnails and previews stay EXIF-free.

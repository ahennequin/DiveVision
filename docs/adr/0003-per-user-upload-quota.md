# Per-User upload quota is enforced in the database

`POST /photos/` limits each User to 200 stored Photos and 30 uploads per UTC day (both
configurable). The check and the `pending` row insert are one Postgres function,
`reserve_photo`, under a per-User advisory lock, so concurrent uploads cannot both take the
last slot. The API therefore inserts the row *before* storing the Original, and undoes the
reservation (`release_photo`) if storing or queueing fails.

The daily count lives in its own `upload_counts` table, not in a count of today's `photos`
rows: deleting a Photo removes its row, which must free the total cap but must not give the
upload back, or delete-and-re-upload would make enhancement work unlimited. A Redis counter was
rejected because Redis is not persisted and cannot be updated atomically with the row.

## Consequences

- A Photo's row is visible (as `pending`) shortly before its Original exists. If it is deleted
  in that window, the API removes the Original once the upload returns.
- An API process that dies mid-upload leaves a `pending` row, which the sweeper (ADR-0002)
  eventually marks `failed`; it counts against the quota until the User deletes it.
- A Photo whose enhancement fails still counts as an upload. Retrying it
  (`POST /photos/{id}/retry/`) does not count again, so a Photo that always fails can be retried
  without limit, one Enhancement Job at a time.
- `GET /quota/` reads the two counts through `quota_usage`, the database function
  `reserve_photo` itself uses, so the route and the enforcement cannot disagree.
- Deleting the account resets both counts.

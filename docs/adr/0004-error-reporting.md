# Errors go to hosted Sentry, scrubbed; metrics stay in the logs

The API and the worker report errors with the Sentry SDK, only when `SENTRY_DSN` is set, to
hosted Sentry (free tier, EU region). We rejected self-hosted GlitchTip for launch: it needs
about 1 GB of RAM plus its own Postgres and workers on the VPS. It speaks the same protocol,
so switching later is a DSN change.

Sentry is a new processor of data, so reports are scrubbed before they leave the process
(`divevision/src/app/observability.py`). The Supabase user id is omitted rather than hashed: a
hash of it would still identify a person to anyone holding the user table. Local variables are
not sent, since they hold tokens, emails and photo bytes.

Queue depth, job duration and failed-job count are fields on JSON log lines (README, "Logs and
error reporting"); there is no metrics system.

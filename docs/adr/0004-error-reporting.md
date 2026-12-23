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

## The client reports too

The Expo client reports crashes and unexpected errors to the same hosted Sentry, only when
`EXPO_PUBLIC_SENTRY_DSN` is set (`client/src/lib/errorReporting.ts`). The rules are the API's:
no user id, email, token or URL (a page URL can hold a sign-in token or a signed photo URL), no
breadcrumbs, no local variables, no session replay and no performance tracing. A test sends a real
SDK event through a fake transport and checks none of it is there.

Users can switch it off with "Send anonymous error reports" on the Account screen (on by default,
no banner). The choice is stored in the User's Supabase auth metadata (`error_reports`) so it
follows the account, with a device copy (`localStorage`) for signed-out use and until the account's
value is known. This is the one client-side write the project allows, because it goes through the
auth API and not a table (`client/AGENTS.md`). A crash shows a "Something went wrong" screen with
Reload and Back to my photos.

Ticket C9's privacy policy draft must name hosted Sentry (EU) as a processor of these reports and the switch.

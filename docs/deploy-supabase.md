# Deploying the Supabase project

How to bring a hosted project for this app (not the MLflow one, see `AGENTS.md`) in line with
this repository: schema from `supabase/migrations/`, auth settings from
`supabase/production/supabase/config.toml`. Change auth settings there and apply them, not in
the dashboard.

## Before you start

- A Supabase Cloud project in an **EU region**. The region cannot be changed afterwards.
- Supabase CLI **3.2.0 or later** (the version these steps were written against). `config push`
  writes only the settings the file declares; do not use an older CLI.
- Python 3 (used by `verify`).
- A custom SMTP provider with a verified sender address. Supabase's built-in sender is too
  rate-limited for open sign-up.
- The web app's production URL. The domain is not chosen yet: `https://app.example.com` below
  is a placeholder.

Set these in your shell. None of them belongs in a committed file.

| Variable | Value | Needed by |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | Personal access token (dashboard, Account, Access Tokens) | all |
| `SUPABASE_PROJECT_REF` | The project's 20-letter ref | all |
| `SUPABASE_DB_PASSWORD` | Database password (optional; used instead of a temporary login role) | `link`, `db`, `verify` |
| `PROD_SITE_URL` | `https://app.example.com`, no trailing slash | `auth`, `verify` |
| `PROD_REDIRECT_URLS` | Optional, comma-separated; default `$PROD_SITE_URL/**` | `auth`, `verify` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | From the SMTP provider | `auth`, `verify` |
| `SMTP_ADMIN_EMAIL` | The verified sender address | `auth`, `verify` |

To keep secrets out of your shell history, read them with `read -rs SMTP_PASS && export SMTP_PASS`.

## Apply

```bash
supabase/production/deploy.sh link   # link this checkout to the project
supabase/production/deploy.sh db     # list pending migrations, then push them
supabase/production/deploy.sh auth   # show the auth diff, ask, then push
supabase/production/deploy.sh verify
```

Run `link` first: it records the connection pooler, which `db` needs on networks without IPv6.
`db` and `auth` ask before writing. Read the diff first. All four commands can be rerun.

**Never run `supabase config push` from the repository root.** `supabase/config.toml` describes
the local stack and would set a `127.0.0.1` site URL and no email confirmation on the hosted
project. Likewise, `supabase db push` without `--remote` targets the local database.

## Verify

`verify` lists pending migrations (there should be none) and fails if a declared auth setting
differs on the hosted project. The SMTP password is masked by the API and is not compared.

Then check what the CLI cannot:

1. Sign up with a real address. The email arrives from your sender, and sign-in is refused
   until its link is opened; the link lands on the production URL.
2. In the dashboard, under Authentication, confirm that no social or phone provider is enabled.
3. Set the app's `.env` to this project's URL, publishable key and service-role key.

## What is codified

| Setting | Production | Local (`supabase/config.toml`) |
|---|---|---|
| Sign-up | open, email and password only | same |
| Email confirmation | required | off |
| Minimum password length | 8 | 6 |
| Site URL | `PROD_SITE_URL` | `http://127.0.0.1:3000` |
| Email | custom SMTP, 30 per hour, 60 s between resends | local mail catcher |
| Email link / code lifetime | 1 hour | 1 hour |

Settings the production file does not declare keep whatever the hosted project has; add them to
the file to bring them under version control. `config diff` shows them as `remote-only`.

Local development behaves as before. The one edit to `config.toml` renames `[inbucket]` to
`[local_smtp]`: CLI 3.2.0 rejects the old name, so use that version or later locally too. One
thing to watch: `config.toml` pins Postgres 15 and new
hosted projects run a later major version, so `link` may warn about the mismatch.

## Redirect URLs for the email links

The app's emailed links land on two routes of the web app, both under `PROD_SITE_URL`:

| Route | Used by | Behaviour |
|---|---|---|
| `/reset-password` | the "Forgot your password?" email (`resetPasswordForEmail`, `redirectTo`) | The link signs the User in; they choose a new password and stay signed in. An expired or already used link shows "This link has expired" with "Send a new one". |
| `/` (the site URL) | the sign-up confirmation email (`signUp`, `emailRedirectTo`) | Opening the link confirms the address and signs the User in. |

Both must be allowed redirects. The default `PROD_REDIRECT_URLS` (`$PROD_SITE_URL/**`) already
covers them; if you set it yourself, list `$PROD_SITE_URL/reset-password` explicitly. Locally, `supabase/config.toml` allows the Expo web URLs
`http://localhost:8081/` and `http://localhost:8081/reset-password` in `additional_redirect_urls`. A link that
fails Supabase's check falls back to the site URL and does not open the reset screen.

Native builds send Users to these same web routes, not back into the app: build them with
`EXPO_PUBLIC_WEB_URL` set to `PROD_SITE_URL` (see `client/README.md`). Without it the links fall back to
the site URL, so a reset link opens the gallery instead of the new-password form. Opening the links in
the native app (deep-link session handling) is a follow-up.

Resends are limited to one per 60 seconds per address (the table above); the client shows the same
60-second countdown on "Send the email again".

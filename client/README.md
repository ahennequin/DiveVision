# DiveVision client

The single DiveVision client: Expo (React Native + TypeScript) with Expo Router, shipped first as
a web app (react-native-web) and built to be published to the app stores later (EAS
Build/Submit). It serves the app half of the project — see `../CONTEXT.md` for the vocabulary
(User, Photo, Original, Enhanced Image, Photo Status).

## Screens

| Route          | File                            | What it does |
| -------------- | ------------------------------- | ------------ |
| `/sign-in`     | `src/app/sign-in.tsx`           | Sign in (email + password, Supabase Auth). Both auth routes sit beside a welcome panel with a live before/after of `src/lib/demoPair.ts` (the one place naming the demo images). |
| `/sign-up`     | `src/app/sign-up.tsx`           | Create an account. Open sign-up; the required consent box stores the accepted policy version and time (`src/lib/policy.ts`) in the User's auth metadata. |
| `/forgot-password` | `src/app/forgot-password.tsx` | Ask for a reset link; the answer is the same whether or not the email has an account. |
| `/reset-password` | `src/app/reset-password.tsx` | Where the emailed link lands (it signs the User in): choose a new password and stay signed in; an expired or used link offers "Send a new one". Open to signed-in and signed-out Users. |
| `/`            | `src/app/(app)/index.tsx`       | Gallery of my Photos with live Photo Status; upload one or several photos (drop them on the web); on the web, select completed Photos and download their Enhanced Images as one zip (`fflate`). |
| `/photos/[id]` | `src/app/(app)/photos/[id].tsx` | One Photo: reveal and Original/Enhanced comparison; download, share, delete; previous/next Photo in gallery order (arrows, swipe, arrow keys). |
| `/account`     | `src/app/(app)/account.tsx`     | Usage meters (hidden if `GET /quota/` fails); change language and appearance (Auto / Light / Dark); send anonymous error reports; legal pages; beta feedback email; app version; sign out; delete my account (the prompt names the Photo count). |
| `/change-password` | `src/app/(app)/change-password.tsx` | Set a new password for the signed-in session. |
| `/legal/privacy`, `/legal/terms`, `/legal/notice`, `/legal/credits` | `src/app/legal/*.tsx` | Public legal pages (signed in or out), EN and FR, rendered from `src/legal/`. Version and date come from `POLICY_VERSION` in `src/lib/policy.ts`; they stay marked *Draft* (`LEGAL_DRAFT` in `src/legal/index.ts`) until the owner approves the texts. |

`src/app/_layout.tsx` guards the routes with `Stack.Protected`: without a session only
`/sign-in`, `/sign-up` and `/forgot-password` exist (`/reset-password` is open to both), with one only
the `(app)` group does; the `/legal/*` pages exist in both cases.

## Data flows

- **Reads come straight from Supabase** (`src/lib/photos.ts`): the gallery, single Photos and
  signed image URLs (1 h). Every query filters `user_id = <signed-in User>` explicitly instead of
  relying on RLS alone, so Photos made public later never leak into a User's gallery; storage
  paths outside the User's own folder are never signed.
- **Live status over Supabase Realtime**: `postgres_changes` on `photos` filtered by
  `user_id=eq.<User>` (`subscribeToMyPhotos`); the gallery and Photo screen refetch whenever the
  channel (re)connects to catch up on missed changes.
- **Writes go through the API** (`src/api/client.ts`): `POST /photos/` (upload, answers
  `pending` at once), `DELETE /photos/{id}/`, `DELETE /account/`, each with
  `Authorization: Bearer <Supabase access token>`. `GET /quota/` feeds the gallery's near-limit
  line (from 80 % of either limit) and, with a 429's `code` and `Retry-After`, the limit notice
  that disables Upload (`src/lib/useUploadLimit.ts`); if it fails the gallery stays quiet.
- **Bulk upload** (`src/lib/useBulkUpload.ts`): the picker takes several files, each validated and
  sent on its own, one after another, as its own tile; one file refused for format, size or a
  failed request does not stop the rest. A limit refusal (429) stops the batch: nothing more is
  sent and the limit banner counts the photos not uploaded. Cancel stops after the photo being
  sent. On the web, files dropped anywhere on the gallery go the same way (`useFileDrop`).

## Languages

The interface is English and French (`src/i18n/`; see `docs/adr/0006-client-translations-and-error-text.md`).
The first visit follows the device language, the picker (signed-out footer, legal pages' header,
Account screen) overrides it and is remembered on the device. To add a language: copy `en.ts` (and `src/legal/en.ts`), translate them, and
add one entry to `languages.ts`. Never show a server sentence: errors go through `describeError`.

## Look and feel

Colours, type, spacing, radii and sizes come from `src/theme/tokens.ts` (the "Deep" chart, light
and dark looks); no other file under `src/` may hold such a literal (the lint fails on one).
Components read them through `useTheme()` / `useThemedStyles()`; the look follows the device, and
`useTheme().setAppearance('auto' | 'light' | 'dark')` overrides it and is remembered on the device.
Shared components live in `src/components/`. See `docs/adr/0007-client-theme-and-design-tokens.md`.
The app icon, splash and favicon are rendered from `assets/brand/*.svg` by
`scripts/build-brand-assets.sh`. Font and icon licences: `assets/licenses/`.

## Configuration

Copy `.env.example` to `.env`. The client holds only public values — the Supabase URL, the
publishable (anon) key and the API URL — and refuses to start with a secret/service-role key.
`EXPO_PUBLIC_*` values are compiled into the bundle, so change them and rebuild.

Optional `EXPO_PUBLIC_SENTRY_DSN` turns on scrubbed error reports to hosted Sentry (see
`docs/adr/0004-error-reporting.md`); unset, nothing is sent. Users can opt out with "Send anonymous
error reports" on the Account screen.

Optional `EXPO_PUBLIC_WEB_URL` is the web app's public origin (no trailing slash). Emailed links
(sign-up confirmation, password reset) always open the web app: the web build uses its own origin,
native builds this value, or Supabase's site URL when it is unset.

## Running it

```sh
npm ci
npm run web        # Expo dev server on http://localhost:8081
```

Or the static web build via Docker Compose from the repo root (reads `SUPABASE_URL`, the
publishable `SUPABASE_KEY` and `CLIENT_API_URL` from the root `.env`):

```sh
docker compose up --build api worker client   # client on http://localhost:8081
```

The API's `CORS_ALLOWED_ORIGINS` must include the client's origin (`http://localhost:8081` by
default).

The hosted Supabase project confirms emails on sign-up. Its Auth **Site URL** must be the client's
URL so confirmation links land back in the web app, which then signs the User in. Set it through
`PROD_SITE_URL` (see [`docs/deploy-supabase.md`](../docs/deploy-supabase.md)), not in the dashboard.

## Checks

```sh
npm run lint
npm run typecheck
npm test           # offline: Supabase and the API are faked
npm run api:check  # src/api/schema.d.ts matches openapi.json
```

## The generated API client

`src/api/schema.d.ts` is generated by [openapi-typescript](https://openapi-ts.dev) from
`openapi.json`, FastAPI's schema for `divevision/src/app/main.py`; `src/api/client.ts` wraps it
with `openapi-fetch`. Never edit either generated file by hand. After changing the API:

```sh
npm run api:update   # = api:export (poetry, writes openapi.json) + api:generate
```

CI fails when either is stale: pytest checks `openapi.json` against the app, and the `Client`
workflow checks `schema.d.ts` against `openapi.json`.

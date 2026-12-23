# DiveVision

DiveVision explores solutions for **underwater image restoration / enhancement**. The project
has two current strands of work:

1. **Experiment workflow** — testing and comparing underwater image enhancement models
   (currently [U-Shape Transformer](https://github.com/LintaoPeng/U-shape_Transformer_for_Underwater_Image_Enhancement)
   and [CE-VAE](https://github.com/iN1k1/ce-vae-underwater-image-enhancement)), benchmarked with
   MLflow against the LSUI and UIEB datasets.
2. **App serving the tested models** — early stage: a backend plus one Expo client (web first,
   mobile later) where Users upload underwater photos and compare them with their U-Shape
   Transformer enhancement. Social-network features and showing or sharing photo locations are **future work**,
   not part of the current scope.

## What exists today

- **Model wrappers** for U-Shape Transformer and CE-VAE (`divevision/models/`,
  `divevision/src/models/`), sharing a common `AbstractModel` interface
  (`divevision/src/models/abstract_model.py`).
- **A benchmark pipeline** (`divevision/src/test.py`) that runs each model against the LSUI and
  UIEB datasets, computes SSIM/PSNR metrics, and logs runs to MLflow.
- **A FastAPI server** (`divevision/src/app/main.py`) and an **arq worker**
  (`divevision/src/app/worker.py`) backed by Supabase (auth, photo storage, a `photos` table)
  and Redis. Clients sign in with Supabase directly and read their own photos from it (rows,
  storage objects, Realtime status updates — owner-only via RLS); the API verifies their
  Supabase access token and exposes only `POST /photos/` (store the original, queue its
  U-Shape Transformer enhancement, return the photo id at once), `GET /quota/` (the caller's
  usage of the two limits below), `DELETE /photos/{id}/`,
  `DELETE /account/` (full GDPR account erasure), and a shared-secret-gated
  `POST /leaderboard/` used by the benchmark pipeline to record scores. See
  `docs/adr/0002-async-enhancement-and-rls-boundary.md`.
- **An Expo client** (`client/`, web first): sign up/in, upload one or several photos, follow their status live,
  compare before/after, download or share the result, browse a gallery of my photos, delete a photo or my account. Its typed
  API client is generated from FastAPI's OpenAPI schema. See `client/README.md`.
- **Tests** for the models and the FastAPI app (`divevision/test/`).

## Roadmap (not implemented yet)

- Training a model from scratch (the README previously implied this existed — it does not; only
  inference over pretrained checkpoints is implemented).
- Publishing the Expo client to the app stores (EAS Build/Submit), hosting its web build,
  choosing among Enhancement Models in the app, and a leaderboard page.
- Social-network features and showing or sharing photo locations — explicitly out of scope until the above lands.

## Installation

### Prerequisites

- Python 3.12
- [Poetry](https://python-poetry.org/)
- Clone the repository

### Steps

1. `poetry install`
2. Download pretrained model weights: `./download_resources.sh`
   - This fetches only **model weights**, not the datasets (see below).
   - The CE-VAE checkpoint (`lsui-cevae-epoch119.ckpt`) is fetched from a GitHub Release asset
     on this repo (`cevae-checkpoint-v1` tag).
   - The U-Shape weights the app and the benchmark load, `generator_795_bn_recalibrated.pth`,
     come from a GitHub Release asset on this repo (`ushape-bn-recalibrated-v1` tag): the upstream
     checkpoint with its BatchNorm statistics re-estimated (the original only works in training
     mode).
   - Every download is checked against a pinned sha256; a mismatching file is deleted and the
     script stops. Loading U-Shape checks the checksum again, so a missing or different file makes
     the worker fail at startup.
3. Download the datasets yourself — **this is not automated by any script in this repo**:
   - [LSUI dataset](https://bianlab.github.io/data.html) — expected at `divevision/data/LSUI/`,
     with `GT/` and `input/` subdirectories (see `divevision/src/datasets/lsui_dataset.py`).
   - [UIEB dataset](https://li-chongyi.github.io/proj_benchmark.html) — expected at
     `divevision/data/UIEB/`, with `raw-890/` and `reference-890/` subdirectories (see
     `divevision/src/datasets/uieb_dataset.py`). Academic use only, per the dataset's terms.
4. Optional: regenerate `generator_795_bn_recalibrated.pth` instead of downloading it. This needs
   the upstream checkpoint, which `download_resources.sh` does not fetch: download
   [`saved_models.zip`](https://drive.google.com/file/d/19a_kDJTT5S96kzwQntEMhSxAPYw4xY2P/view)
   and unzip `saved_models/G/generator_795.pth` into
   `divevision/models/UShapeTransformer/saved_models/G/`. With the LSUI dataset in place, run
   `poetry run python -m divevision.src.recalibrate_u_shape` (about 6 minutes on CPU). It refuses
   an upstream file with an unexpected sha256, and warns if the result's sha256 differs from the
   published asset's; U-Shape then refuses to load it.
5. Try the notebook `divevision/notebooks/test_model.ipynb` to check that a model runs
   end-to-end, using the poetry environment.

## Running the benchmark

`divevision/src/test.py` runs both models against both datasets and logs metrics to MLflow.

> **Older MLflow runs are not comparable with new ones.** Earlier runs left both models in
> training mode (dropout on, BatchNorm on batch statistics, so results changed from run to run)
> and scored U-Shape's unnormalised output. Both models now run in eval mode, and U-Shape loads
> the recalibrated statistics and min-max normalises each output, the protocol the app uses.

The supported way to run this is via Docker Compose, which supplies the required environment
variables to each container itself:

1. Copy `.env_example` to `.env` and fill in the MLflow/Supabase/S3 variables it expects.
2. `docker compose up postgres-dev mlflow` to start the local Postgres stand-in and the MLflow
   tracking server (backed by it, or by a Supabase Postgres DB / S3-compatible storage in
   non-local environments).
3. `docker compose --profile benchmark up benchmark` to run the benchmark against that MLflow
   server.

`mlflow_server.sh` and `poetry run python -m divevision.src.test` no longer load `.env`
themselves — they expect the environment to already be populated (as Docker Compose's
`env_file` does), so running them directly outside of `docker compose` requires exporting the
`.env` variables into your shell first.

## Running the FastAPI server and worker

Fill in this app's own Supabase project variables (`SUPABASE_URL`, `SUPABASE_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `LEADERBOARD_SHARED_SECRET`) plus `REDIS_URL` and
`CORS_ALLOWED_ORIGINS` in `.env` — see `AGENTS.md` for why this is a separate Supabase project
from the MLflow tracking backend's. Validate `supabase/migrations/` locally with
`supabase start` (requires Docker) before relying on them. To apply the migrations and auth
settings to a hosted project, see [`docs/deploy-supabase.md`](docs/deploy-supabase.md).

Via Docker Compose (reads `.env` through `env_file`, no export needed), which starts the API,
the enhancement worker, and Redis:

```
docker compose up api worker
```

Or directly, with a Redis server reachable at `REDIS_URL`:

```
poetry run fastapi dev divevision/src/app/main.py
poetry run arq divevision.src.app.worker.WorkerSettings --custom-log-dict divevision.src.app.observability.ARQ_LOG_CONFIG
```

`GET /healthz` answers `200` whenever the API process is up. `GET /readyz` also checks that
Redis and Supabase answer, and returns `503` naming what did not. The worker refreshes a
heartbeat in Redis that `arq --check divevision.src.app.worker.WorkerSettings` looks for;
Docker Compose health-checks both services.

All endpoints except `/healthz`, `/readyz` and `/leaderboard/` need `Authorization: Bearer <Supabase access token>`.
`POST /photos/` (multipart `file`, JPEG or PNG) answers `202 {"id": ..., "status": "pending"}`;
the worker then sets the photo's `photos.status` to `completed` (with `processed_path` in the
`processedimages` bucket, and `thumbnail_path`: a JPEG with a long edge of at most 512 px, without
EXIF, next to it; null for Photos enhanced before thumbnails existed or whose thumbnail could not
be stored) or `failed` (with `failure_reason` `unreadable_image` or `internal_error`). At upload
the API also stores `original_thumbnail_path`, the same kind of thumbnail made from the Original
(EXIF orientation applied, no EXIF), so the gallery can show a photo that is still processing or
failed; it is null for photos uploaded before it existed or whose thumbnail could not be stored.
The Photo screen shows ~1600 px EXIF-free JPEG previews (about 300 kB) instead of the full-size
files: `original_preview_path` (made by the API at upload) and `preview_path` (made by the worker
with the Enhanced Image), in the `processedimages` bucket. The client loads the full-size files only
when the User downloads or shares them, and falls back to them for photos that have no preview
(uploaded before previews existed, or whose preview could not be stored; there is no backfill yet). While a
photo is `pending`/`processing`, a `retry_count` above 0 means the server hit a problem and is
retrying on its own; see `docs/adr/0002-async-enhancement-and-rls-boundary.md`.

At upload the API also reads the Original's EXIF capture date and GPS position and stores them on
the `photos` row as `captured_at` (the camera's local time as written, no time zone assumed),
`latitude` and `longitude`; each is null when the photo has none, when its EXIF is unreadable
(the upload still succeeds), and for photos uploaded before they existed. Owner-only like the rest
of the row; the Enhanced Image and the thumbnails carry none of it.

The Enhanced Image is a JPEG at the Original's size as displayed (EXIF orientation applied),
without any of its EXIF, GPS included, at JPEG quality 90. An Original whose long edge exceeds
4096 pixels is scaled down to it. See `docs/adr/0005-full-resolution-enhanced-image.md`.

Each User may keep `MAX_PHOTOS_PER_USER` photos (default 50) and upload `MAX_UPLOADS_PER_DAY`
photos per UTC day (default 10). Over either limit, `POST /photos/` stores nothing and answers
`429 {"detail": <message>, "code": "photo_limit_reached" | "daily_upload_limit_reached"}`, with
`Retry-After` for the daily limit. Deleting a photo frees room under the cap but does not give
a daily upload back. `GET /quota/` reports the same counts and limits
(`photos_stored`/`photos_limit`, `uploads_today`/`uploads_limit`) plus `resets_at`, the next
midnight UTC. See `docs/adr/0003-per-user-upload-quota.md`.

### Backfilling thumbnails (owner action)

Photos enhanced before thumbnails existed (migration `20261217090000`) have a null
`thumbnail_path`, so the gallery loads their full-size Enhanced Image instead. After applying that
migration to the hosted project, run once, from a machine or container with the API's `.env` (it needs
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`):

```
docker compose run --rm worker python -m divevision.src.app.backfill_thumbnails --dry-run
docker compose run --rm worker python -m divevision.src.app.backfill_thumbnails
# or, without Docker: poetry run python -m divevision.src.app.backfill_thumbnails
```

`--dry-run` only logs how many `completed` photos lack a thumbnail. The real run makes each
thumbnail from the stored Enhanced Image with the worker's own code, stores it next to it and
sets `thumbnail_path`, then logs `found`, `done` and `failed` counts. It is safe to interrupt and
to re-run: photos that already have a thumbnail are never touched, and a photo that failed (logged
with its id) is simply picked up again by the next run. The exit code is `1` if any photo failed,
`2` if the photos could not be listed. It can run while the API and worker are live.

### Logs and error reporting

The API and the worker log one JSON object per line to stderr (`time`, `level`, `service`,
`logger`, `message`). Lines from a request carry `request_id` (also returned as the
`X-Request-ID` response header); lines from a job carry `job_id`, which is the photo id, as
does the API's `job_queued` line. The numbers to watch come from the `event` field:

| Number | Where |
|---|---|
| Queue depth (waiting, deferred or running jobs) | `queue_depth` on `event=queue_depth`, logged by each worker every minute |
| Job duration | `duration_ms` on `event=job_finished` (one per attempt; filter `job=enhance_photo`) |
| Failed jobs | count of `event=job_finished` with `outcome` `failed`, `error` or `cancelled`, plus `event=photo_failed` (photos the sweep gave up on) |

`cancelled` also covers a job interrupted by a worker restart, which arq runs again.

Errors are reported to Sentry only when `SENTRY_DSN` is set (`SENTRY_ENVIRONMENT` and
`SENTRY_RELEASE` are optional). Use hosted Sentry's free tier with a project in the **EU
region**; moving to a self-hosted GlitchTip only means changing the DSN. Reports are scrubbed
before they leave the process: no request headers, cookies, bodies or query strings, no local
variables, emails or tokens, and the Supabase user id is **omitted** (not hashed). Keep the
project's server-side data scrubbing on too. The logs themselves stay on the host and are not
scrubbed this way.

### Deployment notes

- **Owner action at deployment:** point an external uptime check (any hosted monitor) at
  `https://<api host>/healthz`, so an outage is noticed even when the host is down.
- **Owner action at deployment:** create the Sentry project (EU region) and set `SENTRY_DSN` (and
  `CLIENT_SENTRY_DSN` for the web client's reports; see `client/README.md`).
- The reverse proxy in front of the API **must enforce a request body limit**. The API rejects
  photos over 25 MiB (`MAX_UPLOAD_BYTES`), but only after the whole multipart body has been
  received and spooled, so it does not protect against huge requests. Set the proxy limit
  slightly higher, to leave room for the multipart framing: 26 MiB (nginx
  `client_max_body_size 26m;`, Caddy `request_body { max_size 26MiB }`).

## Running the client

See `client/README.md`. In short: fill `SUPABASE_URL`, the publishable `SUPABASE_KEY` and
`CLIENT_API_URL` in `.env`, then `docker compose up --build api worker client` serves the web
build at http://localhost:8081 (the API's default CORS origin). For development, copy
`client/.env.example` to `client/.env` and run `npm ci && npm run web` in `client/`.

## Running tests

```
poetry run pytest
```

The default run is offline; it also fails if `client/openapi.json` no longer matches the API
(regenerate with `npm run api:update` in `client/`). The client's own offline checks are
`npm run lint`, `npm run typecheck`, `npm test` and `npm run api:check` in `client/`.
`divevision/test/test_rls_integration.py` proves the owner-only
access rules (rows, storage, Realtime) against a local Supabase stack and skips unless
`SUPABASE_TEST_URL`, `SUPABASE_TEST_ANON_KEY` and `SUPABASE_TEST_SERVICE_ROLE_KEY` are set —
see its docstring for running it after `supabase start`.

## Resources

- **U-Shape Transformer for Underwater Image Enhancement.** Peng L., Zhu C., Bian L., 2021.
  [Github](https://github.com/LintaoPeng/U-shape_Transformer_for_Underwater_Image_Enhancement) —
  [Paper](https://arxiv.org/abs/2111.11843)
- **CE-VAE: Capsule Enhanced Variational AutoEncoder for Underwater Image Enhancement.** Pucci R.,
  Martinal N., 2024.
  [Github](https://github.com/iN1k1/ce-vae-underwater-image-enhancement) —
  [Paper](https://arxiv.org/pdf/2406.01294v2)

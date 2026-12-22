# Telegram Serverless migration audit

Repository: FullDozzer/FullDozzer
Source branch: main
Audit branch: migration/serverless-audit
Status: discovery only; no production code or runtime configuration changed.

## Executive summary

This is a substantial Python 3.11 / aiogram 3.31 application, not a small command bot. The main entry point is `bot.py` (13,185 lines; approximately 506 KB in the current GitHub response). Supporting Python modules include `college.py`, `menu_art.py`, `schedule_icons.py`, and `staff_directory.py`.

The README describes these capabilities:
- Schedule lookup for 73 college groups and staff schedules.
- Group selection and schedule lookup by date.
- Independent subscriptions for groups and teachers.
- Change monitoring and notifications.
- PNG schedule/menu/analytics/announcement cards.
- Study-hours history, teacher rankings, and workload graphs.
- A moderated “Cheats” content library with folders and subscriptions.
- Paid broadcasts and Telegram payments.
- Admin moderation and one-time announcement delivery.

Dependencies in requirements.txt:
- aiogram==3.31.0
- aiohttp==3.14.3
- beautifulsoup4==4.15.0
- Pillow==12.3.0
- python-dotenv==1.2.3

## Runtime architecture found

- Startup uses aiogram Dispatcher polling (`dp.start_polling(bot)`).
- A long-running `schedule_monitor` coroutine loops forever and sleeps for CHECK_INTERVAL (default 300 seconds).
- A separate announcement task can be started on boot.
- SQLite is opened through `sqlite3.connect` with WAL and busy timeout.
- The database path defaults to `data/bot.db`; generated images and analytics cache are also stored under DATA_DIR.
- HTML schedule pages are parsed with BeautifulSoup.
- PNG output is generated with Pillow and local font/image assets.
- The bot uses Asia/Yekaterinburg as its fixed timezone.

## Database discovery

The source contains 23 CREATE TABLE statements (including migration/rebuild tables). The table declarations/creation statements found include:

`bot_meta`, `lesson_history_v2`, `user_settings_v2`, `subscribers`, `schedule_state`, `schedule_notifications`, `subjects`, `lesson_history`, `lesson_backfill_days`, `birthday_notifications`, `rate_limit_state`, `user_settings`, `teacher_subscribers`, `schedule_cache`, `study_jobs`, `broadcasts`, `cheat_folders`, `cheats`, `cheat_folder_subscribers`, `cheat_search_state`, `cheat_drafts`, `announcement_deliveries`, `announcement_runs`.

The live `data/bot.db` is not present in the Git repository; `data/` contains only `.gitkeep`. Data migration therefore requires a separately obtained, consistent database export from the current host. Do not commit the production database to Git.

## Telegram Serverless constraints relevant to this project

The Serverless runtime executes JavaScript modules in an isolated V8 environment. Runtime modules can import only the platform SDK and project modules; arbitrary npm packages and local filesystem access are unavailable. The platform supplies an SQLite-backed database, Telegram Bot API access, outbound HTTP, key-value storage, and background tasks.

Consequences:
1. Python/aiogram code must be ported to JavaScript; this is not a direct deployment.
2. BeautifulSoup parsing must be replaced with a supported parser strategy or a carefully tested project-local parser. No npm parser can be assumed at runtime.
3. Pillow image rendering and local font/file access cannot be carried over directly. This is a major parity decision: find a compatible rendering route or explicitly agree on a fallback before removing image cards.
4. The perpetual polling loop must be redesigned as scheduled/background tasks. The monitor currently checks all groups and monitored teachers every five minutes; workload, concurrency, retries, and duplicate-notification protection need explicit design.
5. aiogram FSM and in-memory state must be mapped to durable database records or Serverless KV.
6. Existing SQLite schema/data migration must preserve IDs, unique constraints, indexes, timestamps, and idempotency semantics. Foreign-key behavior must be checked against the platform database capabilities.
7. Payments, moderation, subscriptions, and announcement delivery need dedicated regression tests. Production broadcast/payment actions must remain disabled during migration testing.

## Recommended migration sequence

### Phase 0 — finish discovery
- Enumerate every aiogram message/callback/payment handler and every update type used.
- Extract the exact schema, indexes, migrations, and SQL access patterns.
- Identify all uses of filesystem, Pillow, local assets, BeautifulSoup, aiohttp, threading, asyncio tasks, and in-memory caches.
- Inventory external HTTP endpoints and response formats.
- Obtain a sanitized, consistent database export outside Git.

### Phase 1 — parity specification
Create a feature matrix with source handler/function, target Serverless module, persistence requirements, side effects, and test cases. Mark image-card rendering as a blocking architecture decision.

### Phase 2 — Serverless skeleton
Create the JavaScript project structure, SDK imports, schema, shared libraries, and update handlers on this branch. Keep the existing Python application intact.

### Phase 3 — data and business logic
Migrate database tables in reviewed increments; build an idempotent importer; port parsers, schedule logic, subscriptions, and notification delivery. Move recurring work to scheduled tasks and queued tasks.

### Phase 4 — presentation and integrations
Resolve PNG rendering parity; port payments, moderation, file handling, and all callback flows. Never send live broadcasts during tests.

### Phase 5 — validation and cutover
Run unit/integration tests and controlled Telegram tests using a separate test bot if possible. Compare old/new outputs and database invariants. Cut over only after approval; retain the old host and a verified database backup for rollback.

## Safety rules

- Never write tokens, passwords, provider secrets, or production IDs into source files.
- Never commit the live SQLite database.
- Never change the `main` branch as part of this migration.
- Never disable the current host or switch the production bot webhook/polling until the owner explicitly approves the cutover.
- Do not claim feature parity until each feature has a test and a passing result.


## Owner decision: preserve all PNG image-card designs

The repository owner explicitly selected full visual preservation. Do not replace PNG cards with text messages as a migration shortcut. The following visual outputs are in scope:
- Daily group/staff schedule cards (1080 px wide, dynamic height, supersampled rendering).
- Status/change-summary cards (1280 px wide).
- Analytics, teacher workload/ranking charts, menu and announcement graphics wherever generated by the current Pillow code.
- Existing palette, typography, spacing, icons, line wrapping, layout validation, and image output behavior.

### Current renderer implementation facts

The schedule renderer is a custom Pillow layout/rasterization engine, not a trivial template:
- It measures text using Pillow FreeType font metrics through a `Pen` abstraction.
- It uses Inter font files with DejaVu fallbacks from `FONTS_DIR`.
- It supersamples at 2x and downsamples with LANCZOS.
- It uses custom synthetic italic transforms, text wrapping/truncation, layout operations, and bounding-box validation.
- Schedule canvas width is 1080 px; height is dynamically computed, with an absolute maximum of 4000 px.
- The status-card canvas width is 1280 px.
- Lucide-style SVG icons are drawn through project code.
This means a naive HTML-to-image rewrite is not guaranteed to preserve the existing visual output.

### Required architecture investigation before implementation

The Serverless runtime is not a Pillow-compatible Python environment and does not provide a general local filesystem. Preserve design by evaluating these options with a small visual proof-of-concept:

A. External rendering worker/service:
- Port the renderer to a separately deployed image-rendering service that supports a deterministic graphics stack and the exact font/icon assets.
- Serverless sends a normalized render payload; worker returns PNG bytes or a short-lived HTTPS image URL.
- Serverless sends the resulting image through Telegram Bot API.
- Define authentication, timeouts, retry policy, payload size limits, cache keys, rate limits, privacy boundaries, and service availability.
- This is the strongest candidate for fidelity, but introduces an independently operated service and possible cost.

B. Pure SVG generation inside Serverless:
- Reimplement the layout engine as SVG string generation using only runtime-supported language features, then deliver SVG through a compatible rasterization service or other officially supported path.
- Do not assume the runtime or Telegram accepts SVG as a sendPhoto upload. Confirm the conversion/delivery mechanism first.
- Must compare rendered outputs against the current Pillow renderer; SVG text metrics and font availability can cause layout drift.

C. Remote browser/image rendering:
- Evaluate only if an allowed, reliable remote renderer can preserve exact fonts, icons, dimensions, and output format. Avoid undocumented browser APIs or runtime dependencies.

### Acceptance criteria for image parity

Before replacing any production image path:
1. Build a representative golden dataset from sanitized schedule/status/analytics inputs.
2. Generate reference PNGs using the existing Python renderer.
3. Generate candidate PNGs with the proposed renderer.
4. Compare dimensions, text content, clipping, line breaks, colors, spacing, icon placement, and perceptual image differences.
5. Manually review dense schedules, long teacher names, multi-subgroup lessons, cancellations, added/changed lessons, empty days, and maximum-height cards.
6. Keep the existing renderer available until parity is accepted.
7. Do not commit proprietary font files or generated production images unless repository licensing and size constraints are checked.

### Current decision and implementation gate

Decision: PRESERVE PNG designs fully.
No text-only fallback is authorized for existing image-card features.
Do not start a broad renderer rewrite until a proof-of-concept establishes a technically supported PNG delivery route and a measured fidelity baseline. If external rendering is required, document hosting, cost, credentials, operational ownership, and failure behavior before implementation.


## Follow-up verification: official runtime documentation and renderer inventory

The official Telegram Serverless documentation was checked during this audit:
- Runtime modules execute in an isolated V8 environment.
- Runtime imports are limited to the platform SDK and project modules; arbitrary npm packages and filesystem access are unavailable.
- Outbound HTTP is provided through the SDK `fetch`.
- Background tasks and cron schedules are available; cron time is UTC and scheduled task runs can be skipped if a previous run is still executing.
- Telegram Bot API uploads use `InputFile` with `Uint8Array`; the documented photo upload limit is 10 MB per photo.
- The documentation does not describe a native Canvas API, Pillow-compatible renderer, SVG rasterization facility, or local font loading. Therefore no in-runtime PNG rendering path is currently verified.

A separate renderer inventory is now documented in [PNG_RENDERER_INVENTORY.md](./PNG_RENDERER_INVENTORY.md). It identifies the renderer modules, render functions, photo-send call sites, the JPEG menu-card path, and the proposed authenticated HTTP adapter boundary.

This confirms the recommended next step: preserve the existing Python/Pillow renderer behind a small authenticated HTTP service and prove binary upload from a Serverless test handler before porting the image-producing bot features. The renderer service is a separate hosting component and is not yet deployed or selected with a provider.

Official documentation: https://core.telegram.org/bots/serverless/

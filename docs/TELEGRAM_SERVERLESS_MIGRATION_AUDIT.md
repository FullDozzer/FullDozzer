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

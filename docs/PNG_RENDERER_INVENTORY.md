# PNG renderer inventory

Repository: FullDozzer/FullDozzer  
Branch: migration/serverless-audit  
Status: source inventory only; no runtime behavior changed.

## Confirmed renderer modules

| Module | Responsibility | Runtime dependencies |
|---|---|---|
| `bot.py` | Main schedule, status, analytics, teacher ranking, announcement and group-info cards; dispatches generated photos | Pillow, local fonts/assets, filesystem paths, aiogram file upload |
| `menu_art.py` | 1280×720 branded menu cards, logo masks, scene crop, text chip, JPEG byte output | Pillow, `assets/logo`, `assets/menu`, `fonts` |
| `schedule_icons.py` | Parses vendored SVG path geometry and rasterizes tinted icons into cached bitmaps | Pillow, XML parser, local `assets/icons/*.svg` |
| `staff_directory.py` | Teacher directory/search; not a renderer | Python data/normalization logic |

## Renderer functions and photo delivery call sites in bot.py

Line numbers are from the audited branch snapshot and should be rechecked after edits.

- `render_schedule_image` — line 7165; writes PNG at line 7254.
- `render_status_image` — line 7617.
- Generic card renderer `card_height` — line 7750; writes PNG at line 7917.
- `render_workload_chart` — line 7942; writes PNG at line 8145.
- `render_top_teachers_image` — line 8156; writes PNG at line 8293.
- `render_announcement_image` — line 8382; writes PNG at line 8516.
- `render_group_info_image` — line 8946; writes PNG at line 8988.
- `menu_card_path` — line 9074; persists bytes from `menu_art.menu_card_bytes`.
- `_send_photo` / `_send_photo_file` — lines 9020 and 9352; shared photo-delivery path.
- Additional direct photo sends exist around lines 8526, 8684, 10575 and 12726. Each must be classified before replacing the upload abstraction.

## Important implementation characteristics

- Schedule drawing is operation/layout based: text measurement, line wrapping, truncation, synthetic italic, supersampling, and bounds validation are part of the output contract.
- SVG icons are not sent as SVG. Project code parses SVG path commands and rasterizes them with Pillow.
- Menu cards are composed from static JPG scenes plus dynamically rendered logo/title chips. Their byte helper returns optimized progressive JPEG, unlike most other cards which are PNG.
- Several renderers persist images to disk and reuse path-based caches. A remote renderer will need an explicit cache key and a replacement for local path assumptions.
- Photo upload code uses aiogram `FSInputFile`; the Serverless SDK instead documents `InputFile(Uint8Array, filename, options)` and `api.sendPhoto`. The adapter must preserve captions, reply markup, and media identifiers.

## Porting boundary

Do not translate Pillow primitives one-for-one until the rendering execution environment is chosen. First extract a renderer-neutral scene description from the business logic, or keep the current Python renderer behind a small authenticated HTTP service. The latter is the lowest-risk route to pixel-level fidelity because it retains Pillow, FreeType, local font files and the existing icon rasterizer.

The renderer service is a separate deployment and operational dependency. It needs authentication, request validation, bounded payloads, deterministic versioning, timeouts, retry/idempotency policy, output-size checks, and health monitoring. Do not expose it publicly without request authentication.

## Serverless documentation facts checked

The official Serverless documentation describes an isolated V8 runtime with only the platform SDK and project modules available; it explicitly says there are no npm packages, no filesystem, and network access only through the SDK's `fetch`. It documents `Uint8Array`/BLOB and `InputFile` uploads, and a 10 MB Bot API photo upload limit. It does not document a native canvas, Pillow-compatible renderer, SVG rasterizer, or local font facility. Therefore this repository has no confirmed in-runtime route to preserve its current Pillow output. This is a documentation gap, not proof that no future platform capability can exist.

## Next implementation gates

1. Obtain representative sanitized source inputs and reference output images from the existing host; the Git repository does not contain the live database.
2. Run the existing renderer locally and create a golden set covering dense/empty schedules, cancellations, long names, analytics and menus.
3. Build a minimal authenticated HTTP renderer adapter around the unchanged Python rendering functions.
4. Verify Serverless outbound request, binary response handling, `InputFile` upload, Telegram photo size, and timeout behavior with a separate test bot.
5. Compare candidate outputs against golden PNG/JPEG references before migrating any photo-producing handler.
6. Only after the renderer adapter is proven, begin porting bot handlers and schema in isolated increments.

No production token, database, or live user data belongs in this branch.

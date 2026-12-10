# Testing: verified matrix, Parts 0 to 4

Last full run: 2026-12-10, after Part 4 (Phase A re-audit fixes and Phase B lifecycle). Every row below was
observed passing in that run; nothing here is inferred.

## Gate

| Check | Command | Result |
|---|---|---|
| Types | `pnpm typecheck` | clean (shared, api incl. `tsconfig.node.json`, web) |
| Lint | `pnpm lint` | `eslint . --max-warnings 0`, exit 0 |
| Unit and integration | `pnpm test` | **261 passed**: shared 47, api 161, web 53 |
| Build | `pnpm build` | wrangler dry-run 1288.98 KiB (gzip 233.27); vite build OK |
| Migrations | `pnpm db:migrate:local` | 0004, 0005, 0006 applied; rerun: "No migrations to apply" |

Build notes: entry chunk 444.87 kB vs 442.09 kB before Part 4 (+2.8 kB). `qrcode` (`browser-*.js`, 23 kB) and
`jsqr` (130 kB) are lazy chunks. The only size warning is the `maplibre-gl` chunk (973 kB; 985 kB before Part 4).
Measure bundle sizes with `VITE_API_URL` set: without it `api-client.ts` throws at top level and the bundler drops
most of the app, which gives a misleading ~250 kB entry.

## Suites

| Part | Suite | Tests | Covers |
|---|---|---|---|
| 0 | `apps/api/src/app.test.ts` | 17 | `/health` headers + request id, CORS allow-list, `/ready` 503 without leaks, AppError mapping, 404 envelope |
| 0 | `packages/shared/src/public-id.test.ts` | 13 | Crockford Base32 IDs, pattern |
| 1 | `packages/shared/src/spatial/spatial.test.ts` | 28 | perimeter, zones, snapping (vendor geo.js) |
| 1 | `apps/api/src/test/spatial-api.test.ts` | 25 | idempotent seed, catalog, resolve (inside/outside), map feed without private columns, publicRead |
| 1 | `apps/web/src/features/map/campus.test.ts` | 13 | campus search, corrected names and notices, floor sections, entrances |
| 1 | `apps/web/src/pwa/sw.test.ts` | 4 | network-first with 4 s cached fallback |
| 2 | `apps/api/src/test/auth-api.test.ts` | 17 | Google audience, Turnstile, origin check, publicRead, refresh rotation and reuse revoke, logout, dev login gate |
| 2 | `apps/api/src/test/rbac.test.ts` | 7 | `requireRole`, `requireResolverScope` |
| 2 | `apps/api/src/shared/escrow.test.ts` | 5 | reporter HMAC, AES-GCM escrow, public projection |
| 2 | `apps/web/src/lib/session.test.ts` | 5 | in-memory token, single 401 retry |
| 3 | `apps/api/src/test/issues-api.test.ts` | 10 | create, replay, escrow, Turnstile, 10/24 h |
| 3 | `apps/api/src/test/uploads-api.test.ts` | 14 | presign auth, upload token and size checks, magic bytes, JPEG/MP4 metadata scrub |
| 3 | `apps/api/src/test/append-only.test.ts` | 6 | migration 0001 triggers |
| 3 | `apps/web/src/features/report/{details,media,outbox}` | 17 | step rules, resize + EXIF strip, audit strip, face-blur timeouts, IndexedDB outbox |
| A | `apps/api/src/test/pseudonymity.test.ts` | 6 | NULL author FK, CHECK constraint, per-issue voter HMAC, per-object upload tag, keyed email hash |
| A | `apps/api/src/test/auth-hardening.test.ts` | 4 | JWKS refetch on unknown `kid` (+ throttle), keyed hash, legacy SHA-256 upgrade |
| A | `apps/api/src/test/evidence-access.test.ts` | 10 | 206/416/`Accept-Ranges`, signed links, forged/expired/moved/over-long sig 403 |
| A | `apps/web/src/features/map/canvas/floorBlocks.test.ts` | 5 | floor × 3.2 m heights, no storey overlap, `/map` deep link |
| B | `apps/api/src/test/duplicates.test.ts` | 9 | ≤25 m outdoor, linked categories, 30-day window, same anchor + floor, different floor not merged |
| B | `apps/api/src/test/observe.test.ts` | 10 | 1 per user, creator/assignee refused, races, OBSERVATION photo, 30/h, Turnstile |
| B | `apps/api/src/test/lifecycle.test.ts` | 12 | matrix, instant-fix note, AFTER gate, note-proof categories, override, archive reason, races |
| B | `apps/api/src/test/verify.test.ts` | 9 | resolver self-verify 403, 1 vote/cycle, Verified Resolved, creator 48 h, auto-reopen, CHRONIC_REOPEN, 7-day window |
| B | `packages/shared/src/lifecycle.test.ts` | 6 | transition matrix, progress stages, schemas |
| B | `apps/web/src/features/scan/scan.test.tsx` | 5 | scan targets (no open redirect), status strip, progress bar |
| B | `apps/web/src/lib/errors.test.ts` | 4 | 4xx wording kept, 5xx never leaks |

## Required invariants and where they are proven

| Invariant | Test |
|---|---|
| Pseudonymous `issue_reports.author_user_id = NULL` | pseudonymity: "stores no author FK…", "CHECK constraint" |
| Keyed `email_hash` HMAC | pseudonymity "users.email_hash"; auth-hardening "keyed email hash" |
| JWKS unknown-`kid` refresh | auth-hardening "refetches once…", "throttles…" |
| Evidence `206` on `Range` | evidence-access "byte ranges" (5 cases) |
| Signed URL works with `PUBLIC_READ_ENABLED=false`; forged/expired 403 | evidence-access "private campus mode" |
| ≤25 m outdoor; same anchor + floor indoor; different floor not merged | duplicates |
| `I saw it too`: 30/h, 1 per user, creator cannot double-upvote | observe |
| Rejections: Open→Resolved without note, Resolved without AFTER (physical), Archived without reason | lifecycle "state-machine rejections" |
| Resolver self-verify 403; 1 vote/cycle; disputes ≥2 → Reopened; reopen ≥3 → CHRONIC_REOPEN | verify |

## Live smoke (headless Chrome over DevTools protocol)

The Chrome extension was not connected, so the smoke ran in a local headless Chrome via a raw DevTools-protocol script.
API: `wrangler dev --var PUBLIC_READ_ENABLED:false` (unauthenticated `/api/issues/map` → 401 confirmed). Web: Vite dev.

| # | Viewport | Step | Result |
|---|---|---|---|
| 1 | 1280×800 | Dev sign-in as Student | PASS |
| 2 | 1280×800 | `/report`: photo → Ramaapa floor 2 → Water: duplicate banner lists the fixture "Same floor (Floor 2)", submit blocked | PASS |
| 3 | 1280×800 | "This is a separate issue" → submit → new ID | PASS |
| 4 | 1280×800 | `/i/:id`: BEFORE `<img>` decoded from a `?exp&sig` URL in private mode; QR rendered (480 px) | PASS |
| 5 | 1280×800 | "I saw it too" on the fixture: 1 → 2 | PASS |
| 6 | 1280×800 | Resolver: In progress → Resolved with an AFTER photo; BEFORE/AFTER slider shows both, divider moves | PASS |
| 7 | 1280×800 | Student "Still broken" → stays Resolved; Faculty "Still broken" → auto-Reopened, SLA "due in 24 hours", REOPENED in History | PASS (run twice: second run reached cycle 3, reopen count 2) |
| 8 | 1280×800 | `/scan` manual: unknown ID → "Issue not found" card; lowercase known ID → issue page | PASS |
| 9 | 1280×800 | `/scan` gallery: issue QR tag decoded → issue page (native `BarcodeDetector`; jsQR path not exercised in this Chrome) | PASS |
| 10 | 1280×800 | Location sticker QR → `/report?anchor=relation/3169451&floor=4&room=W-412` with floor 4 and room W-412 filled | PASS |
| 11 | 1280×800 | `/map?to=…` Navigate: walking route from Main Gate (12 min, 971 m); 3D on | PASS |
| 12 | 1280×800 | 3D floor blocks for floor 2 and floor 7 at different heights inside translucent Ramaapa | PASS (visual) |
| 13 | 390×844 | `/i/:id` stacks vertically, `/scan` has no horizontal scroll | PASS |

Smoke-found defects fixed before the final run: floor blocks hidden by building depth (now drawn before `buildings-3d`);
header controls pushed off-screen at 390 px; idle `<video>` showing as a black box on `/scan`; `.visually-hidden`
only defined in the lazily loaded report stylesheet. All test rows, sessions, rate-limit hits, dev accounts and the
6 R2 objects created by the smoke were removed afterwards (local D1 and local R2 only).

## Not covered

- iOS Safari playback itself (the `Range` behaviour it needs is tested at the HTTP level).
- jsQR fallback decoding in a browser without `BarcodeDetector` (Firefox, iOS Safari).
- Light theme screenshots; screen-reader pass.

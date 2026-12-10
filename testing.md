# Testing: verified matrix, Parts 0 to 6

Last full run: 2026-12-10, after Part 6 (pulse, reports, profiles, directory, moderation, merge, admin). Every row
below was observed passing in that run; nothing here is inferred.

## Gate

| Check | Command | Result |
|---|---|---|
| Types | `pnpm typecheck` | exit 0 (shared, api incl. `tsconfig.node.json`, web) |
| Lint | `pnpm lint` | `eslint . --max-warnings 0`, exit 0 |
| Unit and integration | `pnpm test` | **327 passed**: shared 51, api 214, web 62 |
| Build | `pnpm build` | wrangler dry-run 1381.02 KiB (gzip 254.49); vite build OK |
| Migrations | `pnpm db:migrate:local` | 0008 applied (14 commands); rerun: "No migrations to apply". All 9 also apply from empty |
| Seed | `pnpm db:seed` twice | 5 new directory services (37 contacts), then 0 |

Build notes: entry chunk 457.74 kB (450.57 kB after Part 5). Recharts is only in the lazy `PulsePage` chunk
(437.02 kB). Other Part 6 pages are lazy, 0.7 to 6.4 kB each. The only size warning is the existing `maplibre-gl`
chunk (973 kB). Measure bundle sizes with `VITE_API_URL` set: without it `api-client.ts` throws at top level and the
bundler drops most of the app.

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
| 2, 6 | `apps/web/src/lib/session.test.ts` | 10 | in-memory token, single 401 retry, watchlist cleared on a dead session (R16) |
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
| B | `apps/api/src/test/lifecycle.test.ts` | 12 | matrix, instant-fix note, AFTER gate, note-proof categories, two-moderator override, archive reason, races |
| B | `apps/api/src/test/verify.test.ts` | 9 | resolver self-verify 403, 1 vote/cycle, Verified Resolved, creator 48 h, auto-reopen, CHRONIC_REOPEN, 7-day window |
| B | `packages/shared/src/lifecycle.test.ts` | 6 | transition matrix, progress stages, schemas |
| B | `apps/web/src/features/scan/scan.test.tsx` | 5 | scan targets (no open redirect), status strip, progress bar |
| B | `apps/web/src/lib/errors.test.ts` | 4 | 4xx wording kept, 5xx never leaks |
| 5 | `apps/api/src/test/triage.test.ts` | 9 | scope, 403 bulk-ack, priority order, SLA at filing, ticket link, Wrong Zone transfer |
| 5 | `apps/api/src/test/sla-sweep.test.ts` | 10 | 100%/150% tiers, rerun writes nothing, 14-day pause cap and refund, reopen alerts, USER_TAP, seed, cron handler |
| 5 | `apps/api/src/test/notifications.test.ts` | 8 | In-App Only, digest once, retry, > 50 batching, pseudonymity, inbox ownership |
| 5 | `packages/shared/src/sla.test.ts` | 4 | schedule, progress states, pause and close freeze, priority |
| 5 | `apps/web/src/lib/watchlist.test.tsx` | 3 | local watchlist, SLA badge wording |
| 6 | `apps/api/src/test/moderation.test.ts` | 7 | 3-flag hide, duplicate flag 409, restore, reject + takedown, suspension 403 on writes, no escrow unmasking |
| 6 | `apps/api/src/test/merge.test.ts` | 7 | reports/media transfer, recount, circular and cross-zone refusal, flat chains, no re-voting |
| 6 | `apps/api/src/test/insights.test.ts` | 12 | insufficient sample, CSV PII + formula guard + paging, private mode, profiles, directory, contact verify, spatial status |
| 6 | `apps/web/src/features/map/search.test.ts` | 1 | `/map?zone=&category=` drill-down parsing |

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
| High + corroborated + overdue ranks above a fresh Low | triage "priority" |
| MHOST resolver sees only MHOST; ACAD bulk-ack 403; transfer keeps `public_id` and `sla_due_at` | triage |
| Tier 2 at 100%, Tier 3 at 150%, once each; `WAITING_PARTS` pauses at most 14 days | sla-sweep |
| Reopen / CHRONIC_REOPEN writes `escalation_logs` and notifications (R4) | sla-sweep "reopen alerts" |
| No user-linked row for pseudonymous reporters or observers | notifications "pseudonymity" |
| 3 distinct flags hide media; duplicate flag refused; suspended user 403 | moderation "flagging", "suspension" |
| Merge moves reports and media, recounts, refuses loops and unconfirmed cross-zone | merge |
| One moderator cannot approve their own override | lifecycle "two different moderators" |
| `< 5` closed → no median; CSV has no PII and neutralises `=cmd` | insights "pulse", "thematic reports and CSV" |
| Contact PATCH stamps `verified_at`; directory shows it | insights "directory and contact verification" |
| Watchlist cleared when the session expires | session "anonymous watchlist (audit R16)" |

## Live smoke, Part 6 (headless Chrome over DevTools protocol, 51/51)

API: `wrangler dev --persist-to <empty throwaway directory>` (migrated and seeded there), deleted afterwards; the real
local database received no test rows. Web: Vite dev.

| # | Viewport | Step | Result |
|---|---|---|---|
| 1 | 1280×800 | Third distinct flag hides the photo; it is not fetched until "Show anyway" | PASS |
| 2 | 1280×800 | `/admin` shows the flagged report; Restore empties the queue | PASS |
| 3 | 1280×800 | `/admin` merge; `/i/<source>` says "Merged into"; target holds both photos | PASS |
| 4 | 1280×800 | `/admin/spatial` 162 / 76; edit and verify a contact; `/directory` shows "Verified" | PASS |
| 5 | both | `/pulse`, `/reports`, `/reports/drinking-water`, `/zones`, `/zones/MHOST`, Ramaapa and 5th Block profiles, `/directory`, `/admin`, `/admin/spatial`, `/my-reports`, `/report`, `/map`, `/i/:id`: render, no horizontal overflow | PASS |
| 6 | both | Bottom tabs only below 1024 px; the map sheet sits above them | PASS |
| 7 | 1280×800 | Zone bar drills down to `/zones/MHOST`; CSV downloads with the exact header and no names or free text | PASS |
| 8 | 1280×800 | "Report wrong contact info"; block "Report an issue here"; override requested and not self-approvable | PASS |
| 9 | 1280×800 | Cookies cleared (expired session): anonymous watchlist removed | PASS |
| 10 | both | No console errors, no uncaught exceptions, no 5xx in the API log | PASS |

Smoke-found defects fixed: chart axis labels were nearly invisible (Recharts paints ticks with the axis `stroke`);
the new home link in the title was invisible but focusable on phones.

## Live smoke, Part 5 (headless Chrome over DevTools protocol)

API: `wrangler dev --test-scheduled --persist-to <throwaway copy of .wrangler/state>`. Web: Vite dev.

| # | Viewport | Step | Result |
|---|---|---|---|
| 1 | 1280×800 | Student files a High water issue through `/report` (photo, hostel floor 2) | PASS |
| 2 | both | Scoped resolver `/triage`: priority 40 card above a Low one (filed over the API); no horizontal overflow | PASS |
| 3 | 390×844 | Select, bulk Acknowledge; ticket number + parts date → Under review, "Paused until" | PASS |
| 4 | 390×844 | AFTER photo + Mark resolved; the card leaves the active queue | PASS |
| 5 | both | Student `/my-reports`: Verify fix, parts and acknowledge notices; unread badge on screen | PASS |
| 6 | both | `/i/:id`: SLA badge, tier ladder, "Know your zone" placeholder card, Verify fix offered | PASS |
| 7 | server | `/__scheduled` twice on an issue aged to ~160%: Tier 2 and 3 logs, then `escalated: 0` | PASS |
| 8 | 390×844 | In-app only, Mark read, manual escalate tap | PASS |
| 9 | 390×844 | Anonymous "I saw it too" → This device only, not Watching; cleared on sign-out; signed-out `/triage` refuses | PASS |
| 10 | server | Ticket + pause rerun over the live API after the final `updateTicket` change | PASS |

Defect found and fixed during the smoke: at 390 px the "My reports" link and unread badge were clipped (now "Mine",
role badge hidden under 560 px). The smoke ran on a copy of local D1/R2, deleted afterwards; the real local database
holds only the seeded contacts from this run.

## Live smoke, Part 4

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

- The second moderator's Approve button and "Suspend author" in a browser (dev sign-in has one moderator; both API-tested).
- Part 6 pages in the light theme (chart colours were checked with a validator, not viewed).
- Real email or push delivery (stub only) and the 08:00 IST digest firing on a real schedule.
- The Part 5 screens in the light theme, and the `/triage` admin zone filter in a browser (API-tested).

- iOS Safari playback itself (the `Range` behaviour it needs is tested at the HTTP level).
- jsQR fallback decoding in a browser without `BarcodeDetector` (Firefox, iOS Safari).
- Light theme screenshots; screen-reader pass.

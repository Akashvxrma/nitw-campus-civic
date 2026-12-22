# Audit: Phase A re-audit of Parts 0 to 3, Parts 4 to 7 review, release readiness

Date: 2026-12-10. Scope: `apps/api`, `apps/web`, `packages/shared` at commit 691fc43 plus the Part 4 working tree.
Method: code reading of auth, escrow, issues, uploads and map modules; targeted tests for every fix
(see `testing.md`); a live private-mode smoke in headless Chrome. Severity: High (pseudonymity or
access-control break), Medium (security hardening or a broken requirement), Low (robustness or UX).

## Findings fixed

| # | Sev | Finding | Fix | Proof |
|---|---|---|---|---|
| A1 | High | `issue_reports.author_user_id` was NOT NULL, so every pseudonymous report kept its author's user FK: a database reader could unmask any anonymous reporter. | Migration `0004` rebuilds the table: author nullable; CHECK `(pseudonymous AND author IS NULL) OR (NOT pseudonymous AND author IS NOT NULL)`; existing pseudonymous rows backfilled to NULL and the anonymous label. | `pseudonymity.test.ts` |
| A1b | High | Design trap in the requested `reporter_hmac` column: storing the *global* reporter HMAC on named rows would map user → HMAC and unmask every pseudonymous issue (whose `issues.reporter_hmac` is that same value). | `issue_reports.reporter_hmac` is a per-issue voter pseudonym (`issueVoterHmac`, HKDF subkey). It is set only on corroborations and enforced unique by the partial index `(issue_id, reporter_hmac)`. | `pseudonymity.test.ts` (differs per issue and from `issues.reporter_hmac`) |
| A1c | High | Found in re-audit: the R2 `owner` metadata was one stable pseudonym per user, so all of a person's uploads (named and anonymous) carried the same tag. | Owner tag is now per object: HMAC(user, storage key). | `pseudonymity.test.ts` "upload owner tags" |
| A2 | Medium | Evidence had no byte-range support, so iOS Safari cannot play MP4. | Single-range parser; `206` + `Content-Range`, `Accept-Ranges` on 200, `416` past the end; multi-range and malformed headers fall back to 200. | `evidence-access.test.ts`, live curl 206 |
| A2b | Medium | With `PUBLIC_READ_ENABLED=false`, `<img>`/`<video>` could not load evidence (no Authorization header on media requests). | 15-minute HMAC-signed links (`?exp=&sig=`, HKDF `media-url` subkey, bound to key and expiry, constant-time verify; a present-but-bad link is 403, never a fallback). Minted on create, detail and duplicate reads in private mode; `Cache-Control: private, max-age=900`. | `evidence-access.test.ts`; smoke step 4 |
| A3 | Medium | `users.email_hash` was unkeyed SHA-256: roll-number addresses are enumerable offline. | Keyed HMAC-SHA256 (HKDF `email-hash`). A legacy row is re-keyed on that user's next sign-in, keeping id, role and scope. | `auth-hardening.test.ts` |
| A3b | Medium | Google JWKS cached for 1 h with no refresh: a key rotation could block sign-in for up to an hour. | Unknown `kid` forces one refetch, throttled to 1 per 60 s per isolate so made-up kids cannot hammer Google. | `auth-hardening.test.ts` |
| A4 | Medium | FR-01: 3D mode had no per-floor issue placement. | Floor-tagged reports render as small `fill-extrusion` blocks at `floor × LEVEL_M` (3.2 m) inside translucent buildings. | `floorBlocks.test.ts`; smoke step 12 |
| A5 | Low | Found in smoke: floor blocks were invisible, because the building extrusion claimed depth first. | Block layer drawn before `buildings-3d`. | smoke step 12 (visual) |
| A6 | Low | Found in smoke: at 390 px the header pushed the theme toggle off-screen (already ~25 px over before the Scan link was added). | Narrow header keeps session and theme controls pinned; links scroll; long role badge truncates (full name in `title`). | header measured: last control ends at 378 px |
| A7 | Low | `/scan`: idle `<video>` showed as a black box, and the photo input was visible (`.visually-hidden` lived in a lazily loaded stylesheet). | `[hidden]` honoured; utility moved to `base.css`. | screenshot `c-scan-390` |
| A8 | Low | Presign accepted `phase: 'AFTER'` from any role. | AFTER slots only for RESOLVER and MODERATOR_ADMIN. | `lifecycle.test.ts` (student presign 403) |
| B1 | Medium | Request-path notification delivery defaulted to the log stub even with Resend configured, and the caller waited for it. No email was lost: those messages are member-only and carry no office address (R12). | `deliverPending` and `runSlaSweep` default to `notificationSender(config)`; `deliverAfter` route middleware runs delivery in `waitUntil`. | `notifications.test.ts` "configured sender" |
| B2 | Medium | `rate_limit_hits` keyed IPs and user ids with plain SHA-256 (IPv4 is enumerable offline), and keys that never returned were never deleted. | Keyed pseudonym per scope; the 02:30 UTC cron run purges hits older than 24 h, the longest window. Deploying resets the per-IP and per-user middleware windows once. | `pseudonymity.test.ts` "rate_limit_hits", `sla-sweep.test.ts` "purges" |
| B3 | Medium | Service worker: a slow or failed cache write (storage full) delayed or lost a good response, a 206 could not be cached, and a page load of a non-HTML file could replace the shell. | The write runs beside the answer in `waitUntil`; only complete same-origin 200s are stored, only HTML as the shell; timer cleared. Large files stay cacheable on purpose: offline face blur needs the MediaPipe WASM. | `sw.test.ts` |
| B4 | Medium | After an accepted report with an unreadable reply, a failure in the replay (bot check, network, 4xx, 5xx) showed an error or queued the draft. | Any replay failure is `AcceptedError`. | `outbox.test.ts` "stays received when…" |
| B5 | Medium | The static web host had no security headers. | `build/security-headers.ts` writes `dist/_headers` (CSP with the `VITE_API_URL` origin, nosniff, frame denial, referrer and permissions policies). | `security-headers.test.ts`, browser smoke 2026-12-20 |
| B6 | Low | Gemini output that is not JSON threw a raw `SyntaxError`. | `UnavailableError`, without echoing the text. | `gemini.test.ts` |
| B7 | Low | Evidence sent an `ETag` but never answered `304`. | `If-None-Match` (weak, lists, `*`) is checked after access and takedown. | `evidence-access.test.ts` "revalidation" |
| B8 | Medium | `/report` and `/patrol` crashed on plain-HTTP LAN origins, where `crypto.randomUUID` is absent. | `lib/id.ts` falls back to `getRandomValues`. GPS and camera stay blocked by the browser there: use HTTPS on phones. | `id.test.ts` |

## Part 4 security properties (by construction and tested)

- Every write path for observe, status and verify is one guarded D1 batch: a guard row with a fresh UUID is inserted only if
  the precondition holds, and every later statement requires it. A lost race writes nothing (racing taps and transitions are tested).
- One corroboration per person per issue and one vote per `(issue, cycle, user)` are enforced by unique indexes, not only by the service.
- Conflict of interest: whoever resolved the current cycle cannot verify it, and the RESOLVER role cannot verify at all.
  Assigned (in-scope) resolvers cannot corroborate their own queue.
- Detail, duplicate and map responses carry no user ids, voter HMACs or `creatorUserId`. The detail response is `private, no-store`.
- `/scan` only navigates to in-app routes (`/i/<id>`, `/report?anchor=…`), so a sticker cannot redirect off-site.
- API 4xx wording is shown to users; 5xx stays generic (`userMessage`).

## Residual risks and open items

| # | Item | Why it is open / mitigation |
|---|---|---|
| R1 | Timing correlation by a database-level attacker: rate-limit rows use a stable keyed quota pseudonym, and a pseudonymous dispute note shares a millisecond with its `verifications` row (which holds `user_id`, as FR-16 specifies). | No direct identifier leaks. Options: drop `verifications.user_id` for a per-cycle voter HMAC (spec change), or coarsen timestamps. |
| R2 | Signed media links are bearer capabilities for ≤15 min (+60 s skew). | Short TTL, private caching, never logged by the API. |
| R3 | **Closed in Part 6.** An emergency override takes two distinct MODERATOR_ADMINs: the first `PATCH …/status` records a request (202), a different one resolves. Self-approval is 409, and a CHECK constraint refuses it in the database. | `lifecycle.test.ts` "two different moderators". |
| R4 | **Closed in Part 5.** Auto and staff reopens write `escalation_logs` (Tier 2, Tier 3 from the third reopen) and notify resolvers and watchers in the same guarded batch. | `sla-sweep.test.ts` "reopen alerts". |
| R5 | **Closed in Part 5.** `priorityScore` = severity weight (low 10, medium 20, high 40) + log2(observations) + whole hours overdue; the weights are our choice, the spec gives none. | `sla.test.ts`, `triage.test.ts` "priority". |
| R6 | **Closed in Part 6** for moderators: `POST /api/admin/issues/merge`. FR-13 also lets scoped resolvers merge "subject to review"; that path is not built. | `merge.test.ts`. |
| R7 | Location QR pre-fills `/report` (anchor, floor, room) but does not lock the pin, and opens at the Photo step. The server re-resolves every point, so this is UX, not integrity. | Lock in a later UX pass. |
| R8 | `email_hash` and signed links depend on `ESCROW_ENCRYPTION_KEY`; rotating it re-keys every lookup. The legacy upgrade runs one indexed UPDATE per sign-in. | Document rotation; remove the upgrade once no SHA-256 rows remain. |
| R9 | Pre-0004 pseudonymous reports have `reporter_hmac` NULL (the key is not available to SQL). | Creator self-corroboration is still blocked via `issues.creator_user_id` / `issues.reporter_hmac`. |
| R10 | `maplibre-gl` chunk (973 kB) exceeds Vite's 500 kB warning; pre-existing and lazy. | Acceptable; it loads only on map routes. |
| R11 | Untested on real devices: iOS Safari playback, jsQR fallback in browsers without `BarcodeDetector`. | Range semantics are HTTP-tested; jsQR is lazy-loaded. |
| R12 | **No email or push is sent.** The sender is a log stub, and `users` keeps only a keyed email hash, so there is no address to send to. Instant and Daily digest differ only in stub output; the in-app inbox is complete. | Decide how to collect opt-in addresses (encrypted column or provider-side), then implement `NotificationSender`. |
| R13 | **Tool built in Part 6; data still open.** `/admin/spatial` edits a contact and stamps `verified_at`, but all escalation contacts are still placeholders until someone enters real ones (0 verified locally). Contact SLA hours are shown only; deadlines still come from `slaHours`. | Enter real offices and get SRS 9.3 sign-off before any deploy. |
| R14 | Outbound delivery is at-most-once: a row is claimed before sending, so a Worker killed mid-send drops that copy. It runs in `waitUntil` since 2026-12-20, no longer inside the request. | Move to Queues if member email or push is added. |
| R15 | The sweep handles 200 issues per run, several queries each. D1 caps queries per invocation (much lower on the free plan), so a large backlog could fail a run part-way; later runs resume safely. | Check the plan limit before deploy; lower `MAX_PER_RUN` or batch contact lookups. |
| R16 | **Closed in Part 6.** A refresh answered with 204, 401 or 403 clears the anonymous watchlist; a 5xx or a network failure does not. | `session.test.ts`; Part 6 smoke. |
| R17 | A transfer rewrites `zone_code`, so zone counts follow the new owner while the pin stays put; the public ID keeps the old zone code, and the SLA window is not recalculated for the new category. | As specified (public ID and clock preserved). |
| R18 | There is no separate watch toggle: watchers are the named reporter and named "I saw it too" users. | Add an opt-out if users ask. |
| R19 | FR-24 also lists acknowledgement targets (2 h / 6 h / 24 h). They are defined in `slaHours` and stored on contacts, but nothing shows or escalates a missed acknowledgement; only the resolve deadline drives the tiers. | Add an ack-breach rule if the institute wants one. |
| R20 | A merge cannot count every person once. `issue_reports.reporter_hmac` is per issue (A1b), so an anonymous *observer* of both issues is counted twice. Matching a named user to an anonymous reporter is deliberately not done either: the drop in the count would identify them. Named duplicates, and one anonymous *reporter* of both issues, are counted once. | FR-13 asks for unique votes. Closing the gap needs a cross-issue pseudonym, which would undo A1b. New votes after a merge are still refused. |
| R21 | Moderators cannot suspend the author of an anonymous report: the console never opens identity escrow, which `decryptIdentity` reserves for dual-custody unmasking. | **Needs a decision.** A blind suspension (server decrypts, moderator learns nothing) is possible if the institute allows it. |
| R22 | A suspension covers the issue's named author only (not an abusive observer), lasts at most 30 days and has no lift button. As before Part 6, a suspended account also cannot sign in or refresh, so it loses signed-in reads within 15 minutes. | Add a lift action and observer targeting if moderators need them. |
| R23 | Three colluding accounts can hide any report's media until review. Title and description stay visible, so a flag cannot bury a complaint. | By design (FR-27). Flags are rate-limited; moderator decisions are logged. |
| R24 | FR-28 is partial: the console shows a SHA-256 of the seeded map files, not the upstream git commit; there is no zone-boundary editor or room-name suggestion queue; retired OSM ids are listed but not re-anchored. Local names appear on profiles, issues, reports and server search, not on map labels. | Add if the institute wants in-app boundary editing. |
| R25 | `/api/pulse`, `/api/zones` and the topic summaries read every counted issue on each request, with no cache or rate limit (CSV export is limited per IP). | Fine at campus scale; add a short cache before heavy public traffic. |
| R27 | Redaction is the client's word. The server checks the flag, the size and the owner, not the pixels. Photos get auto-blur plus the reporter's confirmation; video frames sent to AI get auto-blur only, with no manual review. | AI is opt-in and refuses clips when face detection does not complete. BlazeFace misses faces, number plates and ID cards. |
| R28 | **Gemini has been called live only from local dev** (Part 8 smoke, `gemini-3.6-flash`; see `testing.md`), never from staging. Automated tests stub `fetch`; the default model is `gemini-3.8-flash`, which answered 503/429 then. Using it sends campus photos and questions to Google. | Run a staging smoke with a real key, read the provider's data-use terms and add this to the SRS 9.3 sign-off. |
| R29 | A scan copy can be left in R2 if the client never calls analyze, a frame earlier in the same request fails the check, or AI is unconfigured. A draft analysis that is never filed keeps its owner tag. | Copies are never served (404) and cannot be attached. The tag is per analysis and linked to no issue. Add a cleanup job if volume matters. |
| R30 | The patrol fence is only as good as GPS and OSM: an unmapped building is not fenced, and drift near a wall can read as outdoors. A still phone that stops reporting positions pauses after 20 s. Not tried on a real phone. | Fails closed on no fix, a fix worse than 30 m or silence; courtyards count as indoors. Walk-test around hostels before rollout. |
| R31 | Patrol access is by role (`RESOLVER`, `MODERATOR_ADMIN`); there is no per-person patrol grant. Patrol filings replace the 10/day citizen quota with 30 per patrol and 60 per day. "Outdoors" includes `NEAR_BUILDING`, `AMENITY`, `ROAD` and `OPEN_ZONE`. The patrol tag is not stored on the issue. | Our choices where the spec is silent. Rejecting `NEAR_BUILDING` would block most campus roads. |
| R32 | Patrol drafts are unblurred on the device until reviewed. | Kept at most 48 h, shown only to their owner and erased on explicit sign-out (not on session expiry). |
| R33 | `/explore`: signed-out users share a rate limit per IP (a campus NAT counts as one); the refusal list also turns away harmless questions that mention users, phones or sessions; the keyword fallback knows limited English; each question reads every matching row (as R25). | Private-campus mode limits per user. |
| R34 | Once, in the first browser smoke, a `/report` submit the server accepted (201, row and `ai_analyses` link present) showed "Saved on this device". It did not recur in later submits, including a cold restart. Cause unknown. | The draft ID makes a resend return the same issue, so no duplicate. Watch for it in staging. |
| R35 | An upload is held whole in Worker memory (up to 15 MB; scrubbed in place, only PNG is copied), so several large videos at once in one isolate could approach the 128 MB limit. | Size, type and metadata checks need the bytes. Stream to R2 and scrub afterwards if memory errors appear in production. |
| R26 | Report topics are our reading of the spec: dark spots = all `ELECTRICAL_LIGHTING`; hostel sanitation = washrooms and garbage in MHOST, OHOSP, LHOST. Statistics leave out issues archived without ever being resolved. | Change `REPORT_TOPICS` or `counted` if the institute reads them differently. |

## Part 7 security properties (by construction and tested)

- AI reads only the caller's own still images, at most 6, at most 720 px (read from the file header) and marked redacted: filed
  evidence by `evidence_media.redacted_client_side`, draft frames by the flag signed into their upload slot. Otherwise 422.
- Draft frames use a separate `AI_SCAN` phase: EXIF-scrubbed on upload, never served, never attachable, deleted once read.
- 10 scans per user per 24 h. The model call is cut off at 6 s. A model reply must pass a strict shape or it is dropped.
- `ai_analyses` stores no user id. The per-analysis owner tag is cleared in the batch that links it to an issue.
- The Gemini key travels in a header, never in a URL or a log. Outside development the vision stub is refused (503).
- `/explore`: no model writes SQL or statistics. A question becomes one of five Zod-checked intents or nothing; the one query
  path reads `issues`, `zones` and `spatial_assets` with bound values. Tests record every statement and find none touching
  `users`, `auth_sessions`, `reporter_identity_escrow` or `issue_reports`. (The rate limiter writes `rate_limit_hits`.)
- Patrol: staff only (403), outdoor point re-checked by the server (422), photos only, 30 per patrol. The browser stops the camera
  tracks and clears the 60 s buffer when it pauses; nothing uploads before review, face blur and confirmation.
- R21 (blind suspension of an anonymous author) is still **off**: no code path opens identity escrow.

## Production deployment checklist (re-scored after Part 8, 2026-12-10)

**Code-complete; ship with documented exceptions.** No step below has been run against a real Cloudflare account yet.

### Closed in code (Part 8)

- [x] Blocker 1, deploy safety: `wrangler.jsonc` top level is local-only (`nitw-civic-api-local`, all-zero D1 id, so a bare
      `wrangler deploy` cannot replace production). `env.staging` / `env.production` pin `ENVIRONMENT`, `DEV_AUTH_BYPASS=false`,
      `PUBLIC_READ_ENABLED=false`, `AI_PROVIDER=gemini`, an https origin, and their own D1/R2 bindings. Config also refuses
      http or localhost origins in production. Proven by `deploy-config.test.ts` and `pnpm build:prod-check` (in CI).
- [x] Blocker 4, remote seed: `pnpm db:seed:remote` renders the real seed code to idempotent SQL (`seed.ts --sql`) and applies it
      with `wrangler d1 execute --remote --env production`. It upserts zones (7 + CAMP) and assets, re-applies `/admin/spatial`
      names, and never overwrites existing contacts. Tested by applying the SQL twice.
- [x] Blocker 5, roles: `pnpm admin:grant-role --email --role [--zones --categories] [--env production]` bootstraps the first
      MODERATOR_ADMIN by keyed email hash, before or after their first sign-in. `/admin` has a "Roles and resolver scope" panel
      (`GET /api/admin/users?q=`, `PATCH /api/admin/users/:id/role`, MODERATOR_ADMIN only, no self-demotion). Every change is
      written to the append-only `role_grants` table (0010); `moderation_actions` is per issue (`issue_id NOT NULL`), so it could
      not hold these. Role changes reach a member's token at their next refresh (<= 15 min).
- [x] Blocker 6 / R12, outbound email: `resendSender` (Resend over `fetch`, 10 s timeout) is used when `RESEND_API_KEY` and
      `EMAIL_FROM` are both set, otherwise the log stub. It is contact-only: it emails only **verified** escalation-contact office
      addresses, never members (no member addresses are stored) and never seeded placeholders. Member notifications stay in-app.
- [x] Gemini: AI Studio endpoint by default for any key; Vertex AI or another endpoint only via `GEMINI_API_BASE`. Not by key
      prefix: the live check showed an `AQ.` key that works on AI Studio while the Vertex API is disabled on its project (403).
      The key travels only in `x-goog-api-key`; tests check it is absent from the URL and from errors.
- [x] R34, the queued submit: `isOffline` treated **any** non-API exception as offline, and the reply body of an accepted (201)
      `POST /api/issues` was read under the same 20 s timeout. A failed body read after the server accepted the report therefore
      showed "Saved on this device". Now a 2xx is final: an unreadable reply replays the same `draftId` (the server returns the same
      issue) and only fetch's own network or timeout errors and 5xx queue. Regression tests in `outbox.test.ts`.
- [x] CI: `.github/workflows/ci.yml` runs frozen install, typecheck, lint, test, build, `build:prod-check`, `pnpm audit --prod`.

### Ops inputs the NITW team enters at deploy time (not code)

- [ ] **Cloudflare resources:** `wrangler d1 create nitw-civic` (and `nitw-civic-staging`), `wrangler r2 bucket create nitw-civic-media`
      (and `-staging`); put the real `database_id`s and the real web origins into `env.*` of `wrangler.jsonc`.
- [ ] **Secrets:** `wrangler secret put <NAME> --env production` for `GOOGLE_CLIENT_ID`, `JWT_SECRET`, `ESCROW_ENCRYPTION_KEY`,
      `TURNSTILE_SECRET_KEY`, `GEMINI_API_KEY`, and optionally `RESEND_API_KEY` + `EMAIL_FROM` (verified sender domain). Back up
      the escrow key (R8): it also keys every email lookup, so `admin:grant-role --env` needs the same value in the shell.
- [ ] **Verified contacts:** real `escalation_contacts` verified in `/admin/spatial` (R13), and the NITW Security and Dispensary
      numbers in `apps/web/src/features/report/emergency-contacts.ts` (both `null`).

### Release runbook (Gate 5)

1. `pnpm build:prod-check` and a green CI run on the release commit.
2. `pnpm db:migrate:remote` (0000 to 0010, all additive), then `pnpm db:seed:remote`.
3. `ESCROW_ENCRYPTION_KEY=... pnpm admin:grant-role --email <first admin> --role MODERATOR_ADMIN --env production`;
   resolvers can then be scoped in `/admin`.
4. `wrangler deploy --env production` (from `apps/api`); web built with `VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`,
   `VITE_TURNSTILE_SITE_KEY`, same-site with the API.
5. Smoke: `/health` and `/ready` 200; Google sign-in; file one report with AI Suggest; `/explore`; cron fires (`wrangler tail`).
6. Rollback: `wrangler rollback --env production` for the Worker, D1 Time Travel for data. 0010 only adds a table the older
   Worker ignores.

### Post-release validation (Gate 6)

0-30 min: `wrangler tail --env production` shows no `level:error` bursts and no 5xx. Cron logs `sla sweep complete` every 15 min,
AI calls stay under 6 s or degrade to manual. 24 h: daily digest at 08:00 IST, `notification delivered` (or `send failed; will
retry`) for verified offices, D1 query counts per sweep within limits (R15). Set Cloudflare notifications for Worker 5xx rate.

### Still open before launch (documented exceptions)

- Staging smoke on real phones (Android Chrome, iOS Safari): camera, GPS fence, video range playback.
- No load test, metrics dashboard or alerting beyond Cloudflare's built-ins (Gate 2). An independent security review.
- No tested Gemini model is reliable with the local key. Usable answers within the 6 s limit on 2026-12-22 (small sample, calls
  made in parallel): real prompts through the adapter, `gemini-3.5-flash-lite` 4 of 6, `gemini-3.1-flash-lite` 4 of 6 (one more
  failed the schema), `gemini-3.5-flash` and `gemini-3.7-flash` 0 of 6; a one-line prompt, `gemini-3.8-flash` (the code default)
  and `gemini-3.6-flash` 0 of 3. Failures fall back to manual entry. Choose `GEMINI_MODEL` and quota on staging.

Release readiness against the six gates of `release-checklist.md` (0 to 2 each): functional 2 (unit and integration suites plus
the live Gemini and browser smoke at both viewports; real-device runs are a listed exception), non-functional 1 (timeouts,
rate limits and health checks, but no load test, metrics or alerts), security 2 (server-side validation, RBAC tests, key
redaction tests, deploy guard, `pnpm audit --prod` clean), deployment 1 (CI, prod-check, additive migrations and remote seed
exist, but CI has not yet run on GitHub and staging is not provisioned), execution plan 2 (runbook above), post-release plan 2.
**Total 10/12 (was 4/12): ship with documented exceptions, owners assigned by the NITW team.**

## Part 6 security properties (by construction and tested)

- Flags and contact reports store no user id: each has its own per-target pseudonym, unrelated to the voter pseudonym. The queue returns reasons and notes only.
- Every `/api/admin/*` route needs a signed-in MODERATOR_ADMIN. Writes by a suspended account are 403 from the database, not from the token.
- Flag-to-hide, restore, reject, merge and override approval are guarded D1 batches; a lost race writes nothing. `moderation_actions` is append-only by trigger and never records who was suspended.
- Merge refuses a merged source or target (so no loops), archived targets, unreviewed flagged sources and unconfirmed cross-zone pairs.
- Rejected issues 404 for the public and their media stops being served (cached copies expire within an hour).
- The CSV has the 14 specified columns only, with no ids of people, titles, descriptions or room labels; text cells starting `= + - @`, tab or CR are neutralised.
- Changed behaviour: flagged issues now stay on the map and in duplicate checks (previously excluded); only rejected and merged ones are hidden.

## Part 5 security properties (by construction and tested)

- `/api/triage*` needs a staff role, then checks each issue's own zone and category. One out-of-scope id refuses a whole bulk request.
- Notification recipients come only from `issues.creator_user_id`, non-pseudonymous observations and resolver scopes, so
  pseudonymous reporters and observers get no user-linked row. A resolver who filed anonymously is not left out of the
  resolver broadcast, which would identify them.
- `escalation_logs` has no user column; the manual-tap rate limit uses the keyed quota pseudonym.
- Escalation, reopen alerts, acknowledge, pause and transfer are guarded batches; a cron rerun writes nothing.
- Delivery logs carry counts, never user ids or addresses.

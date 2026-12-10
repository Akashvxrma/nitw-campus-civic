# Audit: Phase A re-audit of Parts 0 to 3, and Parts 4 and 5 review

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
| R3 | FR-15 says *dual*-moderator emergency override; implemented as a single MODERATOR_ADMIN, as Part 4 specified. It still needs a note and flags "Pending photo proof". | Second approval needs an approvals flow (Part 6). |
| R4 | **Closed in Part 5.** Auto and staff reopens write `escalation_logs` (Tier 2, Tier 3 from the third reopen) and notify resolvers and watchers in the same guarded batch. | `sla-sweep.test.ts` "reopen alerts". |
| R5 | **Closed in Part 5.** `priorityScore` = severity weight (low 10, medium 20, high 40) + log2(observations) + whole hours overdue; the weights are our choice, the spec gives none. | `sla.test.ts`, `triage.test.ts` "priority". |
| R6 | FR-13 merge endpoint not built (plan places it in Part 6); `/i/:id` already shows the "Merged into" banner from `merged_into_issue_id`. | Part 6. |
| R7 | Location QR pre-fills `/report` (anchor, floor, room) but does not lock the pin, and opens at the Photo step. The server re-resolves every point, so this is UX, not integrity. | Lock in a later UX pass. |
| R8 | `email_hash` and signed links depend on `ESCROW_ENCRYPTION_KEY`; rotating it re-keys every lookup. The legacy upgrade runs one indexed UPDATE per sign-in. | Document rotation; remove the upgrade once no SHA-256 rows remain. |
| R9 | Pre-0004 pseudonymous reports have `reporter_hmac` NULL (the key is not available to SQL). | Creator self-corroboration is still blocked via `issues.creator_user_id` / `issues.reporter_hmac`. |
| R10 | `maplibre-gl` chunk (973 kB) exceeds Vite's 500 kB warning; pre-existing and lazy. | Acceptable; it loads only on map routes. |
| R11 | Untested on real devices: iOS Safari playback, jsQR fallback in browsers without `BarcodeDetector`. | Range semantics are HTTP-tested; jsQR is lazy-loaded. |
| R12 | **No email or push is sent.** The sender is a log stub, and `users` keeps only a keyed email hash, so there is no address to send to. Instant and Daily digest differ only in stub output; the in-app inbox is complete. | Decide how to collect opt-in addresses (encrypted column or provider-side), then implement `NotificationSender`. |
| R13 | All 32 escalation contacts are placeholders (`verified_at` NULL); the UI says so and offers no mail link. The SLA hours still await SRS 9.3 sign-off. | Load real offices before any deploy. `pnpm db:seed` writes only to local D1. |
| R14 | Outbound delivery is at-most-once: a row is claimed before sending, so a Worker killed mid-send drops that copy. It also runs inside the request. | Move to Queues or `waitUntil` with the real provider. |
| R15 | The sweep handles 200 issues per run, several queries each. D1 caps queries per invocation (much lower on the free plan), so a large backlog could fail a run part-way; later runs resume safely. | Check the plan limit before deploy; lower `MAX_PER_RUN` or batch contact lookups. |
| R16 | The anonymous watchlist is cleared on sign-out but not when a session merely expires, so a shared browser can still show it. | Shown only under "This device", with a Remove action. |
| R17 | A transfer rewrites `zone_code`, so zone counts follow the new owner while the pin stays put; the public ID keeps the old zone code, and the SLA window is not recalculated for the new category. | As specified (public ID and clock preserved). |
| R18 | There is no separate watch toggle: watchers are the named reporter and named "I saw it too" users. | Add an opt-out if users ask. |
| R19 | FR-24 also lists acknowledgement targets (2 h / 6 h / 24 h). They are defined in `slaHours` and stored on contacts, but nothing shows or escalates a missed acknowledgement; only the resolve deadline drives the tiers. | Add an ack-breach rule if the institute wants one. |

## Part 5 security properties (by construction and tested)

- `/api/triage*` needs a staff role, then checks each issue's own zone and category. One out-of-scope id refuses a whole bulk request.
- Notification recipients come only from `issues.creator_user_id`, non-pseudonymous observations and resolver scopes, so
  pseudonymous reporters and observers get no user-linked row. A resolver who filed anonymously is not left out of the
  resolver broadcast, which would identify them.
- `escalation_logs` has no user column; the manual-tap rate limit uses the keyed quota pseudonym.
- Escalation, reopen alerts, acknowledge, pause and transfer are guarded batches; a cron rerun writes nothing.
- Delivery logs carry counts, never user ids or addresses.

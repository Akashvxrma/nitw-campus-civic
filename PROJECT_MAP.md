# Project map

```
packages/shared/
  src/                 constants (enums, SNAP_TYPES, LEVEL_M), public-id, errors, schemas,
                       map-schemas (resolve/map query Zod, MapIssues type),
                       upload-schemas (MIME allow-list, size caps, presign), issue-schemas (create issue),
                       auth-schemas (login bodies, AuthUser/SessionUser, ALLOWED_EMAIL_DOMAINS, ANONYMOUS_AUTHOR),
                       lifecycle (TRANSITIONS, ARCHIVE_REASONS, NOTE_PROOF_CATEGORIES, relatedCategories, DEDUPE, VERIFY,
                       OBSERVE_LIMIT, progressStage), issue-detail-schemas (duplicates/observe/status/verify Zod,
                       IssueDetail, DuplicateCandidate, issueParamSchema), sla (FR-24 schedule, slaProgress,
                       priorityScore, 14-day pause cap), triage-schemas (Part 5 bodies and response types),
                       moderation-schemas (flags, moderate, merge, contacts, spatial overrides),
                       insight-schemas (REPORT_TOPICS, CSV_COLUMNS, MIN_SAMPLE, profile/directory types, anchorSlug),
                       ai-schemas (FR-17 limits, suggestion Zod), explore-schemas (FR-18 intents, examples),
                       frames (brightness/sharpness gates); CATEGORY_LABELS in constants,
                       zod-config (jitless, imported first by index.ts: no `new Function` probe under the web CSP),
                       role-schemas (Part 8: roleAssignmentSchema, user search, AdminUser)
  src/spatial/         pure resolver. resolver.ts (perimeter -> zone -> snap), assets.ts,
                       types.ts, nitw-geo.js/.d.ts (typed shim over vendor geo.js)
                       campus.ts = vendor data + overlays wired up (import @nitw/shared/campus)
                       patrol.ts (FR-19 indoor fence over building outer rings, cadence, 30 cap)
  data/                zones.json (generated), asset_display_overrides.json
  tools/               build-zones.mjs (zone-layout.mjs is the hand-edited input, dissolve.mjs)

apps/api/
  src/app.ts           middleware order (... secureHeaders, optionalAuth), routes, exports AppType
  src/index.ts         Worker entry: { fetch: app.fetch, scheduled }
  src/features/health/ GET /health, GET /ready
  src/features/auth/   POST google | dev-login | refresh | logout, GET me (all /api/auth/*)
                       google.ts (JWKS RS256, refetch once on unknown kid, 60 s throttle; aud, email_verified, hd),
                       service (keyed email hash + legacy SHA-256 upgrade, sessions, rotation, reuse => family revoke)
  src/features/spatial/ GET /api/spatial/catalog, POST /api/spatial/resolve, seed + seed-repository
  src/features/issues/ GET /api/issues/map, GET /api/issues/duplicates (duplicates-service: server resolve,
                       <=25 m outdoor / anchor+floor indoor), GET /api/issues/:publicId (detail-service: stripped
                       detail, signed media, viewer state; static routes registered before :publicId)
                       POST /api/issues: create-service (Turnstile, replay by draftId, ID retry,
                       escrow), location (server resolve, floor/landmark), evidence (owner tag, phase, max),
                       create-repository (one D1 batch)
  src/features/observations/ POST /api/issues/:publicId/observe (FR-12; 30/h, Turnstile, guarded batch)
  src/features/lifecycle/ PATCH /api/issues/:publicId/status (status-service: FR-14 matrix, FR-15 AFTER gate),
                       POST /api/issues/:publicId/verify (verify-service: FR-16 votes, Verified, auto-reopen),
                       repository (guarded batches, REOPEN_SET), override-repository (two-moderator emergency override),
                       alerts (status notices, reopen escalation)
  src/features/sla/    POST /api/issues/:publicId/escalate (USER_TAP log), sweep (100% -> Tier 2, 150% -> Tier 3),
                       scheduled (cron; 02:30 UTC also sends daily digests and purges rate_limit_hits), contacts-seed (placeholder matrix)
  src/features/triage/ GET /api/triage, POST /api/triage/bulk-acknowledge, PATCH /api/triage/:publicId/{ticket,reassign}
                       service (scope + priority order), actions-service (ticket, WAITING_PARTS pause, transfer)
  src/features/notifications/ GET /api/notifications, PATCH :id/read, PATCH preferences, GET /api/my-reports;
                       deliver-after (route middleware: sends via waitUntil after a successful write),
                       delivery (claim, batch > 50 observations, digest), sender (interface, log stub, resendSender,
                       notificationSender(config); email only to verified office contacts, never members)
  src/features/uploads/ POST /api/uploads/presign (AFTER: resolvers only), PUT /api/uploads/object,
                       GET /api/public/evidence/:key (Range 206/416, If-None-Match 304, ?exp&sig links); range, inspect, scrub, token
  src/features/moderation/ POST /api/issues/:publicId/flag (3 distinct -> media hidden), GET /api/admin/moderation,
                       POST /api/admin/issues/:publicId/moderate (restore | reject | suspend named author)
  src/features/merge/  POST /api/admin/issues/merge (FR-13: one guarded batch; reports and media move, chains stay flat)
  src/features/pulse/  GET /api/pulse (KPIs, 12-week series, zone leaderboard)
  src/features/reports/ GET /api/reports/:topic and /export.csv (keyset-streamed, formula-guarded)
  src/features/zones/  GET /api/zones, /api/zones/:zoneId, /api/blocks/:anchorId (`way-123` slug)
  src/features/directory/ GET /api/directory, POST /api/directory/:contactId/flag
  src/features/admin-spatial/ GET /api/admin/spatial/status, PATCH /api/admin/spatial/overrides, PATCH /api/admin/contacts/:contactId
  src/features/admin-users/ GET /api/admin/users?q= (name LIKE, or full address by keyed hash), PATCH /api/admin/users/:id/role
                       (MODERATOR_ADMIN; no self-demotion); repository.grantStatements = role_grants row + users update, one batch
  src/features/ai/     POST /api/ai/analyze-media (FR-17): frames (privacy gate), image-size, service (10/24 h),
                       repository (ai_analyses; linkAnalysis runs in the issue-create batch)
  src/features/explore/ POST /api/explore/ask (FR-18): service (refusal list, intent), repository (the only
                       query path: issues + zones + spatial_assets), answers (templated summary and chart)
  src/features/patrol/ POST /api/patrol/validate-point (FR-19); service also gates `patrol` submissions in create-service
  src/shared/ai/       provider (gemini | stub; fail-closed rules), gemini (fetch, 6 s; AI Studio unless GEMINI_API_BASE),
                       stub (keywords, demo vision)
  src/shared/metrics.ts scorecard, weeklySeries (IST weeks); db/metric-rows.ts `counted` (what statistics include); csv.ts
  src/shared/          config (secrets, DEV_AUTH_BYPASS guard), middleware (credentialed CORS,
                       publicRead = flag OR user), validate, errors, logger, types
  src/shared/rate-limit.ts D1 sliding window (consume, rateLimit, purgeExpiredHits; MAX_WINDOW_S caps every rule); turnstile.ts (siteverify)
  src/shared/auth.ts   access JWT (HS256, 15 min), optionalAuth, requireAuth, requireRole,
                       requireResolverScope + pure inResolverScope; requireAuth also refuses writes while suspended
  src/shared/escrow.ts HKDF subkeys: reporter_hmac, identity escrow (AES-256-GCM), scopedPseudonym (quota),
                       issueFlagHmac, contactFlagHmac,
                       issueVoterHmac (per issue), uploadOwnerTag (per object), emailHash (keyed), toPublicIssue
  src/shared/media-url.ts signed evidence links (15 min, HKDF media-url subkey), mediaUrl (plain when public)
  src/shared/issue-policy.ts pure rules: isCreator, isAssignee, canManage, allowedNext, observeDenial, verifyDenial
  src/shared/db/guarded.ts insertWhere/rowExists: conditional multi-statement D1 batches (lost race writes nothing)
  src/shared/db/notify.ts  notification fan-out (WATCHERS, RESOLVERS) and escalation_logs statements
  src/shared/db/contacts.ts escalation ladder lookup, mailable (verified address or null); sla-sql.ts releasePause; ../sla-view.ts row -> SlaProgress
  src/shared/db/       schema.ts -> core.ts + support.ts + auth.ts (auth_sessions),
                       rate-limit.ts (rate_limit_hits), moderation.ts (Part 6 tables + role_grants), columns.ts
  src/test/            d1.ts (in-memory D1), env.ts (test secrets), auth-helpers (local Google
                       signer, stubbed fetch), r2.ts (in-memory R2 with ranges), report-helpers, lifecycle-helpers
                       (makeUser, fileIssue, insertIssueRow), part5-helpers; suites: see testing.md
  scripts/seed.ts      pnpm db:seed (zones 7 + CAMP, spatial_assets, escalation contacts; idempotent);
                       --sql <file> -> seed-sql.ts (same seed as SQL) -> pnpm db:seed:remote
  scripts/sql-render.ts recordingD1 (captures the seed's D1 calls) + literal inlining for `wrangler d1 execute --file`
  scripts/grant-role.ts pnpm admin:grant-role (local via platform proxy; --env staging|production via SQL file + wrangler);
                       grant-role-sql.ts = arg Zod + bootstrapStatements (pre-provision by email hash, then grant)
  migrations/          0000 schema, 0001 append-only triggers, 0002 auth_sessions, 0003 rate_limit_hits,
                       0004 issue_reports (nullable author + CHECK, reporter_hmac unique), 0005 lifecycle columns
                       (resolution_cycle, resolved_by_user_id, verified_at, chronic_reopen, pending_photo_proof,
                       archive_reason), 0006 issues(category, latitude) index, 0007 SLA window and pause columns,
                       users.notification_frequency, notifications.dispatched_at, SLA backfill, 0008 issue_flags,
                       emergency_overrides, contact_reports, spatial_overrides, moderation_actions (append-only),
                       escalation_contacts.department (tier 0 = directory only), evidence storage-key index,
                       0009 ai_analyses.evidence_media_id nullable + owner_tag, 0010 role_grants (append-only triggers)
  wrangler.jsonc       top level = local dev only (name nitw-civic-api-local); env.staging / env.production pin
                       DEV_AUTH_BYPASS=false, PUBLIC_READ_ENABLED=false, AI_PROVIDER=gemini, own D1/R2 (ops fill ids, origins)
  .dev.vars.example    secrets (GOOGLE_CLIENT_ID, JWT_SECRET, ESCROW_ENCRYPTION_KEY, TURNSTILE_SECRET_KEY,
                       optional GEMINI_API_KEY, RESEND_API_KEY + EMAIL_FROM; AI_PROVIDER, GEMINI_MODEL, GEMINI_API_BASE)
  scripts (package)    build:prod-check, db:migrate:remote, db:seed:sql, db:seed:remote, admin:grant-role (also at root)

apps/web/
  build/nitw-assets.ts serves/emits vendor data, font, style.json at /nitw/ and builds sw.js
  build/mediapipe-assets.ts self-hosts the face-detector WASM at /mediapipe/ (outside the bundle)
  build/draco-assets.ts self-hosts three's Draco decoder at /draco/ (outside the bundle, not precached) and
                       points DRACOLoader's import.meta.url defaults there
  build/security-headers.ts writes dist/_headers (CSP names the VITE_API_URL origin; also sent by `vite preview`).
                       A new third-party origin must be added here
  public/models/       blaze_face_short_range.tflite (fetched only on the /report media step)
  public/models/campus/ landmark .glb files + manifest.json (landmarkManifestSchema in @nitw/shared); written by
                       scripts/generate-landmark-glbs.mjs (+ glb-writer.mjs) from nitw.map footprints; a Blender
                       export replaces one by overwriting its .glb (origin = footprint centroid, +Y up, -Z north)
  src/pwa/sw.js        network-first with 4 s fallback, cache writes in waitUntil (production builds only)
  src/vendor/          typed shims: data, graph, route, search, theme, construction
  src/features/home/   "/": HomePage (hero, scorecard, open tickets, health pill), queries (signed out uses a plain
                       client, so a private-mode 401 shows a sign-in prompt instead of redirecting)
  src/features/auth/   "/auth": AuthPage, GoogleSignIn (GIS + Turnstile, scripts.ts loader),
                       DevRoleSwitcher (import.meta.env.DEV only), api (sign in/out, restore,
                       invalidateUserData), roles (labels, safeRedirect)
  src/features/map/    "/map"
    MapPage.tsx        3 columns >=1024px, full-bleed + bottom sheet below
    useMapPage, useRoute, plan-route, queries, campus (data load), state, labels
    search.ts          /map?to=&lng=&lat=&label= deep link (Navigate from an issue); no spatial imports (eager)
    canvas/            MapCanvas, useCampusMap (lifetime, context loss), createMap,
                       civicLayers (zones, 3D, route, theme), issueLayers (+ issue-floors-3d, drawn before
                       buildings-3d), floorBlocks (floor x LEVEL_M click blocks; floorBeacons + beaconHalfM for the X-ray),
                       groupIssues, bindClicks, MapButtons, useMapTheme (theme for PinMap and MiniMap)
                       3D twin: useThreeD (dynamic import on 3D toggle) -> threeDLayer (three.js custom layer
                       'buildings-3d-meshes', lazy chunk) + xray (shell, storey plates, #F3C44E slab, lights)
                       + beacons (floor-report puck/column/cap, drawn over the slab, visual only) + landmarkModels
                       (GLTF/Draco load and placement);
                       landmarks.ts (no three: manifest load, Mercator scene maths, buildings-3d exclusion filter)
    panels/            SearchBox, FilterPanel, ZoneList, QuickChips, ActivityFeed,
                       BuildingDrawer (floors.ts), DetailPanel, RouteCard, BottomSheet,
                       FallbackList (no WebGL), IssueRow
  src/features/issue/  "/i/$issueId" (lazy): IssuePage, queries (detail + observe/verify/status mutations),
                       StatusStrip (+ProgressBar), Evidence (BEFORE/AFTER slider), CommunityActions, IssueTabs,
                       MiniMap (lazy), QrTag + placard.ts (canvas printable tag, lazy qrcode), ResolverPanel, upload-after, SlaLadder
                       (deadline, tiers, "Know your zone"), IssueNotFound
  src/features/triage/ "/triage" (lazy, staff only): TriagePage, TriageCard, CardForms, queries
  src/features/my-reports/ "/my-reports" (lazy): MyReportsPage (Reported, Watching, This device,
                       Notifications), Inbox, IssueList, DeviceTab, queries (useInbox drives the badge)
  src/features/pulse/  "/pulse" (lazy): PulsePage, charts, chart-theme (shared with explore; Recharts only in these chunks)
  src/features/reports/ "/reports", "/reports/$topic" (lazy): bars by zone/building, CSV download
  src/features/zones/  "/zones", "/zones/$zoneId", "/blocks/$anchorId" (lazy)
  src/features/directory/ "/directory" (lazy): instant search, chips, call/email/copy/report
  src/features/admin/  "/admin", "/admin/spatial" (lazy, MODERATOR_ADMIN): queue, override approval, merge, contacts, names,
                       UsersPanel (role + resolver zones/categories)
  src/features/scan/   "/scan" (lazy): ScanPage, useCamera, decode (BarcodeDetector, lazy jsqr), target (in-app only)
  src/features/explore/ "/explore" (lazy): ExplorePage, ExploreChart
  src/features/patrol/ "/patrol" (lazy, staff only): PatrolPage, usePatrol (walk loop), capture (GPS fence, camera),
                       buffer (IndexedDB nitw-patrol-buffer; erased on sign-out), ReviewCard (blur, approve via outbox)
  src/features/report/ "/report?anchor=&floor=&room=": ReportPage, useReport, MediaStep (BlurCanvas),
                       LocationStep (PinMap), DetailsStep (EmergencyBanner), Preview, Outcome,
                       form (step rules), evidence (stamped upload bytes), emergency-contacts,
                       duplicates + DuplicateBanner (FR-11 check before submit, Add my observation)
    media/             sanitize (resize/encode), blur, faces (2.5 s budget), stamp, capture, gate (frame stats)
    ai/                AiSuggest's logic: assist (redacted 720 px frames, light gate), video-frames
    location/          campus-resolver (shared resolver in the browser)
    outbox/            db (IndexedDB nitw-civic-outbox, 20), outbox (send or queue), send (uploadFile by phase; a 2xx is final:
                       unreadable reply replays the draftId, AcceptedError; isOffline = fetch TypeError/timeout or 5xx only), index
                       (sync triggers), owner, turnstile
  src/lib/watchlist.ts anonymous follows, localStorage only, cleared on sign-out and when the session dies
  src/lib/id.ts        randomId (UUID that also works on plain-HTTP LAN origins; use instead of crypto.randomUUID)
  src/lib/             api-client (hc<AppType> + authFetch), session (in-memory token store,
                       deduped refresh, single 401 retry), errors (ApiError.detail for 4xx, userMessage), theme, time (ago)
  src/components/      StatusBadge (status and severity badges, statusClass), SlaBadge (+ deadlineFigure),
                       AppShell (skip link; inline links >=1024px; one "More" menu at every width; 5-slot bottom tabs
                       below 1024px; Triage/Patrol/Admin by role; authRequired -> /auth), RouteError, QueryState,
                       Scorecard (3 headline + 4 supporting), ProfileIssues, ContactCard
  src/styles/          "Road furniture": .stone (milestone: an issue or zone; --cap/--cap-ink/--tone from status-* and
                       sev-* classes), .board (indigo nameplate: names a place), .paint (amber: filing a report only).
                       Barlow Semi Condensed for headings and controls, system-ui for body. Each page owns its h1.
                       base (tokens for both themes, controls, .badge, shared pieces) and
                       shell (header, tabs) with map, panels, auth load eagerly; home, report, issue, scan, triage
                       (also /my-reports), insights, patrol load with their pages. Icons: lucide-react

vendor/nitw.map/       read-only campus data and ES modules
.github/workflows/ci.yml frozen install, typecheck, lint, test, build, build:prod-check, pnpm audit --prod
```

## Notes

- Zones: edit `tools/zone-layout.mjs`, run `node packages/shared/tools/build-zones.mjs`.
- Three unnamed building polygons lie outside `boarder.json`; their assets are stored as `CAMP`.
- `maplibre-gl.css` loads after app CSS: override its classes with higher specificity.
- Create `apps/web/.env.local` and `apps/api/.dev.vars` from their examples before `pnpm dev`.
- Wrangler does not reload `.dev.vars`; restart `pnpm dev` after editing it.
- Auth: access token in memory only; refresh cookie `nitw_rt` (httpOnly, Lax, Path=/api/auth) must be
  same-site with the web app. `/api/auth/refresh` = 200 new session, 204 no cookie, 401 dead/reused.
- Web Google sign-in reads optional `VITE_GOOGLE_CLIENT_ID` / `VITE_TURNSTILE_SITE_KEY`.
- Reporting: server ignores client zone/anchor and re-resolves. Replays of a `draftId` return the same issue.
- Pseudonymous issues and reports carry no user FK (`creator_user_id`, `author_user_id` NULL; CHECK in 0004).
  Never store the global reporter HMAC next to a user id: use `issueVoterHmac` (per issue) instead.
- Media URLs: build with `mediaUrl(config, key)`; never return `evidence_media.public_url` (unsigned) directly.
- Lifecycle writes go through `shared/db/guarded.ts` batches. `status_history` stays append-only (0001).
- Local private mode: `wrangler dev --var PUBLIC_READ_ENABLED:false` (overrides `.dev.vars`).
- Measure bundle sizes with `VITE_API_URL` set, or the entry chunk is misleadingly small.
- NITW Security / Dispensary phone numbers are unset in `features/report/emergency-contacts.ts`.
- Notification rows go only to named creators, named observers and scoped resolvers. Never derive recipients
  from verifications or HMACs, and never exclude the actor on a pseudonymous issue (both would identify them).
- SLA pause is a clock stop: `sla_started_at` and `sla_due_at` shift together; `releasePause` returns unused time.
- Cron locally: `wrangler dev --test-scheduled`, then GET `/__scheduled?cron=*/15+*+*+*+*`.
- Merged issues: reports keep the voter pseudonym of the issue they were filed on; use `hasCorroborated` (detail-service), never a single HMAC lookup.
- `moderation_state`: `flagged` stays listed with media hidden; only `rejected` (and merged) issues disappear.
- Local building names live in `spatial_overrides`; `seedSpatial` reapplies them.
- AI frames are `AI_SCAN` uploads: a draft has no evidence row yet. Never serve or attach that phase.
- `ai_analyses` must never hold a user id; its owner tag is cleared when linked to an issue.
- drizzle-kit table rebuilds can SELECT a newly added column from the old table (0009 was fixed by hand): read the SQL.
- Deploy only with `--env staging|production`. Role changes and the first admin: `/admin` or `pnpm admin:grant-role`.
- Gemini key prefixes do not identify the service (`AQ.` keys also work on AI Studio): Vertex only via `GEMINI_API_BASE`.
- Open items: anonymous-author suspension (decision, still off), the three ops inputs (Cloudflare ids/origins, secrets,
  verified contacts and emergency numbers), real-device staging smoke; see the checklist in audit.md.

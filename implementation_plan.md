# Implementation Plan: NITW Campus Civic Grid

> **Workspace Inspection Status:** Currently `/Users/akashverma/nitw-campus-civic` contains **only** `SRS_NITW_Campus_Civic.md` (`SRS-NITW-CIVIC-001` v1.0, 634 lines). Neither a local `nitw.map` directory nor a `.claude/` config directory exists in this workspace yet; `nitw.map` analysis below is derived from the audited inventory inside `SRS_NITW_Campus_Civic.md` (and a web search confirming `sdc-nitw/nitw.map` is not publicly indexed under that path on GitHub). Attach/clone `nitw.map` before starting Part 1.

---

## 1. Architectural Decisions (`fullstack-dev` Steps 0–1)

*Scope:* `SRS_NITW_Campus_Civic.md` (`FR-01`–`FR-28`, `NFR-01`–`NFR-07`) across Phases 1–3, delivered in small vertical slices.

| Decision | Choice | 1-Sentence Rationale |
|---|---|---|
| **Repo & Layering** | Feature-first TS monorepo (`apps/web`, `apps/api`, `packages/shared`) | Strict `Controller -> Service -> Repository` boundaries keep HTTP, domain rules, and SQL isolated. |
| **Backend & DB** | **Cloudflare Workers + Hono + D1 (SQLite) + Drizzle + R2 + KV** | Fits NITW's $0 edge target and 1.44 km² scale while reusing `nitw.map`'s JS polygon/segment geometry instead of PostGIS. *(Swap path: Supabase Postgres + PostGIS if campus-external GIS grows.)* |
| **API Client** | **Hono RPC (`hc<AppType>`) + TanStack Query + Zod** | End-to-end TypeScript types in `~2 KB` client bundle with zero duplicate DTOs or codegen drift. |
| **Frontend & Map** | **React + Vite + TanStack Router + MapLibre GL JS 6.7.0** | Matches `ebits.in` UX with self-hosted `nitw.map` vector GeoJSON/fonts and zero external tile runtime cost. |
| **Auth & Privacy** | **Google OAuth (`hd` check) + httpOnly refresh + Turnstile** | Restricts writes to `@student.nitw.ac.in` / `@nitw.ac.in` while supporting HMAC pseudonymous display. |
| **Real-Time** | **TanStack Query polling + KV-cached feeds** | Simplest fit for civic feeds; add SSE only later if `/triage` needs live push. |
| **Errors & Logs** | Typed `AppError` classes + global `onError` + JSON logs (`request_id`) | Eliminates silent catches, raw stack leaks, and unstructured `console.log`. |

---

## 2. How to Use `nitw.map` (Zero-Fork Integration)

From `SRS_NITW_Campus_Civic.md` inspection, `nitw.map` is a zero-build ES-module MapLibre 6.7.0 codebase. **Do not copy or re-implement its math or data manually.**

1. **Consume Upstream Data Cleanly:** Mount `nitw.map` as a read-only git submodule (or CI sync from `dist/` + `SHA256SUMS`), importing:
   - `data/raw/`: `boarder.json` (`way/469538078`), `buildings.json` (`162` polygons; `76` unnamed), `roads.json` (`147` segments), `amenities.json` (`13`), `entrances.json` (`42`).
   - `data/curated/`: `places.json` (`12` aliases like `CRIF`/`NAB`), `features.json` (`26`), `rooms.json` (`6`), `tags.json`.
2. **Import Spatial & Routing Modules Directly (Shared Client + Worker):**
   - `js/geo.js`: `contains()`, `metres()`, `centroid()`, `nearestOnSegment()`, `LEVEL_M = 3.2` -> powers perimeter check (`CAMPUS_BOUNDS`), `<=25m` outdoor dedupe, and `floor * 3.2m` 3D pin height.
   - `js/graph.js` + `js/route.js` + `gatesOf()`: powers native walk/cycle `Navigate` from user location to nearest building entrance.
   - `js/search.js` + `js/theme.js`: powers fuzzy building/room search and `#5BC8FF` live-route accent parity.
3. **Add Only 2 Thin Civic Overlays (Never Edit Raw OSM):**
   - `zones.json`: 7 sector polygons (`ACAD`, `CENT`, `MHOST`, `OHOSP`, `LHOST`, `SPRT`, `UTIL`).
   - `asset_display_overrides.json`: fixes known OSM tag quirks (`Education`/`Metallurgy` dept tags, `76` unnamed polygons, `abandoned=yes` notices) locally; optional `"Suggest Map Update"` hook formats PR/payloads upstream to `nitw.map/survey/`.

---

## 3. Web Search Analysis (Technical Validation)

1. **Edge Stack (`Hono + Workers + D1 + Drizzle` vs `Supabase + PostGIS`):**
   - *Finding:* D1 lacks PostGIS `GIST` indexes and `ST_AsMVT`, falling back to flat bounding boxes (`lat BETWEEN`), whereas PostGIS handles complex multi-polygon intersections natively.
   - *Verdict:* Because NITW has only `162` buildings, `147` roads, and `7` static zone polygons, running `nitw.map/js/geo.js` containment/distance in the Worker + client (with `spatial_assets` indexed by `zone_code` and `osm_anchor` in D1) avoids PostGIS operational cost while keeping `Hono` (`~14 KB`) sub-50ms at the edge.
2. **Typed API (`Hono RPC` vs `tRPC`):**
   - *Finding:* Hono `hc` adds `~2 KB` gzipped vs tRPC's `~12 KB` client + `~20-30 KB` server adapters, while preserving standard REST routes (`/api/...`, `/health`, CSV exports).
   - *Verdict:* Use **Hono + `@hono/zod-validator` + `hc<AppType>` + TanStack Query**; switch to tRPC only if complex nested union inference becomes dominant.
3. **MapLibre GL JS Mobile PWA Performance:**
   - *Finding:* >50–100 DOM `maplibregl.Marker` nodes tank mobile frame rates; 3D `fill-extrusion` and full Retina DPR drain mobile GPUs.
   - *Verdict:* Render issue pins via WebGL **Symbol/Circle layers** with `cluster: true`, gate `fill-extrusion` to `minzoom >= 15`, clamp `pixelRatio: Math.min(window.devicePixelRatio, 2)`, call `map.remove()` on route teardown, and cache GeoJSON/fonts in `sw.js`.
4. **Client-Side Privacy Blurring:**
   - *Finding:* `@mediapipe/tasks-vision` (BlazeFace short-range `.tflite` is `~230 KB`, lazy WASM runtime `~300–600 KB`) outperforms legacy TF.js (`>1 MB`). Short-range models miss small distant faces in wide photos unless tiled (`2x2` crops + NMS).
   - *Verdict:* Lazy-load MediaPipe **only** on `/report` camera capture; tile high-res frames; fall back immediately (`>2.5s`) to manual canvas brush redaction + WebP compression (`<=1600px`, `0.82`).
5. **Claude / AI Token & Hallucination Control:**
   - *Finding:* Full conversation history is re-sent every turn; unused MCP schemas add `2K–10K+` tokens each; context rot drives hallucinations.
   - *Verdict:* Keep `CLAUDE.md` `<150` lines, disable unused MCPs (`/mcp`), prefer CLI tools + targeted `rg`/line reads, run deterministic compiler/test checks on every slice, and isolate tasks with `/clear` + subagents.

---

## 4. Skills, Tools & Anti-Hallucination Prescription for Claude / AI

### Installed Skills Map (Load Only 1–2 Relevant Skills per Slice)
- **Foundations (All Parts):** `spec-driven-dev` (track `implementation_plan.md`, `testing.md`, `bugs.md`), `fullstack-dev` (7 Iron Rules, 3-layer separation), `senior-fullstack` (1 vertical slice + contract-first check).
- **Schema & API Parts:** `database-design` (Drizzle/D1 schema & indexes), `api-patterns` (envelopes, cursor pagination, REST codes).
- **UI & Map Parts:** `frontend-design` (clean design tokens, WCAG AA, zero decorative bloat).
- **Security & Verify:** `sec-net-audit` (RBAC, rate limits, R2 magic-byte MIME check), plus `browser` subagent / Playwright for smoke UI checks; `find-skills` only if adding specialized Cloudflare/MapLibre skills.

### Token-Minimization & Precision Rules
1. **Lean `CLAUDE.md` (<150 lines):** Put exact commands (`pnpm dev`, `tsc --noEmit`, `vitest`, `wrangler`), folder tree, and *"Do NOT re-implement `nitw.map/js/*`"* — zero prose essays.
2. **Never Feed Whole Files:** Never paste the 82 KB SRS or raw GeoJSON (`buildings.json`/`roads.json`) into context. Use `rg -n` + 50–120 line slices and extract only the active Part's Zod schema.
3. **Compile-Time Guardrails Over Prose:** Define `packages/shared` **Zod schemas + Drizzle tables first**. Let `tsc --noEmit` and `vitest` catch wrong field names instead of asking AI to double-check itself verbally.
4. **CLI > MCP:** Disable unneeded MCP servers (`/mcp`). Prefer `rg`, `fd`, `gh`, `wrangler`, `drizzle-kit`, and pipe verbose test logs through `--reporter=dot` or tail/grep hooks.
5. **Session & Model Discipline:** `/clear` between Parts; `/compact keep schema + active routes` mid-part; use fast/light subagents (`research` / Haiku / Flash) for codebase search & unit-test scaffolding, frontier reasoning only for RBAC/lifecycle/spatial-pipeline logic; verify unfamiliar MapLibre v6 / TanStack Router APIs via docs search before writing code.
6. **Anti-Bloat Rule:** Reject factory/abstraction layers for single-use helpers; max ~150 lines per handler/service module.

---

## 5. Brief Part-by-Part Implementation Plan (`[Proposed]` Targets)

Refine one Part at a time; do not start Part `N+1` until Part `N`'s verify gate passes.

### Part 0 — Monorepo, `CLAUDE.md` & Core Contracts
- **Goal:** Scaffold `apps/web` (Vite + React + TanStack Router/Query), `apps/api` (Hono + Cloudflare Workers + Drizzle), `packages/shared` (Zod schemas, `13` categories, `7` status states, `AppError` types, `NITW-INFRA-<ZONE>-<CODE>` Crockford Base32 ID helper), `.env.example`, `/health`, `/ready`, `CLAUDE.md`.
- **Skills:** `spec-driven-dev`, `fullstack-dev`, `api-patterns`, `database-design`.
- **Verify:** `pnpm typecheck`, `pnpm lint`, `curl /health` -> `200`.

### Part 1 — Spatial Foundation & Interactive Map (`/map`, `FR-01`–`FR-04`)
- **Goal:** Mount `nitw.map` `dist/` + `js/geo.js`, `js/graph.js`, `js/route.js`; author `zones.json` (7 sectors) + `asset_display_overrides.json`; seed `zones` & `spatial_assets` in D1; build 3-column desktop / bottom-sheet mobile `/map` (WebGL Symbol clusters, `minzoom 15` 3D `fill-extrusion` at `levels * 3.2m`, search aliases, A* `Navigate` route in `#5BC8FF`, `sw.js` offline cache).
- **Skills:** `frontend-design`, `fullstack-dev`.
- **Verify:** Map loads `<2.0s` (or cached offline), building tap groups by floor, A* route renders to `gatesOf()`.

### Part 2 — Auth, RBAC & Pseudonymous Escrow (`FR-05`, `NFR-04`)
- **Goal:** Google OAuth SSO verifying `hd` in `{student.nitw.ac.in, nitw.ac.in}`, Turnstile middleware, httpOnly refresh token + silent 401 retry, `requireRole()` middleware (`STUDENT`, `FACULTY_STAFF`, `RESOLVER` scoped by zone/category, `MODERATOR_ADMIN`), HMAC `reporter_hmac` + isolated `reporter_identity_escrow` table.
- **Skills:** `fullstack-dev`, `sec-net-audit`.
- **Verify:** Integration tests confirm non-NITW domain rejected (`403`), pseudonymous projection omits `creator_user_id`, resolver cannot verify own fix.

### Part 3 — 2-Step Reporting, Privacy Engine & R2 Uploads (`FR-05`–`FR-08`, `NFR-03`)
- **Goal:** Media-first `/report` flow: browser resize (`<=1600px` WebP `0.82`, EXIF stripped) + lazy MediaPipe BlazeFace blur (with manual brush fallback) + IST/Zone/ID bottom audit strip; spatial pin pipeline (`boarder.json` fence -> `zones.json` -> `buildings`/`entrances`/`amenities`/`roads` snap -> dynamic Floor/Room picker); IndexedDB `nitw-civic-outbox`; signed R2 presigned PUT + server magic-byte check.
- **Skills:** `frontend-design`, `fullstack-dev`, `sec-net-audit`.
- **Verify:** Outside-campus pin blocked; offline submit queues in IDB and syncs on reconnect; uploaded R2 image has zero EXIF.

### Part 4 — Issue Lifecycle, Dedupe, QR & Community Verification (`FR-09`–`FR-16`)
- **Goal:** Immutable `/i/:issueId` detail (`BEFORE`/`AFTER` slider, `About|Reports|History|Location`, QR download); spatial + same-floor duplicate pre-check (`<=25m` outdoor / `osm_anchor + floor` indoor); `I saw it too` (`observation_count`); `/scan` QR + fixed location stickers; append-only `status_history`; mandatory `AFTER` photo gate; `Verify fix` (`>=2`) & auto-`Reopened` (`disputed_count >= 2`, `CHRONIC_REOPEN` at `>=3`).
- **Skills:** `senior-fullstack`, `api-patterns`, `database-design`.
- **Verify:** Unit + D1 transaction tests for state transitions, duplicate vote guard, and auto-reopen trigger.

### Part 5 — Triage Inbox, SLA Engine & Escalation (`FR-24`–`FR-26`)
- **Goal:** Scoped `/triage` mobile-first inbox sorted by `severity + log2(observations) + sla_overdue`; bulk `Acknowledge`; external Estate/CISC ticket linking; Cloudflare Cron SLA timer (`Tier 1..4` auto-escalation, `WAITING_PARTS` pause up to 14d); in-app/email notifications (`/my-reports`).
- **Skills:** `fullstack-dev`, `frontend-design`.
- **Verify:** Cron test triggers Tier-2 alert on simulated SLA breach; `Wrong Zone` transfer logs `status_history` cleanly.

### Part 6 — Pulse Analytics, Zones, Directory & Admin (`FR-13`, `FR-20`–`FR-23`, `FR-27`–`FR-28`)
- **Goal:** `/pulse` Recharts SLA KPIs; `/reports/:topic` sanitized CSV export; `/zones/:zoneId` & `/blocks/:anchorId` profiles (`Know Your Zone`); `/directory` contacts; `/admin` moderation queue, canonical merge (`A <- B`), and `nitw.map` sync diff console.
- **Skills:** `api-patterns`, `frontend-design`, `sec-net-audit`.
- **Verify:** CSV omits all PII; canonical merge redirects `/i/<B>` to `<A>`; flagged (`>=3`) items auto-hide pending review.

### Part 7 — Phase 3 AI & Walk Patrol (`FR-17`–`FR-19`)
- **Goal:** Opt-in `/report` Vision AI suggestion (strictly post-redaction, draft-only); `/explore` Ask Campus AI (read-only parameterized queries over anonymized aggregates + Recharts); `/patrol` geo-fenced outdoor-only (`roads.json`) 60s IDB ring-buffer draft queue (auto-paused inside hostel polygons).
- **Skills:** `sec-net-audit`, `fullstack-dev`.
- **Verify:** Unredacted media rejected; NL query cannot access `users`/`reporter_identity_escrow`; patrol pauses inside `MHOST`/`OHOSP`/`LHOST`.

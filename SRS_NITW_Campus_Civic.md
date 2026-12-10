# Software Requirements Specification (SRS): NIT Warangal Campus Civic & Infrastructure Issue-Tracking Platform

**Document ID:** `SRS-NITW-CIVIC-001`  
**Version:** `1.0`  
**Date:** 2026-11-27  
**Target Institution:** National Institute of Technology, Warangal (NITW), NH-163, Warangal 506004, Telangana  
**Reference Benchmark:** [https://ebits.in](https://ebits.in) (Live Public Audit & Client Bundle Inspection)  
**Spatial Foundation:** [https://github.com/sdc-nitw/nitw.map.git](https://github.com/sdc-nitw/nitw.map.git)  
**Prepared By:** Senior Product Manager & Solutions Architect  

> **Provenance & Verification Key**
> Every requirement and technical claim in this document distinguishes strictly between directly observed evidence and proposed campus engineering adaptations:
> - `[Observed: ebits.in]` — Directly verified in live browser inspection, network routes, rendered UI, SSR HTML, or production client bundles on `https://ebits.in`.
> - `[Observed: nitw.map]` — Directly inspected in source code, GeoJSON/JSON datasets, Python tooling, and Cloudflare Worker backend of `sdc-nitw/nitw.map`.
> - `[Inferred: client JS]` — Client behavior inferred from inspected production JavaScript bundles of `ebits.in` where authenticated UI could not be executed live.
> - `[Proposed: NITW]` — New architecture, schema, policy, or feature adaptation designed specifically for NIT Warangal.
> - `[Auth-Gated / Unobserved]` — Reference route or mutation on `ebits.in` / `nitw.map` inaccessible without privileged credentials; documented with exact gate behavior observed.

---

## 1. Executive Summary & Product Vision

### 1.1 Campus Problem Statement
Across NIT Warangal's ~1.44 km² campus (`CAMPUS_BOUNDS`: `[79.5263, 17.9780]` to `[79.5376, 17.9888]` `[Observed: nitw.map]`), residential hostels (housing thousands of students across Blocks 1–14, the 1,800-unit Ramaapa Ultra Mega Hostel, 1,000-unit Mega Hostel, DASA Block, Ladies Hostels, and Kalam International Hall), academic departments, laboratories, messes, water systems, and campus roads generate continuous day-to-day maintenance issues. Today, campus issue reporting suffers from five structural failures:

1. **Fragmented, Ephemeral Channels:** Faults are reported via ad-hoc hostel WhatsApp groups, verbal complaints to block caretakers, scattered emails to CISC or the Estate Office, or paper registers. Complaints disappear once scrolled past or closed informally.
2. **Duplicate Storms:** When a drinking-water cooler fails in Mega Hostel or Wi-Fi drops in the New Academic Building (NAB), dozens of students report the same issue independently with no spatial deduplication.
3. **Zero Spatial Precision:** Text descriptions like *"near third floor corridor"* or *"road beside Metallurgy"* fail to anchor faults unambiguously across complex multi-block buildings—especially where OSM/campus naming has ambiguities (`76` of `162` mapped building polygons in `nitw.map` currently lack names `[Observed: nitw.map]`).
4. **Black-Box Resolution & Unverified Closures:** Students have no visibility into expected fix timelines (SLAs), who owns the repair (Hostel Caretaker vs. Estate Electrical vs. CISC), or whether an issue marked "done" was actually fixed.
5. **No Institutional Memory:** Recurring failures (monsoon waterlogging points, chronic dark spots on internal roads, repeated pipe leaks) lack durable longitudinal history across semesters.

### 1.2 Product Vision
**NITW Campus Civic Grid** brings the civic accountability model pioneered by **`ebits.in`** `[Observed: ebits.in]` directly onto **`nitw.map`** `[Observed: nitw.map]`:

- **Permanent Digital Identity:** Every verified physical fault receives an immutable public/campus identifier (`NITW-INFRA-<ZONE>-<CODE>`) and scannable QR code/permalink (`/i/<ID>`), functioning like `ebits.in`'s `EBIT-CIVIC-BLR-<ID>` `[Proposed: NITW]`.
- **Single Geospatial Source of Truth:** Instead of maintaining a separate campus map, the platform embeds and syncs directly with `nitw.map`'s MapLibre GL JS 6.7.0 layers, OSM `@id` anchors, campus boundary, building footprints, road graphs, and A* pedestrian/cycle routing `[Observed: nitw.map]`.
- **Evidence-First Lifecycle & Peer Verification:** Issues track `BEFORE` and `AFTER` photographic evidence, append-only status transitions (`Open` → `Acknowledged` → `Under review` → `In progress` → `Resolved` → `Reopened` / `Archived`), automatic SLA escalation clocks, and mandatory student verification before a fix is locked as resolved `[Proposed: NITW]`, adapted from `[Observed: ebits.in]`.
- **Privacy-Preserving Campus Governance:** Google SSO restricted to `@student.nitw.ac.in` and `@nitw.ac.in` prevents internet spam while enabling optional pseudonymous student reporting and client-side PII redaction (EXIF stripping + face/ID-card blurring) `[Proposed: NITW]`.

---

## 2. Reference Audit & Campus Feature Mapping (`ebits.in` → College Platform)

### 2.1 Observed Technical Baseline (`ebits.in`)
During live inspection, `ebits.in` presented the following architecture and data volume `[Observed: ebits.in]`:
- **Frontend Stack:** Vite + React + TanStack Start / TanStack Router + TanStack Query, Lucide icons, Recharts (used in `/civic/explore`), Tailwind utility tokens, MapLibre GL JS (2D/3D `fill-extrusion`, H3 Resolution-12 cell clustering via `h3-js`, heatmaps) backed by OpenFreeMap (`tiles.openfreemap.org`) and Esri World Imagery + Labels.
- **Backend Stack:** Supabase JS client querying `civic_ebits`, `civic_reports`, `civic_history`, `civic_evidence`, `user_roles`, and `government_contacts`, plus RPCs `create_civic_ebit`, `add_civic_observation`, `attach_civic_evidence`, `record_civic_escalation`, and `set_civic_complaint`; storage served via `/api/public/evidence/<path>` (`civic-evidence` bucket) and Vercel Blob assets in `/directory`.
- **Observed Live Scale:** `/civic/map` displayed `9217 active | 9533 EBiTs` (including `Patrol (242)` and `Good roads (176)`), partitioned into `5` corporations (`GRID-BLR-CENTRAL-001` 63 wards, `NORTH` 72, `SOUTH` 72, `EAST` 50, `WEST` 112 = `369` wards); `/directory` indexed `2059` contacts/leaders.

### 2.2 Feature-by-Feature Mapping Matrix

Verdicts follow strict product triage criteria: **Keep As-Is**, **Adapt for Campus**, **Defer to Phase 2**, or **Drop**.

| # | `ebits.in` Feature / Route | Observed Implementation Details `[Observed: ebits.in]` | Verdict | NITW Campus Adaptation & Engineering Rationale `[Proposed: NITW]` |
|---|---|---|---|---|
| 1 | **Permanent Issue Identity (`/civic/e/$ebitId`)** | Permanent `EBIT-CIVIC-BLR-<HEX>` ID (e.g., `EBIT-CIVIC-BLR-741A55EC78C285DE`), clean permalink, share card, QR code footer. | **Adapt for Campus** | Replace prefix with `NITW-INFRA-<ZONE>-<CODE>` (e.g., `NITW-INFRA-MHOST-7K4Q9M`) and route `/i/:issueId`. Preserves institutional memory across batches when hostel blocks or roads suffer chronic faults. |
| 2 | **Interactive Civic Map (`/civic/map`)** | 3-column desktop view: left filter/corporation panel, MapLibre 2D/3D center (`Markers \| Heatmap \| Wards`), right `LATEST ACTIVITY` stream. | **Adapt for Campus** | Keep 3-column desktop & full-bleed mobile PWA map, but swap MapLibre basemap/boundaries for `nitw.map`'s self-hosted MapLibre GL JS 6.7.0 style, OSM building polygons (`162`), roads (`147`), and campus zone overlays. Add Floor/Vertical badge clustering for high-rise hostels (`10`-level Ramaapa, `8`-level Mega Hostel). |
| 3 | **Map Tile Providers (OpenFreeMap + Esri Satellite)** | External tile dependencies (`tiles.openfreemap.org/planet` + Esri World Imagery + Labels). | **Adapt for Campus** | Primary vector map uses `nitw.map`'s self-hosted GeoJSON + local `font/{fontstack}/{range}.pbf` (works inside low-bandwidth hostels/offline SW cache). Retain optional toggleable Satellite Imagery layer for outdoor roof/drainage inspection. |
| 4 | **Civic Hierarchy (`City -> 5 Corporations -> 369 Wards -> H3 Cell`)** | Municipal hierarchy (`GRID-BLR-<CORP>-W<NUM>`), zone/division/AC metadata, GBA boundary enforcement (`Outside the GBA wards` sheet). | **Adapt for Campus** | Map to **`NITW Campus -> 7 Zones/Sectors -> Building/Hostel/Road (`osm_anchor`) -> Floor & Room`**. Enforce NITW `boarder.json` boundary (`way/469538078`). Retain H3 Res-12 cell optionally as secondary spatial aggregation index alongside `osm_anchor`. |
| 5 | **Quick Camera + 30s Video + 2-Step Report Flow (`/civic/report`)** | Photo-first capture (`Tap for photo · hold for 30s video` + `Continue without a photo`), Step 1 Location/Ward auto-match, Step 2 Category/Title/Details/Severity. | **Adapt for Campus** | Keep fast 2-step flow; extend Step 1 to auto-detect **Zone + Building/Road + optional Floor/Room**. Add IndexedDB offline report queue for hostel basements, labs, and campus Wi-Fi dead zones. |
| 6 | **Client-Side Media Processing & Privacy Copy** | Canvas resize `maxDimension: 1600`, WebP/JPEG @ `0.82` (strips EXIF implicitly), video max `15,728,640` bytes (15 MB), IST/lat-lng/ward/ID bottom watermark. Warning copy only (*"Avoid faces & license plates"*)—**no auto-blurring observed**. | **Adapt for Campus** | Retain `1600px` WebP compression, EXIF stripping, `15 MB` video cap, and audit watermark. **Upgrade privacy control:** add client-side face/NITW-ID-card detection & automatic Gaussian blur before upload or AI inspection. |
| 7 | **Issue Categories (11 Civic Classes)** | `POTHOLE`, `ROAD_DAMAGE`, `GARBAGE`, `DRAINAGE`, `STREETLIGHT`, `FLOODING`, `FALLEN_TREE`, `FOOTPATH`, `TRAFFIC_OBSTRUCTION`, `ILLEGAL_BANNER`, `OTHER`. | **Adapt for Campus** | Replace Bengaluru municipal classes with campus infrastructure categories: `WATER_SUPPLY`, `WASHROOM_SANITATION`, `ELECTRICAL_LIGHTING`, `WIFI_NETWORK`, `HOSTEL_MAINTENANCE`, `MESS_HYGIENE`, `ROAD_PATHWAY`, `DRAINAGE_WATERLOGGING`, `GARBAGE_WASTE`, `CLASSROOM_LAB_AV`, `SAFETY_HAZARD`, `TREE_GROUNDS`, `OTHER`. Drop `ILLEGAL_BANNER` and city `TRAFFIC_OBSTRUCTION`. |
| 8 | **Spatial Duplicate Detection** | Triggers before creation when distance `<= 20 m`, matching category (or drainage group), active OR observed within `30` days; shows top `2` candidates + `Add my observation`. | **Adapt for Campus** | Adapt threshold to `<= 25 m` outdoor AND **exact `osm_anchor` + same floor** matching inside multi-storey academic/hostel buildings so Room 804 isn't merged with Ground Floor leaks while 50 reports of the same corridor outage cleanly merge. |
| 9 | **`I saw it too` Observation Counter** | Photo overlay + `add_civic_observation` RPC incrementing `observation_count` and attaching corroborating notes/media. | **Keep As-Is** | Directly applicable to campus hotspots; `observation_count` weights severity triage prioritization for Estate Office / Wardens. |
| 10 | **7-State Lifecycle & Progress Stepper** | Internal states: `Open`, `Acknowledged`, `Under review`, `In progress`, `Resolved`, `Reopened`, `Archived`; detail page shows 3-stage bar (`Open` → `Under review` → `Resolved`). | **Keep As-Is** | Retain full 7-state machine in backend & triage portal; show clear citizen-facing progress stepper on `/i/:issueId`. |
| 11 | **`BEFORE` / `AFTER` Photo Evidence & Community Verification** | Side-by-side `BEFORE`/`AFTER` viewer, `ALL UPLOADED PHOTOS` strip, `Verify fix` & `Not an issue?` CTAs updating `verified_count` / `disputed_count`. | **Keep As-Is** | Critical for campus trust. Enforce mandatory `AFTER` proof (or moderator override for invisible IT fixes) before `Resolved`, and auto-reopen on student verification dispute quorum (`>= 2` verified disputes). |
| 12 | **Immutable History Tabs (`About \| Reports \| History \| Location`)** | Append-only `civic_history` event log (`event_type`, `from_status`, `to_status`, `note`, `actor_label`, `created_at`) + map location tab. | **Keep As-Is** | Preserves non-repudiable timeline across Maintenance Office handoffs and academic years. Replace Google Maps `Navigate` button with native **`nitw.map` A* walk/cycle routing** (keep Google Maps as secondary fallback). |
| 13 | **QR Tag & `/scan` Scanner** | QR generator per issue + `/scan` camera stream, gallery image upload, and manual EBiT ID lookup. | **Adapt for Campus** | Keep `/scan` QR/ID scanner and extend QR placards to physical **Hostel Wings, Water Coolers, Mess Halls, and Lecture Halls** (`curated/rooms.json`), pre-filling exact Zone + Building + Floor/Room on scan. |
| 14 | **Fix Deadline & 5-Step Sakala/GBA/RTI Escalation Ladder** | Live SLA timer (`Day 44 of 2 · 43 days overdue`), Karnataka Sakala / GBA / RTI 5-step ladder, and `Draft RTI application` modal. | **Adapt for Campus** | Replace Sakala Act & Municipal RTI workflow with **NITW Campus Maintenance SLA Escalation Ladder**: Tier 1 (Hostel Caretaker / Junior Engineer / CISC Desk) → Tier 2 (Hostel Warden / Assistant Engineer) → Tier 3 (Chief Warden / Executive Engineer / Dean PD / Dean SW) → Tier 4 (Registrar / Director Grievance Summary). |
| 15 | **`Know Your Ward` Org Tree & Logged WhatsApp/Email Escalation** | Category-routed starting officer (`JHI`, `AEE Electrical`, `AEE SWD`, `ACF`, `AEE Roads`), hierarchy tree, Call/WhatsApp(`wa.me`)/Email buttons logged via `record_civic_escalation`. | **Adapt for Campus** | Replace municipal engineers with **`Know Your Zone / Block` Duty Matrix** (Hostel Caretaker, Faculty-in-Charge/Warden, Estate Civil/Elec Engineer, CISC Network Admin) with one-tap Email / Helpdesk / Campus WhatsApp deep-links and escalation audit logging. |
| 16 | **External Official Complaint Linker (`GBA / Sahaya` Ticket)** | `Got a complaint number from GBA / Sahaya?` field (`set_civic_complaint` RPC) linking external municipal ticket IDs. | **Adapt for Campus** | Adapt to link existing **Estate Office Work Order #, Hostel Register Ref #, or CISC Ticket #** so offline/legacy maintenance approvals synchronize with the public campus tracker. |
| 17 | **Ward Spending & Public Works Nearby (BBMP OpenCity Bills)** | Ward spending cards in `/civic/dashboard` and `/civic/ward/$id` + spatial fuzzy matching (`Possible match · X%`) against OpenCity municipal contractor bills. | **Drop** *(Bills)* / **Adapt for Campus** *(Dashboard)* | NITW does not publish structured BBMP-style OpenCity line-item contractor JSON per ward; **Drop** contractor bill matching. **Adapt** Ward Spending KPIs on Pulse into **Maintenance SLA Compliance, Median Resolution Time, Open Backlog, & Reopen Rate** per Zone/Hostel. |
| 18 | **Pulse Analytics Dashboard (`/civic/dashboard`)** | Citywide KPIs (`Total Issues`, `Open`, `Resolved`), ward charts, spending comparison. | **Adapt for Campus** | Implement in **Phase 2** as `/pulse`: campus-wide & per-zone SLA compliance %, median time-to-acknowledge/fix, weekly trend charts, and hostel/academic comparison boards. |
| 19 | **Thematic Drain Report (`/civic/reports` — Raja Kaluve)** | Dedicated stormwater drain/lake issue tracker, KPI summary, ranked ward table, and CSV export (`/civic/reports/ward/$id`). | **Adapt for Campus** | Adapt in **Phase 2** as **Thematic Campus Audits** (`/reports/:topic`): Monsoon Waterlogging & Drains, Drinking Water & Coolers, Streetlight Dark Spots, Campus Wi-Fi Dead Zones, Hostel Washroom Health — preserving CSV export for Student Council/Dean reviews. |
| 20 | **Sentinel-2 NDVI Vegetation & Satellite Pass Schedule** | Live NDVI vegetation bar and upcoming Sentinel-2 pass timestamps on `/civic/ward/$id`. | **Drop** | Sentinel-2 (`10m` spatial resolution) is designed for city wards, not individual campus blocks (`nitw.map` already models campus paths/greenery with sub-meter OpenStreetMap surveys). Adds complexity without maintenance utility. |
| 21 | **Bilingual English / Kannada Animated Switcher** | Brand header & hero toggle (`grid` / `ಗ್ರಿಡ್`, Kannada callouts). | **Drop** | NIT Warangal operates academically and administratively in **English** across a pan-India/international student body. Drop Kannada localization to avoid unused translation overhead; keep clean extensible i18n keys only if Telugu/Hindi labels are later requested for ground maintenance staff. |
| 22 | **Civic Directory (`/directory`)** | Helplines (`112`, `1533`, `1912`, `1916`), Bengaluru civic offices, Karnataka Ministers/MLAs/MPs (`2059` results), search & department filter chips. | **Adapt for Campus** | Deliver in **Phase 2** as **Campus Services & Escalation Directory**: Security Control Room, NITW Dispensary/Ambulance, Hostel Offices, Estate Engineering Divisions, CISC IT Helpdesk, Anti-Ragging/ICC, SAC, and Student Council Maintenance Secretaries. |
| 23 | **Ask Civic AI (`/civic/explore` Beta)** | Natural-language Q&A returning structured text, Recharts charts, ward rankings, and map overlays with hallucination disclaimer. | **Defer to Phase 2** *(Target: Phase 3)* | Defer to **Phase 3** as **Ask Campus AI** backed strictly by verified read-only SQL/JSON queries over NITW issues, zones, and SLAs (e.g., *"Which hostel had the longest water outage repair time this semester?"*). |
| 24 | **AI Street Scan (`/civic/ai-scan`)** | Auth-gated 15s video capture sampled at `1.5 fps` (max `6` frames, `720px` @ `0.72` JPEG), Gemini Vision auto-classification & `box_2d` bounding boxes, deduped at `2.5s` / `15m`. | **Defer to Phase 2** *(Target: Phase 3)* | Defer to **Phase 3** as **AI Photo/Clip Assist**: auto-suggest campus category, severity, and `box_2d` fault crop *only after* on-device face/ID-card redaction, reducing student typing effort while keeping user confirmation mandatory. |
| 25 | **AI Dashcam / Patrol Mode (`/civic/patrol`)** | Auth/Inspector-gated continuous `60s` IndexedDB rolling video segments (`1.2 Mbps`), frame quality gate (`sharpness >= 90`, `brightness 35–230`, `contrast >= 18`), sampling only at `speed >= 4 km/h`, `15m` spacing, max `40` reports/ride. | **Defer to Phase 2** *(Target: Phase 3 evaluation)* | High-speed motorized car dashcam (`4 km/h` minimum cutoff, windshield mount assumptions) fits poorly indoors or in hostels, so **drop car-dashcam telemetry**. Re-evaluate for **Phase 3** as an opt-in **Campus Walk/Cycle Patrol Mode** (speed floor lowered to `~1.5–2 km/h`, `burstFrames` capped, restricted to verified Maintenance Committee/Estate Scouts on outdoor campus roads/drains). |
| 26 | **Anonymous Public Reporting vs. Auth Flows** | Citizen report submission explicitly works unauthenticated (`anonymous resident` notice observed in `/civic/report`), while `/dashboard`, `/my-reports`, AI Scan, Patrol, and Fix Verification gate behind `/auth` (Google/Apple/Email). | **Adapt for Campus** | Unlike open Bengaluru streets, an unauthenticated campus form is vulnerable to internet bots and off-campus prank spam. **Require NITW Google SSO (`@student.nitw.ac.in` / `@nitw.ac.in`)**, while preserving reporter safety via an **opt-in Pseudonymous Public Display mode** (reporter appears publicly as `Anonymous Resident` while SSO prevents spam). |

---

## 3. User Roles & Access Control (RBAC)

### 3.1 Campus Personas & Scopes

| Role Identifier | Persona Description | Authentication & Verification Basis | Operational Scope |
|---|---|---|---|
| `PUBLIC_GUEST` | Prospective students, visitors, alumni, or non-signed-in viewers *(if campus policy enables public read)* | None (Unauthenticated) | Read-only access to public campus map/issues *(configurable: may be hidden entirely if Admin chooses Campus-Only visibility)*. Zero write access. |
| `STUDENT` | B.Tech, M.Tech, M.Sc, MCA, MBA, and Ph.D. students (Hostel residents & day scholars) | Google OAuth SSO (`hd=student.nitw.ac.in`) | Report issues (named or pseudonymous), upvote (`I saw it too`), add field observations, verify/dispute fixes in any zone, view `/my-reports` & `/pulse`. |
| `FACULTY_STAFF` | Teaching faculty, lab staff, administrative officers, campus quarter residents | Google OAuth SSO (`hd=nitw.ac.in`) | Same reporting, observation, and verification rights as `STUDENT`, with priority academic/lab equipment context tags. |
| `RESOLVER` | Hostel Caretakers, Hostel Wardens, Estate Office Engineers (Civil/Electrical/Water/Sanitation), CISC IT Staff, Security Desk | `@nitw.ac.in` SSO + explicitly assigned `(zone_id[], category_id[])` scope by Admin | View assigned triage inbox (`/triage`), transition status (`Acknowledged` → `Under review` → `In progress` → `Resolved`), attach official `AFTER` photos, link Estate/CISC ticket IDs, flag invalid/out-of-scope issues for reassignment. Cannot self-verify fixes (`Verify fix` restricted to non-resolver community). |
| `MODERATOR_ADMIN` | Student Developer Club (SDC) Maintainers, Chief Warden Nominee, Dean (SW) / Dean (PD) Office Admins | `@nitw.ac.in` / nominated `@student.nitw.ac.in` + RBAC allowlist (`user_roles` equivalent) | Full moderation queue (`/admin`): merge duplicates, reject/archive abusive spam, trigger `nitw.map` spatial catalog sync, edit `zones.json`, maintain Directory & SLA escalation contacts, audit abuse logs under dual-approval policy. |

### 3.2 Authentication, Campus Domain Binding & Pseudonymous Reporting
1. **Institutional Google OAuth SSO (Reusing `nitw.map` Auth Pattern):** Directly adopt the Google ID token `hd` domain restriction implemented in `nitw.map/backend/src/app/survey.py` (`nitw.ac.in` and `student.nitw.ac.in`) `[Observed: nitw.map]`. Drop Apple Sign-In and open email/password signup observed on `ebits.in/auth` `[Observed: ebits.in]` to guarantee every write action maps 1:1 to a verified NITW member.
2. **Pseudonymous Reporting (Anti-Retaliation Safeguard):**
   - At report creation, authenticated `STUDENT` / `FACULTY_STAFF` users may toggle **"Hide my name publicly & from Block Wardens (Post as Anonymous Campus Member)"**.
   - Public APIs, `/i/:issueId`, `status_history`, and `/triage` return `author_display: "Anonymous Campus Member"` and omit `user_id` completely (`NULL` projection in standard queries).
   - Backend stores an HMAC-SHA256 `reporter_hash` for rate limiting and duplicate observation enforcement (preventing the same student from artificially voting 10 times on their own issue), while separating reversible encrypted `user_id` into an isolated audit table accessible **only** upon logged dual-custody sign-off (`MODERATOR_ADMIN` + `Dean SW` representative) for severe abuse/harassment investigations `[Proposed: NITW]`.
3. **Bot & Flood Protection:** Retain Cloudflare Turnstile challenge tokens (already integrated in `nitw.map/backend` `[Observed: nitw.map]`) on unauthenticated reads/exports (if public) and report submissions.

### 3.3 Role-Based Access Control (RBAC) Matrix

| Capability / Action | `PUBLIC_GUEST` *(if enabled)* | `STUDENT` / `FACULTY_STAFF` | `RESOLVER` *(Scoped)* | `MODERATOR_ADMIN` |
|---|---|---|---|---|
| View Map, Issues, Zones, `/pulse`, `/directory` | Read-Only *(Policy Gate)* | Yes | Yes | Yes |
| Create New Issue & Upload Evidence | No | Yes | Yes | Yes |
| Post Issue Pseudonymously (`Anonymous Campus Member`) | No | Yes | Yes *(as citizen)* | Yes |
| `I saw it too` Upvote & Add Observation Photo | No | Yes *(1 vote/user/issue)* | Yes *(outside own assigned repair)* | Yes |
| Vote `Verify fix` or `Still broken / Reopen` | No | Yes *(1 vote/user/resolved issue)* | **No** *(Conflict of interest guard)* | Override audit only |
| Transition Status (`Acknowledge` / `In progress` / `Resolved`) | No | No | Yes *(Scoped Zone + Category)* | Yes *(Override)* |
| Link Official Estate / Hostel / CISC Ticket # | No | Yes *(if creator)* | Yes | Yes |
| Reassign Zone / Category | No | No | Request Reassign | Yes |
| Merge Duplicate Issues / Reject Spam (`Archived`) | No | Flag only | Flag only | Yes *(Mandatory reason)* |
| Manage Spatial Zones, `nitw.map` Sync & SLA Directory | No | No | No | Yes |
| Unmask Pseudonymous Reporter Audit Record | No | No | No | Dual-Custody Governance Only |

---

## 4. Spatial Integration Plan (Powered by `nitw.map`)

### 4.1 Verified `nitw.map` Repository Assets & Reusable Modules
Inspection of `sdc-nitw/nitw.map` confirms a lightweight, zero-build-step ES module architecture using **self-hosted MapLibre GL JS 6.7.0** `[Observed: nitw.map]`:

| `nitw.map` Asset / Module | Observed Format & Contents `[Observed: nitw.map]` | Integration Role in NITW Civic Platform `[Proposed: NITW]` |
|---|---|---|
| `data/raw/boarder.json` | GeoJSON Polygon (`way/469538078`, National Institute of Technology, Warangal) | Authoritative campus perimeter fence validation (`CAMPUS_BOUNDS = [[79.5263, 17.9780], [79.5376, 17.9888]]`). |
| `data/raw/buildings.json` | `162` building GeoJSON polygons (`19` dormitories, `26` university/lab blocks, `76` unnamed polygons) | Primary building footprint snap targets, 3D `fill-extrusion` heights (`building:levels`), and OSM `@id` anchors (`way/...`, `relation/...`). |
| `data/raw/roads.json` | `147` LineString road/footpath segments | Outdoor snap target for potholes, broken streetlights, waterlogging, and fallen trees; supplies A* routing graph edges. |
| `data/raw/amenities.json` | `13` point amenities (water tower, pump station, ATMs, parking, etc.) | Utility/amenity snap targets (`way/360991718` water tower, `way/360995823`/`way/759124047` pump/storage tank). |
| `data/raw/entrances.json` | `42` doorway/gate nodes (`gatesOf()`) | Snaps outdoor perimeter issues (`near entrance`) and serves as A* navigation endpoints for maintenance crews. |
| `data/curated/places.json`, `features.json`, `rooms.json`, `tags.json` | `12` popular places/aliases (e.g., `CRIF`), `26` curated spots (`IFC-A`, `Priyadarshini Mess`, `Food Street` vendors), `6` curated rooms (`A304`, `SDC Room 204`, `Exam Cell`), tag overrides | Powers instant search aliases (`NAB`, `ALC`, `1.8k`, `CRIF`), Food Street mess categorization, and floor/room metadata picker. |
| `data/raw/indoor.json`, `curated/paths.json`, `construction.json` | Currently empty (`0` features in `indoor.json`, empty arrays in `paths.json`/`construction.json`) | Civic platform feeds missing rooms/corridors back into `nitw.map/survey/` rather than forking spatial data. |
| `js/geo.js` | `contains()`, `metres()`, `centroid()`, `nearestOnSegment()`, `LEVEL_M = 3.2` | Reused directly (or ported identically) for point-in-polygon detection, `25m` distance calculation, and `3.2m`/floor 3D vertical pin offsets. |
| `js/graph.js`, `js/route.js`, `js/navigation.js` | Multi-modal A* router (`walk`/`cycle`/`drive`, `SPEED_MS`, `doorsAt()`) | Powers `Navigate to Issue` directly inside the campus app for Maintenance Staff & Verifiers. |
| `js/search.js`, `js/theme.js` | Fuzzy search index; dark/light `PALETTES` (`#5BC8FF` live accent) | Preserves consistent NITW visual identity and building/room lookup UX. |
| `tools/refresh.py`, `tools/validate.py`, `tools/package.py` | Overpass API OSM sync, topology checks (`STITCH_M = 12.0`), `dist/` + `SHA256SUMS` packaging | Automated upstream spatial ingestion pipeline. |

### 4.2 Campus Spatial Hierarchy (Replacing Bengaluru's Civic Tree)
Bengaluru's hierarchy (`City -> 5 Corporations -> 369 Wards -> H3 Res-12 Cell` `[Observed: ebits.in]`) is replaced by NIT Warangal's physical hierarchy grounded in `nitw.map`:

```text
NITW Campus (boarder.json: way/469538078)
 └── Zone / Sector (7 curated polygons in new zones.json)
      └── Spatial Asset (nitw.map buildings.json / roads.json / amenities.json via @id, e.g., relation/3169451)
           └── Vertical / Sub-Unit (Floor level via LEVEL_M=3.2 + Room/Corridor/Wing via rooms.json / indoor.json)
```

#### Proposed `zones.json` Sector Partition (`7` Zones)
Because `nitw.map` currently contains no Zone/Sector polygons `[Observed: nitw.map]`, Phase 1 introduces a single civic overlay file `zones.json` partitioning `boarder.json` cleanly into `7` operational jurisdictions aligned with Estate/Hostel administration:

| Zone Code | Zone Name | Key `nitw.map` Anchors Included `[Observed: nitw.map]` | Primary Maintenance Owners |
|---|---|---|---|
| `ACAD` | **Academic & Research Core** | `NAB` (`way/1556631444`), `ALC`, `Seminar Hall Complex`, `TLC`, `ECE`, `CSE`, `EEE`, `Civil`, `Mech`, `Metallurgy`, `Chemical`, `Education`, `Math`, `SoM`, `E&ICT`, `Computer Center`, `Workshop`, `CRIF`, Civil/Hydraulics/Survey/Env/Geotech Labs | Estate Office (Acad) + Dept HoDs + CISC |
| `CENT` | **Central Admin & Student Commons** | `Administrative Building`, `Central Library` (`relation/3546876`), `Auditorium`, `SAC`, `NITW Dispensary`, `Times Square`, `Food Street`, `IFC-A/B/C/D`, `SBI / Post Office`, `Visitor's Block` | Estate Office + Dispensary + SAC / Mess Office |
| `MHOST` | **Mega & High-Rise Hostels** | `Ramaapa (1.8k Ultra Mega Hostel)` (`relation/3169451`, 10 levels), `Mega Hostel` (`relation/5374013`, 8 levels), `DASA Block` (`relation/3546875`, 5 levels), `Hostel Office` | Mega/1.8k Hostel Wardens & Caretakers + Estate Elec/Water |
| `OHOSP` | **Old Hostel Blocks (1–14)** | `1st Block`–`14th Block` dormitories (`building=dormitory`), `6th Mess` / `Ganga's Mess` precinct | Block Wardens & Caretakers + Hostel Maintenance |
| `LHOST` | **Ladies & International Hostels** | `12th Block (Rajendra Prasad Residency)`, `13th Block (Priyadarshini Hall)`, `New Ladies Hostel`, unnamed ladies dormitory (`relation/5374014`), `Kalam International Hall` (`relation/5374132`), `Priyadarshini Mess` | Ladies Hostel Wardens / International Warden + Security |
| `SPRT` | **Sports, Stadium & Recreation** | `NITW Stadium`, `Jogging Path`, `Center for Sports Activities`, `Table Tennis`, `Lawn Tennis (x2)`, `Pickleball`, `Basketball (x2)`, Volleyball pitches, `NITW Fountain`, `Amphitheater`, `MME/DASA Lawns` | Physical Education Dept + Estate Grounds |
| `UTIL` | **Perimeter Roads, Gates & Quarters** | `Main Gate` (`node/4638382427`), `Faculty Gate` (`node/9034675875`), `Water Tower` (`way/360991718`), `Pump Station / 50k Tank` (`way/360995823`/`way/759124047`), `Director's Bungalow`, `Old Guest House`, `Parking`, internal roads (`147` segments) | Estate Water/Civil/Electrical + Campus Security |

### 4.3 Deterministic Location & Auto-Tagging Pipeline
Whenever a user drops a map pin `[lng, lat]`, acquires GPS, or scans a block QR code, the client (and server validation on POST) executes:
1. **Campus Perimeter Check:** Test `[lng, lat]` against `CAMPUS_BOUNDS` and `contains(boarder.polygon, pt)` using `nitw.map/js/geo.js`. If outside, block submission and show an `"Outside NIT Warangal Campus"` guidance sheet (adapted from `outside-gba-sheet` `[Observed: ebits.in]`).
2. **Zone Resolution:** Run `contains(zone.polygon, pt)` across `zones.json` to assign `zone_code` (e.g., `MHOST`). *(Fallback: `CAMP` if coordinate falls on a border sliver).*
3. **Entity Snapping Priority:**
   - **Priority 1 (Indoor/Footprint):** Check `contains(building.polygon, pt)` across `buildings.json`. Sets `osm_anchor` (e.g., `relation/3169451`) and `snap_type = 'INSIDE_BUILDING'`.
   - **Priority 2 (Entrance / Facade Proximity):** If not inside a polygon, measure distance via `nearestOnSegment()` to `entrances.json` and building perimeters. If `<= 25 m`, snap to nearest building with `snap_type = 'NEAR_BUILDING'`.
   - **Priority 3 (Amenity / Road):** Measure distance to `amenities.json` (`<= 15 m`) and `roads.json` segments (`<= 25 m`), assigning `snap_type = 'ROAD'` or `'AMENITY'` (e.g., `way/...` road name or streetlight pole proximity).
   - **Priority 4 (Open Ground):** Fall back to `'OPEN_ZONE'` within `zone_code`.
4. **Vertical / Indoor Enrichment:** Look up `building:levels` from the snapped `buildings.json` feature. If `levels > 1` (or user specifies indoor issue), display a **Floor Selector (`Ground / 0` to `Levels - 1`)** + **Room/Wing Picker** seeded from `curated/rooms.json` / `indoor.json` (plus free-text room input like `Wing B - 412`). In 3D map view, pin elevation renders at `floor * 3.2m` (`LEVEL_M = 3.2` `[Observed: nitw.map]`).

### 4.4 Spatial Data Quality Gaps & Zero-Duplication Sync Architecture
To avoid maintaining two diverging copies of campus geometry:
1. **Identified `nitw.map` Gaps Requiring Graceful Handling:**
   - `76` of `162` building polygons have `name = null` `[Observed: nitw.map]`: System MUST still display `"Unnamed Building (Zone: <ZONE>, Anchor: <way/id>)"` and invite reporters/moderators to suggest a building name.
   - `indoor.json` is empty (`0` features) and `curated/rooms.json` has `6` entries `[Observed: nitw.map]`: Room input must allow validated free-text + wing labels (e.g., `Room 304`, `Washroom East`), rather than hard-locking to `rooms.json`.
   - Known OSM tag inconsistencies observed in `nitw.map` (`way/360991769` `Department Of Education` carries OSM `department=biotechnology`; `way/759124045` `Metallurgy` carries `department=chemistry`; `5th/9th/10th/Old Guest House/6th Mess/Ganga's Mess` carry `abandoned`/`disused` tags) `[Observed: nitw.map]`: Civic platform applies a lightweight local `asset_display_overrides` JSON without overwriting upstream OSM keys.
2. **Zero-Duplication Sync Pattern:**
   - The Civic platform ingests `sdc-nitw/nitw.map`'s build output (`dist/` JSON files + `SHA256SUMS` `[Observed: nitw.map]`) via scheduled GitHub Webhook / CI sync into `spatial_assets` keyed by immutable OSM `@id` (`node|way|relation/<id>`).
   - When a student submits a valid building name correction or new room coordinate while filing an issue, a **"Suggest Map Update to nitw.map"** hook can emit a pre-formatted draft compatible with `nitw.map/survey/` (`backend/src/app/survey_review.py` `[Observed: nitw.map]`) so spatial improvements flow upstream automatically.

---

## 5. Functional Requirements

Requirements are numbered `FR-01` through `FR-28` across 10 functional modules.

### Module 1: Interactive Campus Map
- **`FR-01` Multi-Mode Campus Map Canvas** *(Adapted from `ebits.in` `/civic/map`; Powered by `nitw.map`)*
  - **Requirement:** The `/map` view shall render `nitw.map`'s MapLibre GL JS 6.7.0 canvas with switchable visual modes (`Markers`, `Heatmap`, `Zones`), `2D / 3D` extrusion toggle (`building:levels * 3.2m`), dark/light theme parity, and overlay toggles (`Active Issues`, `Recently Resolved`, `Good / Verified Infrastructure`, `Active Construction` from `nitw.map/js/construction.js`).
  - **Acceptance Criteria:**
    1. Map initializes centered on NITW `CAMPUS_BOUNDS` with `boarder.json` outline, `162` buildings, `147` roads, and `zones.json` sector boundaries.
    2. Toggling `3D` extrudes buildings proportionally and offsets floor-tagged issue pins vertically (`floor * 3.2m`).
    3. Clicking any zone polygon highlights its boundary and displays active open/SLA KPI summary.
  - **Edge Cases:** WebGL unsupported devices fall back gracefully to a filterable Zone & Building list view with static coordinate cards; offline devices render from cached Service Worker GeoJSON.

- **`FR-02` Spatial & Structural Pin Clustering** *(Adapted from `ebits.in`)*
  - **Requirement:** Dense markers shall cluster intelligently at low zoom levels and group by `osm_anchor` (building) at building zoom (`>= 17`) so multi-storey hostel faults never stack invisibly on a single pixel.
  - **Acceptance Criteria:**
    1. Tapping a building cluster with `N` open issues opens a grouped **Building Drawer** sorted by `Floor` (e.g., `Floor 8`, `Floor 4`, `Ground`) and `Priority/Observation Count`.
    2. Cluster badges display total active count and highest severity color ring.
  - **Edge Cases:** Outdoor road/zone pins without a building `osm_anchor` fall back to geographic H3 Res-12 / radius clustering.

- **`FR-03` Multi-Facet Map Filtering & Live Activity Stream** *(Adapted from `ebits.in`)*
  - **Requirement:** Users shall filter map markers and the desktop right-hand `Latest Activity` panel by Status (`Open`, `Acknowledged`, `Under review`, `In progress`, `Resolved`, `Reopened`), Category (`13` campus classes), Severity (`Low`, `Medium`, `High`), Zone (`7` sectors), and Search query (Issue ID, building name/alias from `places.json`, room, or keyword).
  - **Acceptance Criteria:**
    1. Applying filters updates marker layers, cluster counts, and activity feed within `<= 200 ms` client-side (for cached active dataset) or `<= 600 ms` via API.
    2. Desktop renders the 3-column layout (`Filter & Zones | Map | Latest Activity`); mobile renders map full-bleed with collapsible bottom drawers matching `nitw.map` dock behavior.
  - **Edge Cases:** Zero-match filters display an actionable `"No matching issues — Reset filters"` chip rather than an empty map without feedback.

- **`FR-04` Built-In Pedestrian & Cycle Navigation to Issue** *(New for NITW via `nitw.map`)*
  - **Requirement:** Clicking `Navigate` on any issue detail or triage card shall compute and display a campus turn-by-turn walk/cycle route from the user's current campus location (or Main Gate/Hostel) directly to the issue's snapped entrance (`gatesOf()`) using `nitw.map`'s `js/graph.js` and `js/route.js`.
  - **Acceptance Criteria:**
    1. Computes walk/cycle ETA using `nitw.map` graph speeds and highlights path in `#5BC8FF` on the map.
    2. Offers fallback `"Open in Google Maps"` link only if the user is outside `CAMPUS_BOUNDS`.
  - **Edge Cases:** Disconnected building or indoor room destination routes cleanly to the nearest mapped entrance node (`entrances.json`) and displays text guidance (e.g., `"Proceed to Floor 3, Room A304"`).

### Module 2: Issue Reporting & Media Evidence
- **`FR-05` Photo/Video-First 2-Step Reporting Flow & Offline Queue** *(Adapted from `ebits.in` `/civic/report`)*
  - **Requirement:** Authenticated users shall create an issue in 2 steps after media capture: (0) `Quick Camera` (tap photo / hold up to `30s` video, or gallery upload if allowed by category, or `Without Photo` for network/outage issues), (1) Confirm Location (`Map Pin + Zone + Building + Floor/Room`), and (2) Confirm Category, Title (`max 120 chars`), Details (`max 2000 chars`), Severity, and Pseudonymous display toggle.
  - **Acceptance Criteria:**
    1. Photos are resized client-side (`maxDimension: 1600`, WebP/JPEG @ `0.82`), stripped of raw EXIF GPS/device tags after coordinate extraction, and capped at `1`–`3` photos or `1` video (`<= 15 MB`).
    2. If network is offline (`navigator.onLine === false` or API timeout inside dead Wi-Fi blocks), draft payload + compressed media blob persist in IndexedDB (`nitw-civic-outbox`) and auto-sync when connectivity returns.
  - **Edge Cases:** Reporter denies browser GPS permission → prompts manual map tap or building search (`places.json`/`buildings.json`) without blocking submission. Attempting to report outside `boarder.json` prevents step transition with clear campus-boundary message.

- **`FR-06` Campus Issue Taxonomy & Urgency Scoring** *(Adapted from `ebits.in`)*
  - **Requirement:** Every issue shall map to one of `13` canonical campus categories (`WATER_SUPPLY`, `WASHROOM_SANITATION`, `ELECTRICAL_LIGHTING`, `WIFI_NETWORK`, `HOSTEL_MAINTENANCE`, `MESS_HYGIENE`, `ROAD_PATHWAY`, `DRAINAGE_WATERLOGGING`, `GARBAGE_WASTE`, `CLASSROOM_LAB_AV`, `SAFETY_HAZARD`, `TREE_GROUNDS`, `OTHER`) and a reporter-selected severity (`low`, `medium`, `high`).
  - **Acceptance Criteria:**
    1. Selecting `SAFETY_HAZARD` (e.g., exposed live wire, broken glass staircase, snake/animal hazard, broken hostel lock) surfaces emergency NITW Security / Dispensary quick-dial banners immediately on screen before form completion.
    2. Selecting `WIFI_NETWORK` or `CLASSROOM_LAB_AV` allows `"Continue without a photo"` cleanly without friction (optionally supporting screenshot upload of speedtest/error).
  - **Edge Cases:** Unclassified faults select `OTHER` with mandatory non-empty `Details` (`>= 15 chars`).

- **`FR-07` Automated Zone, Building & Floor/Room Resolution** *(Adapted from `ebits.in`; Powered by `nitw.map`)*
  - **Requirement:** Step 1 shall run Section 4.3's spatial pipeline on `[lng, lat]` to populate `zone_code`, `osm_anchor`, `location_label`, and dynamic `Floor` + `Room` inputs whenever snapped to a mapped building.
  - **Acceptance Criteria:**
    1. Pinning inside `Ramaapa Hostel` (`relation/3169451`, `levels=10`) auto-populates `Zone: MHOST`, `Building: Ramaapa Hostel (1.8k)`, and unlocks `Floor: Ground .. 9` selector.
    2. Changing map pin manually updates Zone/Building/Floor options cleanly in real time.
  - **Edge Cases:** Unnamed polygon (`name=null`, observed on `76/162` buildings) displays `Unnamed Structure (<ZONE> · <osm_anchor>)` and requires a brief landmark note (max `120 chars`).

- **`FR-08` Audit Watermark & On-Device Privacy Redaction** *(Upgraded from `ebits.in`)*
  - **Requirement:** Captured evidence photos shall pass through client-side redaction & watermarking prior to upload: auto-detecting and blurring human faces, vehicle license plates, and visible NITW ID cards (with manual brush redaction fallback), then burning a compact bottom audit strip (`IST Timestamp · Zone · Building/Room · Issue ID`).
  - **Acceptance Criteria:**
    1. Reporter previews blurred image before clicking `Submit`.
    2. Original unblurred photo is discarded from browser memory upon submission; only sanitized WebP bytes leave the device.
  - **Edge Cases:** On low-end mobile devices where client WASM/WebGPU face detection exceeds `2.5s`, fall back smoothly to an instant manual **"Tap/Swipe to Blur Sensitive Areas"** canvas tool + privacy confirmation checkbox (`NFR-03`).

### Module 3: Permanent Campus Issue ID Scheme
- **`FR-09` Permanent ID Generation & Format (`NITW-INFRA-<ZONE>-<CODE>`)** *(Adapted from `ebits.in`)*
  - **Requirement:** Upon valid submission, the server shall assign an immutable permanent identifier formatted as **`NITW-INFRA-<ZONE>-<CODE>`**, where `<ZONE>` is the `2`–`5` char sector code (`ACAD`, `CENT`, `MHOST`, `OHOSP`, `LHOST`, `SPRT`, `UTIL`, `CAMP`) and `<CODE>` is a `6`-character unambiguous Crockford Base32 string (`0-9A-HJKMNP-TV-Z`), stored alongside an internal UUID/ULID primary key.
  - **Acceptance Criteria:**
    1. Canonical permalink `https://<domain>/i/NITW-INFRA-MHOST-7K4Q9M` remains valid permanently across academic years and status changes.
    2. Confirmation screen displays the ID, a 1-click copy button, Share to Hostel/Peer group message, and `View Issue` CTA.
  - **Edge Cases:** Random code collision triggers automatic retry (`<= 5` attempts) inside DB transaction. Reassigning an issue's zone in triage preserves the original minted `public_id` (and updates `current_zone_code`) so shared links and printed QR tags never break.

- **`FR-10` QR Code Tags & `/scan` Instant Lookup** *(Adapted from `ebits.in` `/scan`)*
  - **Requirement:** Every issue detail view shall generate a downloadable/printable QR code encoding `/i/<public_id>`. Additionally, Admins can generate **Fixed Location QR Stickers** for Hostel Corridors, Messes, and Lecture Halls encoding `/report?anchor=<osm_anchor>&floor=<n>&room=<id>`. The `/scan` route shall support live camera QR scanning, QR-from-gallery upload, and manual ID lookup.
  - **Acceptance Criteria:**
    1. Scanning a location QR opens Step 2 of `/report` directly with GPS/pin, Zone, Building, Floor, and Room pre-filled and locked to verified coordinates.
    2. Entering a non-existent ID displays a helpful `"Issue not found"` card matching `ebits.in`'s clean placeholder UX.
  - **Edge Cases:** Camera permission denied on `/scan` still allows gallery image decode (`BarcodeDetector` / JS QR fallback) and manual text search.

### Module 4: Duplicate Detection & Evidence Aggregation
- **`FR-11` Spatial & Floor-Aware Duplicate Detection** *(Adapted from `ebits.in`)*
  - **Requirement:** Before creating a new issue in Step 2, the client/API shall query existing issues sharing the same `category` (or linked group, e.g., `WATER_SUPPLY` + `DRAINAGE_WATERLOGGING`) that are active OR closed within the past `30` days and match:
    - **Outdoor (`ROAD`/`OPEN_ZONE`):** distance `<= 25 m` (`metres()` from `nitw.map/js/geo.js`), OR
    - **Indoor/Building (`INSIDE_BUILDING`/`NEAR_BUILDING`):** same `osm_anchor` AND (`floor === target_floor` OR either lacks floor metadata).
  - **Acceptance Criteria:**
    1. Top `3` matches appear in an alert banner showing thumbnail, title, distance/floor match, age, and `observation_count`.
    2. User can select `View Existing Issue`, `Add My Observation` (shortcut merging photo/note), or explicitly click `This is a separate issue` to override.
  - **Edge Cases:** Two distinct washrooms on Floor 4 East vs Floor 4 West of 1.8k Mega Hostel can still be reported separately via the explicit `Create separate issue` override.

- **`FR-12` Peer Corroboration (`I saw it too` & Append Observation)** *(Keep As-Is from `ebits.in`)*
  - **Requirement:** Signed-in users other than the active assignee may tap `I saw it too` (rate-limited to `1` corroboration per `user_id` per issue, optionally attaching an observation photo + comment + severity vote).
  - **Acceptance Criteria:**
    1. Increments `observation_count` atomically and appends an `observation` entry to `issue_reports` and `status_history`.
    2. Priority score in resolver queues recalculates automatically (`base_severity + log2(observation_count) + SLA_breach_weight`).
  - **Edge Cases:** Creator cannot double-upvote their own newly created issue (`observation_count` initializes at `1`).

- **`FR-13` Canonical Issue Merge** *(New / Adapted for NITW)*
  - **Requirement:** Moderators (`MODERATOR_ADMIN`) or scoped Resolvers (subject to review) may merge a duplicate issue `B` into canonical issue `A`.
  - **Acceptance Criteria:**
    1. All `issue_reports`, `evidence_media`, and unique `observation` votes from `B` transfer/link cleanly to `A`.
    2. `B` transitions to `Archived` (`merge_target_id = A.id`); visiting `/i/<B.public_id>` displays a canonical redirect banner `"Merged into <A.public_id>"` and auto-links to `A`.
  - **Edge Cases:** Circular merge (`A -> B -> A`) and merging across incompatible zones without override are rejected server-side.

### Module 5: Immutable Status Lifecycle & Student Verification
- **`FR-14` 7-State Lifecycle & Append-Only Audit Trail** *(Keep As-Is from `ebits.in`)*
  - **Requirement:** Issues follow the state machine: `Open`, `Acknowledged`, `Under review`, `In progress`, `Resolved`, `Reopened`, `Archived`. Every transition writes an immutable record to `status_history` (`actor_role`, `actor_display`, `from_status`, `to_status`, `note`, `created_at`).
  - **Acceptance Criteria:**
    1. Allowed transitions are enforced strictly on backend (e.g., `Open -> Resolved` is forbidden without intermediate `Acknowledged`/`In progress` or explicit instant-fix note by authorized Resolver).
    2. `/i/:issueId` `History` tab renders the full chronological timeline without delete/edit controls.
  - **Edge Cases:** Transitioning directly to `Archived` requires a standardized reason code (`DUPLICATE`, `SPAM`, `INVALID_LOCATION`, `OBSOLETE`).

- **`FR-15` Mandatory Resolution Proof (`AFTER` Photo Gate)** *(Adapted from `ebits.in`)*
  - **Requirement:** Moving any visual/physical issue into `Resolved` requires uploading at least `1` timestamped `AFTER` evidence photo (displayed side-by-side against the original `BEFORE` photo on `/i/:issueId`). Non-visual categories (`WIFI_NETWORK`, intermittent `WATER_SUPPLY` pressure, `MESS_HYGIENE` warning) allow a structured resolution note + diagnostic reference instead of a physical photo.
  - **Acceptance Criteria:**
    1. Resolver UI blocks `Mark Resolved` on physical categories until an `AFTER` image uploads successfully.
    2. `/i/:issueId` automatically mounts the `BEFORE / AFTER` side-by-side comparison component once `AFTER` evidence exists.
  - **Edge Cases:** Dual-moderator emergency override permitted if repair occurred after dark and camera proof is temporarily blocked, flagging the issue `"Pending photo proof"`.

- **`FR-16` Community Fix Verification & Automated Reopen** *(Adapted from `ebits.in`)*
  - **Requirement:** Once an issue is `Resolved`, verified NITW community members (`STUDENT`/`FACULTY_STAFF`) see `✓ Verify fix` and `✕ Still broken` actions (`1` vote per user per resolution cycle).
  - **Acceptance Criteria:**
    1. **`Verified` Milestone:** When `verified_count >= 2` (or `>= 1` from the original reporter after `48h` with zero disputes), the badge updates to `Verified Resolved`.
    2. **Auto-Reopen:** If `disputed_count >= 2` within `7` days of resolution (requiring a brief note and strongly encouraging an updated photo), status automatically transitions `Resolved -> Reopened`, resets `SLA` clock to urgent `24h` turnaround, and alerts the Tier-2 escalation owner (Warden / Assistant Engineer).
    3. Original resolver cannot vote on their own fix.
  - **Edge Cases:** Flip-flopping prevention: a single issue reopened `>= 3` times automatically flags `CHRONIC_REOPEN` and escalates directly to Tier 3 (Chief Warden / Executive Engineer / Dean PD).

### Module 6: AI Features *(Phase 3 Roadmap Targets)*
- **`FR-17` AI Vision Photo Assist & Severity Suggestion (`/report` Assist / `/ai-scan`)** *(Adapted from `ebits.in`; Phase 3)*
  - **Requirement:** After client-side face/ID-card redaction (`FR-08`), users may opt into AI analysis on an uploaded photo or short `<= 15s` clip (sampled at `<= 1.5 fps`, max `6` frames @ `720px` mirroring `ebits.in` `ai-scan` bounds `[Observed: ebits.in]`) to pre-fill Category, Title, Severity, and `box_2d` highlight coordinates.
  - **Acceptance Criteria:**
    1. AI output populates editable draft fields with confidence score (`high >= 0.75`, `review >= 0.50`) — **never auto-publishing without explicit user review**.
    2. Inference failures or timeouts (`> 6s`) silently degrade to standard manual Step 2 selection.
  - **Edge Cases:** Low-light hostel corridor photos below brightness/contrast thresholds warn reporter `"Image too dark for AI assist — please select category manually"`.

- **`FR-18` "Ask Campus AI" Natural-Language Analytics (`/explore`)** *(Adapted from `ebits.in`; Phase 3)*
  - **Requirement:** Natural-language query interface allowing students and admins to ask campus maintenance questions (e.g., *"Which hostel had the slowest water cooler repairs this month?"*, *"Show open lighting issues near Girls Hostel"*).
  - **Acceptance Criteria:**
    1. LLM translates NL question into **parameterized, read-only SQL/view queries** strictly bounded to anonymized NITW issue/zone aggregates (zero raw SQL from user prompts; zero access to reporter identity tables).
    2. Response renders verifiable summary text, clickable Issue IDs, Recharts bar/trend chart, and a prominent disclaimer (`"AI summary generated from verified NITW issue records — verify details on linked zones."`).
  - **Edge Cases:** Ambiguous or off-topic prompts return curated example campus prompts instead of fabricated statistics.

- **`FR-19` Campus Walk / Cycle Patrol Mode (`/patrol`)** *(Adapted from `ebits.in`; Phase 3)*
  - **Requirement:** Authorized Campus Maintenance Representatives, Estate Scouts, and Security Patrols may activate hands-free/walk-along capture along `roads.json` segments using `60s` local IndexedDB ring-buffer recording (`nitw-patrol-buffer`), clarity/brightness gating, and cadence-tuned GPS sampling (`>= 1.5 km/h` walk/cycle speed, `15m` spatial spacing, `20m` dedupe).
  - **Acceptance Criteria:**
    1. Raw video never uploads automatically; candidate problem frames (`sharpness >= 90`, `brightness 35–230`) enter a **Post-Walk Draft Review Queue** where the patroller approves/edits before publishing `<= 30` issues per patrol.
    2. Strictly disabled inside residential hostel interiors (`MHOST`, `OHOSP`, `LHOST` building polygons) to protect student privacy; outdoor campus roads and external grounds only.
  - **Edge Cases:** Moving indoors triggers automatic geo-fenced camera pause (`"Patrol paused inside residential/academic buildings"`).

### Module 7: Pulse & Analytics Dashboard
- **`FR-20` Campus Pulse SLA & Performance Dashboard (`/pulse`)** *(Adapted from `ebits.in` `/civic/dashboard`; Phase 2)*
  - **Requirement:** Display live and historical performance metrics campus-wide and filtered by Zone / Category: Total Issues, Active Open, Overdue SLA %, Median Time-to-Acknowledge, Median Time-to-Resolve, Community Fix Verification %, and Reopen Rate.
  - **Acceptance Criteria:**
    1. Interactive Recharts visualizations show `Issues Opened vs Resolved (Weekly)` and `Zone Leaderboard (Best SLA vs Highest Backlog)`.
    2. Clicking any bar drills down directly to the filtered `/map` or `/zones/:zoneId` view.
  - **Edge Cases:** Zones with `< 5` closed issues display `"Insufficient sample"` for median SLA rather than misleading 100%/0% spikes.

- **`FR-21` Thematic Infrastructure Reports & Open CSV Export (`/reports/:topic`)** *(Adapted from `ebits.in` `/civic/reports`; Phase 2)*
  - **Requirement:** Provide pre-built thematic dashboards for chronic campus challenges: `/reports/monsoon-drains`, `/reports/drinking-water`, `/reports/wifi-dead-zones`, `/reports/dark-spots`, and `/reports/hostel-sanitation`, each displaying issue distribution by Zone/Block and sanitized `Export CSV`.
  - **Acceptance Criteria:**
    1. Exported CSV includes `public_id, category, zone_code, building_name, floor, status, severity, observation_count, verified_count, disputed_count, created_at, acknowledged_at, resolved_at, sla_hours_elapsed` — strictly omitting all user IDs, emails, and reporter names.
  - **Edge Cases:** Large exports (`> 5,000` rows) stream asynchronously or paginate safely without timing out Worker execution.

### Module 8: Directory by Zone / Hostel / Block
- **`FR-22` Zone & Building Accountability Profiles (`/zones/:zoneId`, `/blocks/:anchorId`)** *(Adapted from `ebits.in` `/civic/ward/$id`)*
  - **Requirement:** Every Zone (`7` sectors) and named Building/Hostel (`osm_anchor`) shall have a dedicated status page displaying active issues, solved history, `Know Your Zone / Block` owner org tree (starting resolver -> Warden/AE -> Chief Warden/Dean), and SLA scorecard.
  - **Acceptance Criteria:**
    1. Clicking `Mega Hostel` shows open issues grouped by category & floor, current resolution rate, and assigned Caretaker / Faculty Warden contacts.
  - **Edge Cases:** Abandoned or closed OSM polygons tagged `abandoned=yes` / `disused=yes` in `nitw.map` (`5th Block`, `9th Block`, `10th Block`, `Old Guest House`, `Ganga's Mess`, `6th Mess`) display an informational `"Historical / Decommissioned Building"` notice and route safety hazards to Estate Office (`UTIL` fallback).

- **`FR-23` Campus Service & Escalation Directory (`/directory`)** *(Adapted from `ebits.in` `/directory`; Phase 2)*
  - **Requirement:** Searchable directory of campus maintenance offices, hostel caretakers/wardens, CISC IT helpdesk, NITW Dispensary, Campus Security, and emergency helplines, replacing municipal/political contacts.
  - **Acceptance Criteria:**
    1. Supports instant search, zone/department filter chips, and one-tap `Call`, `Email`, or `Copy Reference` actions.
    2. Escalation actions triggered from an issue detail page log timestamp, contact role, and channel (`record_escalation` audit event) while showing any official external helpdesk status.
  - **Edge Cases:** Outdated officer contacts show `verified_at` timestamp and a `"Report wrong contact info"` flag for `MODERATOR_ADMIN`.

### Module 9: Notifications & SLA Escalations
- **`FR-24` Priority-Weighted SLA Clock & Automated Escalation Engine** *(Adapted from `ebits.in` Fix Deadline)*
  - **Requirement:** Every issue starts a visible SLA countdown (`Day X of Y` or `Hour X of Y`) calibrated by `(category, severity)`. Scheduled cron checks escalate overdue tickets automatically across 4 campus tiers.
  - **Proposed Default SLA Schedule (Subject to Section 9.3 Admin Sign-Off):**
    - `High / SAFETY_HAZARD / Major WATER_SUPPLY or ELECTRICAL outage`: Ack `<= 2h`, Resolve `<= 12–24h`.
    - `Medium (Hostel plumbing, Mess, Washrooms, Wi-Fi block outage)`: Ack `<= 6h`, Resolve `<= 48h`.
    - `Low (Minor civil wear, road patch, pathway cleanup)`: Ack `<= 24h`, Resolve `<= 7–14 days`.
  - **Acceptance Criteria:**
    1. Issue detail displays clear progress (`On Track`, `Due Soon`, or `43h Overdue`) and current Escalation Tier (`Tier 1..4`).
    2. Crossing `100%` SLA sends automated escalation digest to Tier 2 (Warden / AE); crossing `150%` escalates to Tier 3 (Chief Warden / Dean PD / Dean SW).
  - **Edge Cases:** `Under review` with documented external procurement dependency (`WAITING_PARTS` sub-note + target ETA date uploaded by Engineer) pauses overdue escalation warnings up to a capped extension (`max 14 days`) visible publicly on the timeline.

- **`FR-25` Reporter, Watcher & Resolver Notifications** *(New / Adapted for NITW)*
  - **Requirement:** Deliver in-app inbox notifications (and opt-in `@nitw.ac.in` / `@student.nitw.ac.in` email alerts or Web Push notifications) upon: new issue assigned to resolver's zone/category, status transition, new `AFTER` proof requesting community verification, or `Reopened` alert.
  - **Acceptance Criteria:**
    1. Reporter and `I saw it too` watchers receive a notification within `<= 2 minutes` of `Resolved` transition inviting them to `Verify fix`.
    2. Users can configure notification frequency (`Instant`, `Daily Digest`, `In-App Only`).
  - **Edge Cases:** Mass outages (`observation_count > 50`) batch notification broadcasts cleanly to prevent SMTP/Push rate exhaustion.

### Module 10: Admin & Maintenance Triage Portal
- **`FR-26` Scoped Resolver Triage Inbox (`/triage`)** *(Adapted from `ebits.in` unseen `/dashboard` role workflows; Phase 2)*
  - **Requirement:** Authenticated `RESOLVER` users access a streamlined queue pre-filtered to their jurisdiction (`zone_id` + `category`), sorted by a deterministic **Priority Score** (`severity_weight + observation_count + sla_overdue_hours`), with fast actions to `Acknowledge`, mark `In progress`, link external `Estate/CISC Ticket #`, request reassignment, or upload `AFTER` photo + `Mark Resolved`.
  - **Acceptance Criteria:**
    1. Bulk `Acknowledge` supported for batch intake after weekend/monsoon spikes.
    2. Mobile-first UI designed for Hostel Caretakers and Field Engineers snapping `AFTER` photos directly on-site.
  - **Edge Cases:** Resolver marks issue `Wrong Department / Wrong Zone` → selects target category/zone, logs transfer in `status_history`, and moves item immediately to the new owner's inbox without losing SLA history.

- **`FR-27` Moderation Queue & Abuse Prevention (`/admin`)** *(Adapted from `ebits.in` `user_roles`; Phase 2)*
  - **Requirement:** `MODERATOR_ADMIN` users manage flagged issues/photos, execute canonical merges (`FR-13`), reject spam/off-campus/abusive uploads (`Archived`), and manage temporary user cooldowns.
  - **Acceptance Criteria:**
    1. Any report flagged by `>= 3` distinct NITW users as `Spam / Inappropriate / Private Space` enters `/admin` priority moderation and hides offending media behind a click-to-reveal warning until reviewed.
    2. Rejecting an issue logs reason code cleanly without hard-deleting history.
  - **Edge Cases:** Moderator attempts to suppress valid critical complaints without valid `Archived` reason code are auditable in weekly SDC/Dean SW governance logs.

- **`FR-28` Spatial Catalog & Escalation Matrix Console (`/admin/spatial`)** *(New for NITW via `nitw.map`; Phase 2)*
  - **Requirement:** Admins inspect `nitw.map` upstream sync diffs, review newly reported building-name/room suggestions, adjust `zones.json` sector boundaries, and update `escalation_contacts` schedules.
  - **Acceptance Criteria:**
    1. Displays exact upstream `nitw.map` commit SHA, building count (`162`), unnamed count (`76`), and any retired `@id` warnings before applying sync.
  - **Edge Cases:** If `nitw.map` splits or retires an OSM `@id`, existing issues retain historical geometry and enter a `"Re-anchor OSM ID"` queue rather than losing zone links.

---

## 6. Non-Functional Requirements

- **`NFR-01` Performance & Low-Bandwidth Resilience:**
  - Initial application shell + core MapLibre GL JS 6.7.0 bundle + compressed campus GeoJSON (`buildings`, `roads`, `zones`) shall stay `<= 1.5 MB` gzipped and render interactive campus map within `<= 2.0s` on 4G mobile (`campus Wi-Fi` or cellular indoor edge).
  - Read APIs (`GET /issues/active`, `/pulse`) shall respond at `p95 <= 350 ms`.
  - Mirror `nitw.map/sw.js` `4000ms` network-with-cache fallback for static map tiles, fonts, and GeoJSON layers.
- **`NFR-02` Mobile-First PWA & Offline Draft Sync:**
  - Full WCAG-compliant mobile bottom bar (`Map`, `Pulse`, `Report`, `Directory`, `My Reports`), `>= 44×44 px` touch targets, and `manifest.webmanifest` installability.
  - IndexedDB outbox safely retains up to `20` queued draft reports + compressed photos across app restarts until connectivity restores.
- **`NFR-03` Privacy, Media Sanitization & Anti-Doxxing:**
  - **Zero raw EXIF telemetry stored:** Canvas re-encoding strips camera serials, raw timestamps, and unredacted metadata on-device prior to upload (`<= 1600px`, WebP @ `0.82`).
  - **Mandatory Face & Student ID Blurring:** Human faces, license plates, and visible ID cards must be blurred client-side before upload AND before any Phase 3 Vision AI processing.
  - **Zero Third-Party Ad Trackers:** Follow `nitw.map`'s zero-ad-cookie, zero-third-party-analytics policy (`README.md` `[Observed: nitw.map]`); store only minimal session cookie/token + `theme` preference.
  - **Hostel Interior Guardrail:** Explicit UI warning + moderation policy banning photographs of private sleeping rooms or individuals; indoor reports encourage close-ups of fixtures (tap, switchboard, fan, router, leak) only.
- **`NFR-04` Security, Rate Limiting & Data Integrity:**
  - Strict domain-verified Google OAuth (`student.nitw.ac.in`, `nitw.ac.in`) + server-enforced RBAC on every mutation endpoint (never rely solely on client UI hiding).
  - Rate limits: max `10` new issues/user/24h, `30` observations/user/1h, `10` AI scans/user/24h; Turnstile verification on critical mutations.
  - Server-side magic-byte MIME validation (`image/webp`, `image/jpeg`, `image/png`, `video/mp4`, `video/webm`) and signed pre-authorized R2/Storage uploads; reject executables/SVG XSS payloads.
- **`NFR-05` Accessibility & Visual Ergonomics:**
  - Conform to **WCAG 2.1 Level AA** color contrast across both Light and Dark themes (`nitw.map/js/theme.js`).
  - Reserve `#5BC8FF` exclusively for live routing paths and active selection accents consistent with `nitw.map` design rules `[Observed: nitw.map]`.
  - Ensure severity/status states never rely solely on color (pair with Lucide iconography + uppercase pill text).
- **`NFR-06` Campus Peak Scalability:**
  - Handle baseline campus user base (`~6,000` students + faculty/staff) and burst scenarios (`500+ req/min` during sudden hostel water/power outage, monsoon waterlogging, or *Technozion* / *SpringSpree* events) cleanly via edge caching (`KV`/`CDN`) on `GET` map feeds and indexed spatial/status DB queries.
- **`NFR-07` Auditability & Durability:**
  - `status_history` and `escalation_logs` are append-only (`INSERT` only; database privileges forbid `UPDATE`/`DELETE` from application roles).
  - Daily automated DB backups (`30`-day rolling snapshots) and durable object storage for `BEFORE`/`AFTER` evidence (`>= 3` academic years retention).

---

## 7. Data Model & System Architecture

### 7.1 Core Entities & Relationships

```mermaid
erDiagram
    USERS ||--o{ ISSUES : reports
    USERS ||--o{ ISSUE_REPORTS : corroborates
    USERS ||--o{ VERIFICATIONS : votes
    ZONES ||--o{ SPATIAL_ASSETS : contains
    ZONES ||--o{ ISSUES : scopes
    SPATIAL_ASSETS ||--o{ ISSUES : anchors
    ISSUES ||--o{ ISSUE_REPORTS : aggregates
    ISSUES ||--o{ EVIDENCE_MEDIA : attaches
    ISSUES ||--o{ STATUS_HISTORY : logs
    ISSUES ||--o{ VERIFICATIONS : collects
    ISSUES ||--o{ AI_ANALYSES : evaluates
    ISSUES ||--o{ ESCALATION_LOGS : triggers
    ESCALATION_CONTACTS ||--o{ ESCALATION_LOGS : receives
    ZONES ||--o{ ESCALATION_CONTACTS : owns
    USERS ||--o{ NOTIFICATIONS : receives
    ISSUES ||--o{ NOTIFICATIONS : references
```

### 7.2 Schema Specification (`[Proposed: NITW]`)

1. **`users`**:
   `id (UUID/ULID PK)`, `email_domain ('student.nitw.ac.in'|'nitw.ac.in')`, `email_hash (unique)`, `display_name`, `role ('STUDENT'|'FACULTY_STAFF'|'RESOLVER'|'MODERATOR_ADMIN')`, `assigned_zone_ids (JSON/Array)`, `assigned_categories (JSON/Array)`, `default_anonymous (bool)`, `reputation_score (int)`, `is_suspended_until (timestamp)`, `created_at`.
   *(Note: Separate encrypted `reporter_identity_escrow` table stores dual-custody mapping only for pseudonymous abuse investigations.)*
2. **`zones`** *(Synced from curated `zones.json`)*:
   `zone_code (PK, e.g. 'MHOST')`, `name`, `short_label`, `geojson_polygon`, `centroid_lat`, `centroid_lng`, `bbox`, `display_order`, `updated_at`.
3. **`spatial_assets`** *(Synced from `nitw.map` `buildings.json`, `roads.json`, `amenities.json`)*:
   `osm_anchor (PK, e.g. 'relation/3169451')`, `asset_type ('BUILDING'|'ROAD'|'AMENITY')`, `zone_code (FK)`, `osm_name`, `override_name`, `aliases (JSON)`, `building_category ('dormitory'|'university'|...)`, `levels (int)`, `is_abandoned (bool)`, `centroid_lat`, `centroid_lng`, `last_synced_sha`.
4. **`issues`** *(Adapts `ebits.in` `civic_ebits`)*:
   `id (UUID/ULID PK)`, `public_id (unique, 'NITW-INFRA-MHOST-7K4Q9M')`, `category`, `title (120)`, `description (2000)`, `severity ('low'|'medium'|'high')`, `status ('Open'|'Acknowledged'|'Under review'|'In progress'|'Resolved'|'Reopened'|'Archived')`, `moderation_state ('published'|'flagged'|'rejected')`, `zone_code (FK)`, `osm_anchor (FK nullable)`, `snap_type ('INSIDE_BUILDING'|'NEAR_BUILDING'|'ROAD'|'AMENITY'|'OPEN_ZONE')`, `floor_level (int nullable)`, `room_label (text nullable)`, `latitude`, `longitude`, `h3_res12`, `creator_user_id (FK nullable when projected)`, `is_pseudonymous (bool)`, `reporter_hmac`, `primary_image_key`, `observation_count (default 1)`, `verified_count (default 0)`, `disputed_count (default 0)`, `reopen_count (default 0)`, `sla_due_at`, `escalation_tier (1..4)`, `external_ticket_ref`, `merged_into_issue_id (FK nullable)`, `created_at`, `updated_at`, `acknowledged_at`, `resolved_at`, `last_observed_at`.
5. **`issue_reports`** *(Adapts `civic_reports`)*:
   `id`, `issue_id (FK)`, `author_user_id (FK)`, `is_pseudonymous (bool)`, `author_label`, `kind ('initial_report'|'observation'|'resolution_note'|'dispute_note')`, `body`, `severity_vote`, `created_at`.
6. **`evidence_media`** *(Adapts `civic_evidence`)*:
   `id`, `issue_id (FK)`, `report_id (FK nullable)`, `storage_key`, `public_url`, `media_type ('image/webp'|'video/mp4')`, `phase ('BEFORE'|'OBSERVATION'|'AFTER')`, `bytes`, `width`, `height`, `redacted_client_side (bool)`, `lat`, `lng`, `accuracy_m`, `created_at`.
7. **`status_history`** *(Append-only; adapts `civic_history`)*:
   `id`, `issue_id (FK)`, `event_type ('CREATED'|'STATUS_CHANGE'|'MERGED'|'ESCALATED'|'TICKET_LINKED'|'REOPENED'|'VERIFIED')`, `from_status`, `to_status`, `note`, `actor_role`, `actor_label`, `created_at`.
8. **`verifications`**:
   `id`, `issue_id (FK)`, `resolution_cycle (int)`, `user_id (FK)`, `verdict ('VERIFIED'|'STILL_BROKEN')`, `comment`, `evidence_media_id (FK nullable)`, `created_at` — **Unique Index:** `(issue_id, resolution_cycle, user_id)`.
9. **`ai_analyses`** *(Phase 3)*:
   `id`, `issue_id (FK nullable)`, `evidence_media_id (FK)`, `model_name`, `suggested_category`, `suggested_severity`, `confidence (float)`, `bboxes_json (box_2d[])`, `user_accepted (bool)`, `created_at`.
10. **`escalation_contacts`** *(Adapts `government_contacts`)*:
    `id`, `zone_code (FK nullable)`, `category (nullable)`, `tier (1..4)`, `role_title`, `office_name`, `officer_name`, `email`, `phone`, `whatsapp_enabled (bool)`, `sla_ack_hours`, `sla_resolve_hours`, `verified_at`, `active (bool)`.
11. **`escalation_logs`** & **`notifications`**:
    `escalation_logs(id, issue_id, contact_id, tier, channel, triggered_by ('AUTO_SLA'|'USER_TAP'), created_at)`;  
    `notifications(id, user_id, issue_id, type, title, body, read_at, created_at)`.

### 7.3 Recommended System Architecture & Tech Stack

**Architectural Evaluation:**
- **`ebits.in` Stack** uses TanStack Start/Router + Supabase (Postgres/PostGIS + Storage + RPCs), which provides rich spatial SQL, Row-Level Security, and relational integrity out of the box `[Observed: ebits.in]`.
- **`nitw.map` Stack** runs zero-cost static assets + Cloudflare Python Worker + D1 SQLite + KV on `sdcnitw.in` `[Observed: nitw.map]`.

**Recommended NITW Production Architecture (Cloudflare Edge + Spatial Postgres / Supabase):**

```mermaid
flowchart TD
    subgraph Client ["Mobile-First PWA (nitw.map Engine + App Shell)"]
        UI["Routes: Map, Report, Issue Detail, Pulse, Directory, Triage"]
        ML["MapLibre GL JS 6.7.0 + Self-Hosted Fonts"]
        Geo["nitw.map Spatial Libs (geo.js, graph.js, route.js, zones.json)"]
        Priv["On-Device Privacy Engine (EXIF Strip + Face/ID Blur + Watermark)"]
        IDB["IndexedDB (Offline Draft Outbox + Patrol Buffer)"]
        SW["Service Worker (Cached GeoJSON + Tiles)"]
    end

    subgraph Sync ["Spatial Data Sync (No Forking)"]
        Repo["github.com/sdc-nitw/nitw.map (dist/ JSON + SHA256SUMS)"]
    end

    subgraph Edge ["API & Auth Tier (Cloudflare Workers / TanStack Server)"]
        Auth["NITW Google OAuth (@student.nitw.ac.in / @nitw.ac.in) + Turnstile"]
        API["REST/RPC Endpoints (RBAC, Dedupe, Lifecycle, Escalation)"]
        Cron["Scheduled SLA & nitw.map Sync Worker"]
    end

    subgraph Data ["Data & Media Persistence"]
        DB[("PostgreSQL + PostGIS (Supabase or Hyperdrive)")]
        R2[("Cloudflare R2 / Supabase Storage (Sanitized WebP/MP4)")]
        KV[("Edge KV Cache (Active Map Feed + Spatial Catalog)")]
    end

    subgraph AI ["Phase 3 Isolated AI Layer"]
        VLM["Vision Categorizer (Redacted Frames Only)"]
        NL["Ask Campus AI (Read-Only Parameterized SQL Agent)"]
    end

    Repo -->|"CI / Webhook Digest"| Cron
    UI --> ML --> Geo
    UI --> Priv --> IDB --> API
    Auth --> API
    API --> DB
    API --> R2
    API --> KV
    Cron --> DB
    Cron -->|"SLA Alerts (Email / Push)"| Auth
    API -->|"Phase 3 Opt-In"| VLM
    API -->|"Phase 3 Read-Only"| NL
```

**Why this Stack Fits SDC NITW:**
1. **Frontend Reuse:** Embeds `nitw.map`'s MapLibre GL JS 6.7.0, `style.json` tokens, `geo.js`, and `graph.js`/`route.js` A* navigation directly in a lightweight React + TanStack Router SPA/PWA (matching `ebits.in`'s clean client UX while serving self-hosted `nitw.map` vector GeoJSON + fonts at zero tile cost).
2. **Backend & Auth:** Cloudflare Workers (Hono TypeScript or FastAPI matching `nitw.map/backend/`) + Supabase Postgres (PostGIS for spatial queries, clean relational `status_history` transactions, and RLS) — *or*, if SDC mandates strict **$0 zero-external-vendor Cloudflare-only hosting**, Cloudflare D1 SQLite + R2 + KV (storing GeoJSON spatial joins computed in Worker/client with `geo.js` ray-casting, eliminating PostGIS dependency completely!). Both paths support identical API contracts.
3. **Media Storage:** Cloudflare R2 (zero egress fees for campus photo viewing) storing strictly sanitized `1600px` WebP and `<= 15 MB` MP4 blobs behind signed short-lived upload tokens.

---

## 8. Information Architecture & Sitemap

### 8.1 Complete Route Tree
```text
/                         -> Redirect/Render Campus Map Hero + Live Pulse Summary
├── /map                  -> Interactive Campus Map (2D/3D, Zones, Heatmap, A* Route, Activity Feed)
├── /report               -> 2-Step Photo/Video/Offline Issue Reporting (+ QR location prefill params)
├── /i/:issueId           -> Permanent Issue Detail (/i/NITW-INFRA-<ZONE>-<CODE>)
│                            (BEFORE/AFTER photos, SLA ladder, Know Your Zone, History/Reports/Map tabs, QR)
├── /scan                 -> QR Code Camera / Image Upload / Manual Issue ID Scanner
├── /zones                -> Overview of All 7 Campus Zones (Rankings, Backlog, SLA)
│   └── /zones/:zoneId    -> Zone Detail (e.g., /zones/MHOST: grouped issues, block cards, duty contacts)
├── /blocks/:anchorId     -> Building / Hostel Profile (Floor breakdown, rooms, history)
├── /pulse                -> Campus Maintenance SLA & Resolution Analytics Dashboard (Phase 2)
├── /reports              -> Thematic Campus Audits Index (Phase 2)
│   └── /reports/:topic   -> Topic Audit + CSV Export (monsoon-drains, drinking-water, wifi, lighting)
├── /directory            -> Campus Maintenance, Hostel, Medical, Security & CISC Directory (Phase 2)
├── /my-reports           -> Signed-in User's Reported Issues, Observed Issues & Offline Draft Queue
├── /triage               -> Scoped Resolver Inbox (Hostel Caretakers, Wardens, Estate Engineers, CISC) (Phase 2)
├── /admin                -> Moderator Queue, Duplicate Merge, Spatial Sync & Contact Admin (Phase 2)
├── /explore              -> "Ask Campus AI" Natural-Language Search & Chart Explorer (Phase 3)
├── /patrol               -> Walk/Cycle Campus Patrol Mode for Authorized Scouts (Phase 3)
├── /auth                 -> NITW Google Workspace SSO (@student.nitw.ac.in / @nitw.ac.in)
└── /about | /privacy     -> Transparency Charter, Privacy & Anonymity Guarantees, SLA Policy
```

### 8.2 Mobile vs. Desktop Layout Inventory

| Surface / Layout Zone | Mobile PWA (`< 1024 px`) `[Adapted from ebits.in + nitw.map]` | Desktop Web (`>= 1024 px`) `[Adapted from ebits.in]` |
|---|---|---|
| **Primary Navigation** | Fixed bottom tab bar (5 slots): **`Map` \| `Pulse` \| `Report` (Center Primary CTA) \| `Directory` \| `My Reports`**, plus compact top bar (`NITW Civic Grid`, Search/QR icon, Theme toggle, Profile). | Top navbar: **`NITW Civic Grid`** logo + Theme sun/moon toggle, **`Map` \| `Pulse` \| `Report` \| `Zones` \| `Directory` \| `Explore [P3]` \| `My Reports`**, Search/QR modal trigger, User/Resolver badge (`Sign In` / `Triage`). |
| **`/map` Screen** | Full-bleed MapLibre canvas (`100dvh`), floating top search pill (`Building, hostel, room, or NITW-INFRA ID`) + horizontal Zone/Category filter chips, collapsible bottom sheet (`nitw.map` pattern) revealing building issue lists & `Navigate` button. | 3-Column layout: **Left (`300px`)** search, `Markers \| Heatmap \| Zones`, Campus Category chips & `7` Zone counters; **Center** MapLibre 2D/3D canvas (`Active \| Total` pill, `+`/`-`, `2D/3D`, GPS locate); **Right (`320px`)** live `Latest Activity` feed. |
| **`/report` Screen** | Camera-first large touch cards (`Quick Camera` / `Without Photo`), full-screen draggable pin confirmation map with floating Zone/Building/Floor bottom bar, single-column Step 2 form + duplicate alert card. | Centered `max-w-lg` card flow with split map preview and accessible keyboard navigation. |
| **`/i/:issueId` Screen** | Vertical scroll stack: Status/Severity strip, Evidence slider (`BEFORE`/`AFTER`), `I saw it too`, 3-stage progress bar, `Verify fix` / `Still broken`, SLA countdown, `Know Your Zone`, tabs (`About \| Reports \| History \| Location`), QR share tag. | Two-column structured layout (`max-w-5xl`): Left `7 cols` media comparison + tabbed history/reports + mini interactive map; Right `5 cols` metadata, SLA escalation ladder, `Know Your Zone` contact card, external ticket linker, and QR tag. |

---

## 9. Phased Delivery Roadmap & Open Questions

### 9.1 Phased Delivery Roadmap

#### Phase 1: Core MVP — Spatial Reporting, Permanent IDs & History (Weeks 1–6)
- **Objective:** Replace lost WhatsApp complaints with permanent spatial issue tracking powered by `nitw.map`.
- **Deliverables:**
  - Google OAuth restricted to `@student.nitw.ac.in` & `@nitw.ac.in`, Turnstile integration, and Pseudonymous toggle (`FR-05`, RBAC).
  - Curated `zones.json` (`7` sectors) + read-only sync with `nitw.map` (`buildings.json`, `roads.json`, `amenities.json`, `entrances.json`, `curated/places.json`, `rooms.json`).
  - Interactive `/map` (`2D/3D`, `Markers`, `Zones`, `Building` floor grouping, `A*` `Navigate` via `nitw.map`).
  - 2-step Photo/Video `/report` flow with offline IndexedDB draft queue, EXIF stripping, audit watermark, and basic manual blur canvas.
  - Permanent ID generator (`NITW-INFRA-<ZONE>-<CODE>`), `/i/:issueId` immutable `status_history`, spatial + floor-aware duplicate alert + `I saw it too`, `/scan`, and `/my-reports`.

#### Phase 2: Verification Loop, Maintenance Triage & Pulse Analytics (Weeks 7–12)
- **Objective:** Close the accountability loop with NITW Maintenance Offices, Hostel Wardens, and SLA metrics.
- **Deliverables:**
  - Mandatory `AFTER` photo gate for `Resolved` + community `Verify fix` / `Still broken` auto-reopen state machine (`FR-15`, `FR-16`).
  - Scoped Resolver Inbox (`/triage`) with priority queue, external Estate/CISC ticket linking, and mobile on-site `AFTER` capture.
  - Automated Priority SLA engine + 4-tier escalation notifications (`FR-24`, `FR-25`).
  - `/pulse` SLA Analytics Dashboard, `/zones/:zoneId` + `/blocks/:anchorId`, `/directory`, Thematic `/reports/:topic` + CSV export, and `/admin` Moderation + `nitw.map` upstream sync console.

#### Phase 3: AI Vision, Natural-Language Search & Walk Patrol Mode (Weeks 13–18)
- **Objective:** Reduce reporting friction and enable proactive campus infrastructure discovery.
- **Deliverables:**
  - Automated on-device WASM/ML face, plate & ID-card blurring (`NFR-03`) paired with optional Vision AI photo/clip severity & category suggestion (`FR-17`).
  - `Ask Campus AI` (`/explore`) read-only parameterized SQL + Recharts analytics assistant (`FR-18`).
  - Geo-fenced outdoor Walk/Cycle Patrol Mode (`/patrol`) for Student Maintenance Committee & Estate Scouts (`FR-19`).

---

### 9.2 Audit Gaps: Auth-Gated & Unobservable Flows on Reference Platforms
Per strict verification rules, the following workflows on `ebits.in` and `nitw.map` could **not** be exercised live without authorized session credentials and are explicitly flagged for UI prototyping during Phase 1/2 design:

1. **`ebits.in` `/dashboard` & `/my-reports`:** Unauthenticated navigation to `/dashboard` redirected cleanly to `/auth?next=%2F`; personal watchlist, draft management, and user report tabs were not directly observable in signed-in state.
2. **`ebits.in` `/civic/patrol`:** Live page returned `"Inspectors only — Sign in to use the free AI Dashcam"`. Live HUD telemetry, camera preview overlay, and post-ride batch publish screen were inferred from client JS (`patrol-AN9MXJHo.js`, `dashcam-store-DedmJe9G.js`) `[Inferred: client JS]`, not visually observed running.
3. **`ebits.in` `/civic/ai-scan`:** Entry card on `/civic/report` is rendered conditionally only when signed in (`Sign in to unlock AI street scan`); server prompt/inference latency and live frame-review UI were not directly executed.
4. **`ebits.in` Authenticated Issue Mutations & Admin Portals:** `Verify fix`, `Not an issue?`, `Add observation`, `Snap live photo` on `/civic/e/$ebitId`, Ward Road Survey on `/civic/ward/south-072`, and `user_roles` (`civic_owner` / `admin`) backend moderation consoles could not be inspected live.
5. **`nitw.map` Authenticated Survey Submit & Admin Auto-Commit Endpoints:** Client survey UI (`survey/index.html`) was inspected, while authenticated `POST` submission and Cloudflare `admin.py` GitHub commit/merge flows require `@nitw.ac.in` Google ID token / Worker admin secret `[Observed: nitw.map]`.

---

### 9.3 Policy & Governance Decisions Required from NITW Administration & SDC

Before Phase 1 launch, the following policy questions require formal sign-off from **Estate & Maintenance Office, Dean (Student Welfare), Dean (Planning & Development), Chief Warden, CISC, and SDC**:

1. **Public Internet Visibility vs. Campus-Only Gating:** Should unresolved campus infrastructure issues (such as broken perimeter gates, dark pathway spots, or hostel security/power faults) be viewable publicly on the open web like `ebits.in`, or restricted strictly to authenticated `@student.nitw.ac.in` / `@nitw.ac.in` users? *(Recommendation: Campus-SSO-gated full details & photos by default, with optional public high-level `/pulse` aggregate transparency.)*
2. **Approved SLA Targets per Category:** Formal administrative endorsement of exact Acknowledge and Resolution deadlines (`2h`–`14d` defaults in `FR-24`) and named Tier-1/2/3 officers in `escalation_contacts`.
3. **Pseudonymous Reporting & Harassment Governance:** Approval of the `Anonymous Campus Member` public toggle paired with server-side SSO anti-spam hashing, plus establishing exact dual-custody sign-off rules (e.g., `Dean SW + SDC Faculty Advisor`) for unmasking severe abuse/defamation cases.
4. **Google Workspace OAuth & Custom Subdomain Provisioning:** CISC approval for an official OAuth Client ID scoped to `student.nitw.ac.in` and `nitw.ac.in`, plus DNS allocation (e.g., `civic.nitw.ac.in` or `civic.sdcnitw.in`).
5. **Hostel Indoor & Mess Photography Rules:** Explicit policy statement from Chief Warden & Hostel Office defining permissible fixture photography vs. prohibited corridor/private room photography.
6. **Maintenance Staff Adoption Workflow:** Decision on whether Estate Engineers and Hostel Caretakers will operate directly in `/triage` on mobile, OR require automated email/ticket bridges into existing manual/email Estate workflows during a Phase 2 transition window.
7. **Spatial Data Cleanup & QR Placement Approval:** Permission from Dean (PD) / Chief Warden to affix physical QR stickers on Hostel Wings, Water Coolers, and Academic Corridors (`NAB`, `ALC`), paired with a targeted SDC mapping sprint to name the `76` unnamed polygons and seed `indoor.json` inside `nitw.map`.

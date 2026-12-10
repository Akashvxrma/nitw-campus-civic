# NITW Campus Civic Grid

[![CI](https://github.com/Akashvxrma/nitw-campus-civic/actions/workflows/ci.yml/badge.svg)](https://github.com/Akashvxrma/nitw-campus-civic/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f38020)

Report a broken tap, light or road on the NIT Warangal campus map, then follow it until the fix is
photographed and verified by the people who live with it. A student project; not an official NITW service.

## Walkthrough

![Walkthrough Preview](docs/media/walkthrough-preview.gif)

[Watch the full HD walkthrough (MP4, 56.7 s)](https://github.com/Akashvxrma/nitw-campus-civic/releases/download/v0.1.0-showcase/walkthrough.mp4)

Recorded on a local build with synthetic data, drawn illustrations in place of photos, the
development sign-in and the stub AI adapter (its suggestions are fixed samples).

## Features

### Campus civic desk

The front page: report, open the map or scan a tag, with a live scorecard and what is open now.

![Home page](docs/media/00-home-desktop.png)

### Interactive 2D/3D map and A* routing

Clustered reports, zone filters, floor-stacked blocks in 3D and walking or cycling routes.

| Desktop | Mobile |
|---|---|
| ![Desktop map](docs/media/01-map-desktop.png) | <img src="docs/media/02-map-mobile.png" alt="Mobile map" width="260"> |

### Privacy-first reporting and AI Suggest

Photos are redacted and stamped on the device before upload. Optional category and severity
suggestion, and a nearby-duplicate check before submitting.

![Report with preview, AI suggestion and duplicate check](docs/media/03-report-privacy.png)

### Lifecycle, QR tag and community verification

Permanent public ID and QR link, append-only history, BEFORE/AFTER comparison, SLA ladder and
"Verify fix" or "Still broken" votes.

![Issue detail](docs/media/04-issue-detail.png)

### Scoped triage, SLA escalation and moderation

Resolvers see their own zones and departments, ordered by priority. A cron sweep escalates overdue
issues. Moderators review flags, merge duplicates and assign roles.

| Triage queue | Admin console |
|---|---|
| ![Triage](docs/media/05-triage-staff.png) | ![Admin](docs/media/08-admin-console.png) |

### Pulse, Ask Campus AI and Walk Patrol

KPIs and a zone leaderboard; plain-language questions answered only from issue records; and a staff
patrol mode that pauses the camera inside buildings.

| Pulse | Ask Campus AI |
|---|---|
| ![Pulse](docs/media/06-pulse-analytics.png) | ![Explore](docs/media/07-explore-ai.png) |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React SPA] --> RED[Redaction: canvas + BlazeFace]
    UI --> MAP[MapLibre + campus data]
  end
  UI -->|Hono RPC| API[Cloudflare Worker]
  CRON[Cron: SLA sweep] --> API
  API --> D1[(D1)]
  API --> R2[(R2 evidence)]
  API -.->|optional| GEM[Gemini REST]
  API -.->|optional| MAIL[Resend]
```

| Layer | Technology |
|---|---|
| API | Cloudflare Workers, Hono 5 with typed RPC, Zod |
| Data | D1 (SQLite) with Drizzle, R2 for media |
| Web | React 19, TanStack Router and Query, Vite |
| Map | MapLibre GL JS 6.7.0, campus data from `nitw.map` |
| Privacy | MediaPipe BlazeFace (WASM), on device |
| AI | Gemini REST, with a deterministic local stub |

`packages/shared` holds enums, schemas and the spatial resolver; `apps/api` and `apps/web` build on it.

## Security and privacy

- Sign-in limited to `@student.nitw.ac.in` and `@nitw.ac.in`.
- Pseudonymous reports store no user foreign key (migration `0004`).
- HMACs scoped per issue and per object, so actions cannot be joined into a profile.
- Reporter identity sealed with AES-256-GCM. No unmasking route exists; dual-custody governance is not yet built.
- History and moderation records are append-only, enforced by SQLite triggers.
- Client-side EXIF strip and blur before upload.
- `/explore` never runs model-written SQL: the model picks an intent, and queries are parameterized.

Details and limits: [SECURITY.md](SECURITY.md).

## Quick start

Node 22.12+ and pnpm.

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm db:migrate:local
pnpm db:seed
pnpm dev        # API http://localhost:8787, web http://localhost:5173
```

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

Deployment is not provisioned yet. The release runbook, with the Cloudflare ids, secrets and verified
contacts it needs, is in [audit.md](audit.md#release-runbook-gate-5).

## Documentation

- [Software requirements](SRS_NITW_Campus_Civic.md)
- [Project map](PROJECT_MAP.md)
- [Audit and release readiness](audit.md): 10/12, with documented exceptions
- [Test matrix](testing.md)
- [Contributing](CONTRIBUTING.md)

## Credits and licence

- Campus map code and data: `sdc-nitw/nitw.map`, Software Development Club, NIT Warangal (MIT), vendored
  in [`vendor/nitw.map`](vendor/nitw.map) with its [licence](vendor/nitw.map/LICENSE).
- Map data © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Barlow Semi
  Condensed is under the SIL Open Font License.
- [ebits.in](https://ebits.in) was the reference for the civic accountability model.

This project's own code is [MIT](LICENSE). Third-party material keeps its own licence.

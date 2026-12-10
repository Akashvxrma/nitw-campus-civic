# NITW Campus Civic Grid

Campus issue reporting. Plan: `implementation_plan.md`. Spec: `SRS_NITW_Campus_Civic.md`
(large: read targeted line ranges only, never the whole file). Code map: `PROJECT_MAP.md`.

## Commands (run from repo root)

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local   # once
cp apps/api/.dev.vars.example apps/api/.dev.vars # once (local secrets)
pnpm db:migrate:local      # apply D1 migrations to the local database
pnpm dev                   # API on :8787, web on :5173
pnpm typecheck             # tsc --noEmit in every package
pnpm lint                  # eslint, zero warnings
pnpm test                  # vitest in every package
pnpm build                 # wrangler dry-run bundle + vite build
pnpm db:generate           # new migration after editing apps/api/src/shared/db/
```

## Monorepo boundaries

| Package | Holds | May import |
|---|---|---|
| `packages/shared` | enums, Zod schemas, types, `AppError`, public ID, spatial resolver | `zod`, `vendor/nitw.map/{js/geo.js,data}` |
| `apps/api` | Hono Worker, Drizzle/D1 | `@nitw/shared` |
| `apps/web` | Vite, React, TanStack Router/Query | `@nitw/shared`, **types only** from `@nitw/api` |

API features live in `src/features/<feature>/{routes,service,repository}.ts`:

- `routes.ts`: HTTP and Zod validation only.
- `service.ts`: domain logic, no HTTP types (no `Context`, `Request`, `Response`).
- `repository.ts`: Drizzle queries only.

Cross-cutting code goes in `src/shared/`.

## The 7 Iron Rules

1. Organize by feature, not by technical layer.
2. Controllers never contain business logic.
3. Services never import HTTP request/response types.
4. All config from env vars, validated at startup, fail fast.
5. Every error is typed, logged, and returns a consistent format.
6. All input validated at the boundary. Trust nothing from the client.
7. Structured JSON logging with request ID. No `console.log`.

## Guardrails

- **Never copy/rewrite `nitw.map` geometry: import from `vendor/nitw.map/js/*` and `vendor/nitw.map/data/*`; check types with `tsc --noEmit`.**
- `nitw.map` is read-only. Never edit its raw OSM data.
- Enums (categories, statuses, zones, roles) come from `@nitw/shared`. Never retype them.
- CORS uses the `ALLOWED_ORIGINS` allow-list. Never `*`.
- New routes must be chained (`new Hono().get(...)`) and mounted with `.route()` in `app.ts`,
  or `AppType` loses them.
- Chain RPC status codes explicitly: `c.json(body, 200)`.
- Errors: throw an `AppError` subclass; `onError` formats it. No silent `catch`.
- Never edit an applied migration; generate a new one.
- Env vars are validated in `apps/api/src/shared/config.ts`. Add new ones there and to the examples.
- Keep files around 150 lines. No single-use wrappers or speculative abstractions.
- Verify library APIs against the installed version before using them.
- Never commit `.env*` or `.dev.vars` (examples excepted).

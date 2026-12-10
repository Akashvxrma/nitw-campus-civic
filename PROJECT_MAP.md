# Project map

```
packages/shared/src/   constants, public-id, errors (AppError), schemas (Zod)
apps/api/
  src/index.ts         Worker entry
  src/app.ts           middleware order, routes, exports AppType
  src/features/health/ GET /health, GET /ready (routes, service, repository)
  src/shared/          config (env validation), middleware, errors (onError), logger, types
  src/shared/db/       schema.ts -> core.ts + support.ts (13 tables), columns.ts
  migrations/          drizzle-kit output
  wrangler.jsonc       D1 binding DB, local vars
apps/web/src/
  main.tsx, router.tsx
  components/AppShell.tsx
  features/status/     "/" health check page
  lib/                 api-client (hc<AppType>), errors (status -> message)
```

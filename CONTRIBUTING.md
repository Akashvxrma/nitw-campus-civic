# Contributing

## Local setup

Needs Node 22.12+ and pnpm (the version in `package.json`).

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.dev.vars.example apps/api/.dev.vars   # local placeholders only
pnpm db:migrate:local
pnpm db:seed
pnpm dev                                           # API :8787, web :5173
```

## Before a pull request

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm build:prod-check && pnpm audit --prod
```

## Rules

[`CLAUDE.md`](CLAUDE.md) holds the full rules and [`PROJECT_MAP.md`](PROJECT_MAP.md) the code map.

1. Organize by feature, not by technical layer: `apps/api/src/features/<feature>/{routes,service,repository}.ts`.
2. Routes handle HTTP and validation only; business logic lives in services.
3. Services never import HTTP request or response types.
4. All configuration comes from environment variables, validated at startup.
5. Errors are typed `AppError` subclasses with one response format.
6. Validate all input at the boundary.
7. Structured JSON logging with a request ID. No `console.log`.

Also:

- `vendor/nitw.map` is read-only. Import from it; never copy or edit its geometry.
- Enums come from `@nitw/shared`.
- Never edit an applied migration; generate a new one.
- Never commit `.env*` or `.dev.vars` (examples excepted).

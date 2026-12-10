# Project map

```
packages/shared/
  src/                 constants (enums, SNAP_TYPES, LEVEL_M), public-id, errors, schemas,
                       map-schemas (resolve/map query Zod, MapIssues type),
                       auth-schemas (login bodies, AuthUser/SessionUser, ALLOWED_EMAIL_DOMAINS, ANONYMOUS_AUTHOR)
  src/spatial/         pure resolver. resolver.ts (perimeter -> zone -> snap), assets.ts,
                       types.ts, nitw-geo.js/.d.ts (typed shim over vendor geo.js)
                       campus.ts = vendor data + overlays wired up (import @nitw/shared/campus)
  data/                zones.json (generated), asset_display_overrides.json
  tools/               build-zones.mjs (zone-layout.mjs is the hand-edited input, dissolve.mjs)

apps/api/
  src/app.ts           middleware order (... secureHeaders, optionalAuth), routes, exports AppType
  src/features/health/ GET /health, GET /ready
  src/features/auth/   POST google | dev-login | refresh | logout, GET me (all /api/auth/*)
                       google.ts (JWKS RS256, aud, email_verified, hd allow-list), turnstile.ts,
                       service (sessions, rotation, reuse => family revoke), repository
  src/features/spatial/ GET /api/spatial/catalog, POST /api/spatial/resolve, seed + seed-repository
  src/features/issues/ GET /api/issues/map (zone, category, status, severity, q)
  src/shared/          config (secrets, DEV_AUTH_BYPASS guard), middleware (credentialed CORS,
                       publicRead = flag OR user), validate, errors, logger, types
  src/shared/auth.ts   access JWT (HS256, 15 min), optionalAuth, requireAuth, requireRole,
                       requireResolverScope + pure inResolverScope
  src/shared/escrow.ts HKDF subkeys: reporter_hmac (HMAC-SHA256), identity escrow (AES-256-GCM),
                       toPublicIssue (drops creatorUserId/reporterHmac, anonymous author label)
  src/shared/db/       schema.ts -> core.ts + support.ts + auth.ts (auth_sessions), columns.ts
  src/test/            d1.ts (in-memory D1), env.ts (test secrets), auth-helpers (local Google
                       signer, stubbed fetch), append-only, spatial, auth, rbac tests
  scripts/seed.ts      pnpm db:seed (zones 7 + CAMP, spatial_assets; idempotent)
  migrations/          0000 schema, 0001 append-only triggers, 0002 auth_sessions
  wrangler.jsonc       D1 binding DB, local vars (PUBLIC_READ_ENABLED, DEV_AUTH_BYPASS: local only)
  .dev.vars.example    secrets (GOOGLE_CLIENT_ID, JWT_SECRET, ESCROW_ENCRYPTION_KEY, TURNSTILE_SECRET_KEY)

apps/web/
  build/nitw-assets.ts serves/emits vendor data, font, style.json at /nitw/ and builds sw.js
  src/pwa/sw.js        network-first with 4 s fallback (production builds only)
  src/vendor/          typed shims: data, graph, route, search, theme, construction
  src/features/status/ "/" health check
  src/features/auth/   "/auth": AuthPage, GoogleSignIn (GIS + Turnstile, scripts.ts loader),
                       DevRoleSwitcher (import.meta.env.DEV only), api (sign in/out, restore,
                       invalidateUserData), roles (labels, safeRedirect)
  src/features/map/    "/map"
    MapPage.tsx        3 columns >=1024px, full-bleed + bottom sheet below
    useMapPage, useRoute, plan-route, queries, campus (data load), state, labels
    canvas/            MapCanvas, useCampusMap (lifetime, context loss), createMap,
                       civicLayers (zones, 3D, route, theme), issueLayers, groupIssues,
                       bindClicks, MapButtons
    panels/            SearchBox, FilterPanel, ZoneList, QuickChips, ActivityFeed,
                       BuildingDrawer (floors.ts), DetailPanel, RouteCard, BottomSheet,
                       FallbackList (no WebGL), IssueRow
  src/lib/             api-client (hc<AppType> + authFetch), session (in-memory token store,
                       deduped refresh, single 401 retry), errors, theme, useMediaQuery
  src/components/      AppShell (role badge, sign in/out, authRequired -> /auth), RouteError
  src/styles/          base, map, panels

vendor/nitw.map/       read-only campus data and ES modules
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

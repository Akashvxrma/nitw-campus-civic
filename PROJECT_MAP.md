# Project map

```
packages/shared/
  src/                 constants (enums, SNAP_TYPES, LEVEL_M), public-id, errors, schemas,
                       map-schemas (resolve/map query Zod, MapIssues type)
  src/spatial/         pure resolver. resolver.ts (perimeter -> zone -> snap), assets.ts,
                       types.ts, nitw-geo.js/.d.ts (typed shim over vendor geo.js)
                       campus.ts = vendor data + overlays wired up (import @nitw/shared/campus)
  data/                zones.json (generated), asset_display_overrides.json
  tools/               build-zones.mjs (zone-layout.mjs is the hand-edited input, dissolve.mjs)

apps/api/
  src/app.ts           middleware order, routes, exports AppType
  src/features/health/ GET /health, GET /ready
  src/features/spatial/ GET /api/spatial/catalog, POST /api/spatial/resolve, seed + seed-repository
  src/features/issues/ GET /api/issues/map (zone, category, status, severity, q)
  src/shared/          config, middleware (incl. publicRead), validate, errors, logger, types
  src/shared/db/       schema.ts -> core.ts + support.ts (13 tables), columns.ts
  src/test/            d1.ts (in-memory D1), append-only and spatial API integration tests
  scripts/seed.ts      pnpm db:seed (zones 7 + CAMP, spatial_assets; idempotent)
  migrations/          0000 schema, 0001 append-only triggers (status_history, escalation_logs)
  wrangler.jsonc       D1 binding DB, local vars (PUBLIC_READ_ENABLED=true locally only)

apps/web/
  build/nitw-assets.ts serves/emits vendor data, font, style.json at /nitw/ and builds sw.js
  src/pwa/sw.js        network-first with 4 s fallback (production builds only)
  src/vendor/          typed shims: data, graph, route, search, theme, construction
  src/features/status/ "/" health check
  src/features/map/    "/map"
    MapPage.tsx        3 columns >=1024px, full-bleed + bottom sheet below
    useMapPage, useRoute, plan-route, queries, campus (data load), state, labels
    canvas/            MapCanvas, useCampusMap (lifetime, context loss), createMap,
                       civicLayers (zones, 3D, route, theme), issueLayers, groupIssues,
                       bindClicks, MapButtons
    panels/            SearchBox, FilterPanel, ZoneList, QuickChips, ActivityFeed,
                       BuildingDrawer (floors.ts), DetailPanel, RouteCard, BottomSheet,
                       FallbackList (no WebGL), IssueRow
  src/lib/             api-client (hc<AppType>), errors, theme (CSS vars from map palette), useMediaQuery
  src/styles/          base, map, panels

vendor/nitw.map/       read-only campus data and ES modules
```

## Notes

- Zones: edit `tools/zone-layout.mjs`, run `node packages/shared/tools/build-zones.mjs`.
- Three unnamed building polygons lie outside `boarder.json`; their assets are stored as `CAMP`.
- `maplibre-gl.css` loads after app CSS: override its classes with higher specificity.
- Create `apps/web/.env.local` from the example before `pnpm dev`.

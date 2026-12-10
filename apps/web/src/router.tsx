import { createRootRoute, createRoute, createRouter, lazyRouteComponent } from '@tanstack/react-router';
import { AppShell } from './components/AppShell';
import { RouteError } from './components/RouteError';
import { AuthPage } from './features/auth/AuthPage';
import { safeRedirect } from './features/auth/roles';
import { parseMapSearch } from './features/map/search';
import { parseReportSearch } from './features/report/search';
import { StatusPage } from './features/status/StatusPage';

const rootRoute = createRootRoute({ component: AppShell });
const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: StatusPage });

// MapLibre is large; it loads only when the map is opened.
const mapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/map',
  // /map?to=<anchor>&lng=&lat=&label= starts a walking route (the issue page's Navigate button).
  validateSearch: parseMapSearch,
  component: lazyRouteComponent(() => import('./features/map/MapPage'), 'MapPage'),
  errorComponent: RouteError,
});

const authRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/auth',
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({ redirect: safeRedirect(search.redirect) }),
  component: AuthPage,
});

// QR stickers link to /report?anchor=&floor=&room=
const reportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/report',
  validateSearch: parseReportSearch,
  component: lazyRouteComponent(() => import('./features/report/ReportPage'), 'ReportPage'),
  errorComponent: RouteError,
});

// FR-09: the permanent issue page. Old or lowercase IDs are normalised on the page itself.
const issueRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/i/$issueId',
  component: lazyRouteComponent(() => import('./features/issue/IssuePage'), 'IssuePage'),
  errorComponent: RouteError,
});

// FR-10: camera, gallery and manual lookup. The QR decoder loads only if the browser lacks BarcodeDetector.
const scanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/scan',
  component: lazyRouteComponent(() => import('./features/scan/ScanPage'), 'ScanPage'),
  errorComponent: RouteError,
});

// FR-26: the page itself refuses non-staff; the API enforces it.
const triageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/triage',
  component: lazyRouteComponent(() => import('./features/triage/TriagePage'), 'TriagePage'),
  errorComponent: RouteError,
});

const myReportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/my-reports',
  component: lazyRouteComponent(() => import('./features/my-reports/MyReportsPage'), 'MyReportsPage'),
  errorComponent: RouteError,
});

// Part 6: analytics, places and the moderator console. All lazy; Recharts ships only with /pulse.
const pulseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pulse',
  component: lazyRouteComponent(() => import('./features/pulse/PulsePage'), 'PulsePage'),
  errorComponent: RouteError,
});
const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reports',
  component: lazyRouteComponent(() => import('./features/reports/ReportsIndexPage'), 'ReportsIndexPage'),
  errorComponent: RouteError,
});
const topicRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reports/$topic',
  component: lazyRouteComponent(() => import('./features/reports/TopicPage'), 'TopicPage'),
  errorComponent: RouteError,
});
const zonesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/zones',
  component: lazyRouteComponent(() => import('./features/zones/ZonesPage'), 'ZonesPage'),
  errorComponent: RouteError,
});
const zoneRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/zones/$zoneId',
  component: lazyRouteComponent(() => import('./features/zones/ZonePage'), 'ZonePage'),
  errorComponent: RouteError,
});
const blockRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/blocks/$anchorId',
  component: lazyRouteComponent(() => import('./features/zones/BlockPage'), 'BlockPage'),
  errorComponent: RouteError,
});
const directoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/directory',
  component: lazyRouteComponent(() => import('./features/directory/DirectoryPage'), 'DirectoryPage'),
  errorComponent: RouteError,
});
const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  component: lazyRouteComponent(() => import('./features/admin/AdminPage'), 'AdminPage'),
  errorComponent: RouteError,
});
const adminSpatialRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/spatial',
  component: lazyRouteComponent(() => import('./features/admin/SpatialPage'), 'SpatialPage'),
  errorComponent: RouteError,
});

// Phase 3. Lazy: Recharts and the patrol camera code stay out of the entry chunk.
const exploreRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/explore',
  component: lazyRouteComponent(() => import('./features/explore/ExplorePage'), 'ExplorePage'),
  errorComponent: RouteError,
});
// FR-19: the page itself refuses non-staff; the API enforces it.
const patrolRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/patrol',
  component: lazyRouteComponent(() => import('./features/patrol/PatrolPage'), 'PatrolPage'),
  errorComponent: RouteError,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    indexRoute, mapRoute, authRoute, reportRoute, issueRoute, scanRoute, triageRoute, myReportsRoute,
    pulseRoute, reportsRoute, topicRoute, zonesRoute, zoneRoute, blockRoute, directoryRoute, adminRoute, adminSpatialRoute,
    exploreRoute, patrolRoute,
  ]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

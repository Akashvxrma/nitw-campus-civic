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

export const router = createRouter({
  routeTree: rootRoute.addChildren([indexRoute, mapRoute, authRoute, reportRoute, issueRoute, scanRoute, triageRoute, myReportsRoute]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

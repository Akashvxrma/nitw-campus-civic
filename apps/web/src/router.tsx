import { createRootRoute, createRoute, createRouter, lazyRouteComponent } from '@tanstack/react-router';
import { AppShell } from './components/AppShell';
import { RouteError } from './components/RouteError';
import { AuthPage } from './features/auth/AuthPage';
import { safeRedirect } from './features/auth/roles';
import { StatusPage } from './features/status/StatusPage';

const rootRoute = createRootRoute({ component: AppShell });
const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: StatusPage });

// MapLibre is large; it loads only when the map is opened.
const mapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/map',
  component: lazyRouteComponent(() => import('./features/map/MapPage'), 'MapPage'),
  errorComponent: RouteError,
});

const authRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/auth',
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({ redirect: safeRedirect(search.redirect) }),
  component: AuthPage,
});

export const router = createRouter({ routeTree: rootRoute.addChildren([indexRoute, mapRoute, authRoute]) });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

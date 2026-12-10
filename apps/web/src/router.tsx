import { createRootRoute, createRoute, createRouter, lazyRouteComponent } from '@tanstack/react-router';
import { AppShell } from './components/AppShell';
import { RouteError } from './components/RouteError';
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

export const router = createRouter({ routeTree: rootRoute.addChildren([indexRoute, mapRoute]) });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

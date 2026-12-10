import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import { adminSpatialRoutes } from './features/admin-spatial/routes';
import { adminUserRoutes } from './features/admin-users/routes';
import { aiRoutes } from './features/ai/routes';
import { authRoutes } from './features/auth/routes';
import { directoryRoutes } from './features/directory/routes';
import { exploreRoutes } from './features/explore/routes';
import { healthRoutes } from './features/health/routes';
import { issueRoutes } from './features/issues/routes';
import { lifecycleRoutes } from './features/lifecycle/routes';
import { mergeRoutes } from './features/merge/routes';
import { moderationRoutes } from './features/moderation/routes';
import { notificationRoutes } from './features/notifications/routes';
import { observationRoutes } from './features/observations/routes';
import { patrolRoutes } from './features/patrol/routes';
import { pulseRoutes } from './features/pulse/routes';
import { reportRoutes } from './features/reports/routes';
import { slaRoutes } from './features/sla/routes';
import { spatialRoutes } from './features/spatial/routes';
import { triageRoutes } from './features/triage/routes';
import { uploadRoutes } from './features/uploads/routes';
import { zoneRoutes } from './features/zones/routes';
import { optionalAuth } from './shared/auth';
import { onError, onNotFound } from './shared/errors';
import { config, corsAllowList, requestLogger } from './shared/middleware';
import type { AppEnv } from './shared/types';

const base = new Hono<AppEnv>();

// CORP is same-site (not same-origin) so the web app on a sibling origin can show evidence in <img>.
// Order matters: request id, logger, (config), CORS, security headers, then auth (so 401s keep CORS headers).
base.use(requestId(), requestLogger, config, corsAllowList, secureHeaders({ crossOriginResourcePolicy: 'same-site' }), optionalAuth);
base.onError(onError);
base.notFound(onNotFound);

export const app = base
  .route('/', healthRoutes)
  .route('/', authRoutes)
  .route('/', spatialRoutes)
  .route('/', issueRoutes)
  .route('/', observationRoutes)
  .route('/', lifecycleRoutes)
  .route('/', uploadRoutes)
  .route('/', slaRoutes)
  .route('/', triageRoutes)
  .route('/', notificationRoutes)
  .route('/', moderationRoutes)
  .route('/', mergeRoutes)
  .route('/', pulseRoutes)
  .route('/', reportRoutes)
  .route('/', zoneRoutes)
  .route('/', directoryRoutes)
  .route('/', adminSpatialRoutes)
  .route('/', adminUserRoutes)
  .route('/', aiRoutes)
  .route('/', exploreRoutes)
  .route('/', patrolRoutes);

export type AppType = typeof app;

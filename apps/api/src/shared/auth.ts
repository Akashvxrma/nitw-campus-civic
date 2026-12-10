import { createMiddleware } from 'hono/factory';
import { Jwt } from 'hono/utils/jwt';
import { authUserSchema, ForbiddenError, UnauthorizedError, type AuthUser, type UserRole } from '@nitw/shared';
import type { Config } from './config';
import type { AppEnv } from './types';

const ISSUER = 'nitw-civic';
const AUDIENCE = 'nitw-civic-api';
export const ACCESS_TTL_S = 15 * 60;

export function signAccessToken(user: AuthUser, config: Config): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return Jwt.sign(
    {
      sub: user.id,
      role: user.role,
      assignedZoneIds: user.assignedZoneIds,
      assignedCategories: user.assignedCategories,
      iss: ISSUER,
      aud: AUDIENCE,
      iat: now,
      exp: now + ACCESS_TTL_S,
    },
    config.JWT_SECRET,
    'HS256',
  );
}

async function verifyAccessToken(token: string, config: Config): Promise<AuthUser> {
  try {
    const claims = await Jwt.verify(token, config.JWT_SECRET, { alg: 'HS256', iss: ISSUER, aud: AUDIENCE });
    return authUserSchema.parse({ ...claims, id: claims.sub });
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }
}

/** Attaches the user when a bearer token is sent. A token that is sent but invalid is a 401 so clients refresh. */
export const optionalAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization');
  if (header) {
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedError('Malformed Authorization header');
    c.set('user', await verifyAccessToken(token, c.get('config')));
  }
  await next();
});

const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/** FR-27 cooldown: read from the database, because an access token outlives the moment of suspension. */
async function assertNotSuspended(db: Config['DB'], userId: string) {
  const row = await db.prepare('SELECT is_suspended_until AS until FROM users WHERE id = ?').bind(userId).first<{ until: number | null }>();
  if (row?.until && row.until > Date.now()) throw new ForbiddenError(`Account suspended until ${new Date(row.until).toISOString().slice(0, 10)}`);
}

export const requireAuth = createMiddleware<AppEnv & { Variables: { user: AuthUser } }>(async (c, next) => {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError();
  if (!READ_METHODS.includes(c.req.method)) await assertNotSuspended(c.get('config').DB, user.id);
  await next();
});

export const requireRole = (...roles: UserRole[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user');
    if (!user) throw new UnauthorizedError();
    if (!roles.includes(user.role)) throw new ForbiddenError('Your role cannot do this');
    await next();
  });

/** Pure scope rule: admins bypass; resolvers need both the zone and the category assigned. */
export function inResolverScope(user: AuthUser, zoneCode: string, category: string): boolean {
  if (user.role === 'MODERATOR_ADMIN') return true;
  return user.role === 'RESOLVER' && user.assignedZoneIds.includes(zoneCode) && user.assignedCategories.includes(category);
}

export const requireResolverScope = (zoneCode: string, category: string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user');
    if (!user) throw new UnauthorizedError();
    if (!inResolverScope(user, zoneCode, category)) throw new ForbiddenError('Outside your assigned zone or category');
    await next();
  });

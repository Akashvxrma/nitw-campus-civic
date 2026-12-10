import { devLoginSchema, ForbiddenError, googleLoginSchema, type SessionResponse } from '@nitw/shared';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import { rateLimit } from '../../shared/rate-limit';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { currentUser, devLogin, loginWithGoogle, logout, REFRESH_TTL_S, refreshSession, type IssuedSession } from './service';

const COOKIE = 'nitw_rt';
const cookieOptions = (c: Context<AppEnv>) => ({
  httpOnly: true,
  sameSite: 'Lax' as const,
  path: '/api/auth',
  secure: c.get('config').ENVIRONMENT !== 'development',
});

/** Cookie-bearing POSTs: a browser always sends Origin, so an unlisted one is a cross-site forgery attempt. */
const sameOrigin = createMiddleware<AppEnv>(async (c, next) => {
  const origin = c.req.header('Origin');
  if (origin && !c.get('config').ALLOWED_ORIGINS.includes(origin)) throw new ForbiddenError('Origin not allowed');
  await next();
});

// Per IP, and generous: the whole campus can sit behind a few NAT addresses.
const clientIp = (c: Context<AppEnv>) => c.req.header('CF-Connecting-IP') ?? 'local';
const loginLimit = rateLimit('login', { limit: 100, windowS: 600 }, clientIp);
const sessionLimit = rateLimit('session', { limit: 1000, windowS: 600 }, clientIp);

function respond(c: Context<AppEnv>, { refreshToken, ...session }: IssuedSession) {
  setCookie(c, COOKIE, refreshToken, { ...cookieOptions(c), maxAge: REFRESH_TTL_S });
  c.header('Cache-Control', 'no-store');
  return c.json<SessionResponse, 200>(session, 200);
}

export const authRoutes = new Hono<AppEnv>()
  .use('/api/auth/*', sameOrigin)
  .use('/api/auth/google', loginLimit)
  .use('/api/auth/dev-login', loginLimit)
  .use('/api/auth/refresh', sessionLimit)
  .use('/api/auth/logout', sessionLimit)
  .use('/api/auth/me', sessionLimit)
  .post(
    '/api/auth/google',
    validator('json', (value) => parseInput(googleLoginSchema, value)),
    async (c) => respond(c, await loginWithGoogle(c.get('config'), c.req.valid('json'), c.req.header('CF-Connecting-IP'))),
  )
  .post(
    '/api/auth/dev-login',
    validator('json', (value) => parseInput(devLoginSchema, value)),
    async (c) => respond(c, await devLogin(c.get('config'), c.req.valid('json').role)),
  )
  .post('/api/auth/refresh', async (c) => {
    const token = getCookie(c, COOKIE);
    // No cookie is "signed out", not a failed credential; 401 is kept for bad, expired or reused tokens.
    if (!token) return c.body(null, 204);
    try {
      return respond(c, await refreshSession(c.get('config'), token));
    } catch (err) {
      deleteCookie(c, COOKIE, cookieOptions(c)); // a dead token is never worth resending
      throw err;
    }
  })
  .post('/api/auth/logout', async (c) => {
    await logout(c.get('config'), getCookie(c, COOKIE));
    deleteCookie(c, COOKIE, cookieOptions(c));
    return c.json({ ok: true as const }, 200);
  })
  .get('/api/auth/me', requireAuth, async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ user: await currentUser(c.get('config'), c.get('user').id) }, 200);
  });

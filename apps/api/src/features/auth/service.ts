import { ForbiddenError, NotFoundError, UnauthorizedError, type AuthUser, type SessionResponse, type SessionUser, type UserRole } from '@nitw/shared';
import { signAccessToken } from '../../shared/auth';
import { devBypass, type Config } from '../../shared/config';
import { emailHash, sha256Hex } from '../../shared/escrow';
import { logger } from '../../shared/logger';
import { verifyGoogleIdToken } from './google';
import * as repo from './repository';
import { verifyTurnstile } from '../../shared/turnstile';

export const REFRESH_TTL_S = 14 * 24 * 60 * 60;
export type IssuedSession = SessionResponse & { refreshToken: string };
type UserRow = NonNullable<Awaited<ReturnType<typeof repo.findUser>>>;

const toSessionUser = (u: UserRow): SessionUser => ({
  id: u.id,
  displayName: u.displayName,
  role: u.role,
  assignedZoneIds: u.assignedZoneIds ?? [],
  assignedCategories: u.assignedCategories ?? [],
});

function assertActive(u: UserRow) {
  if (u.isSuspendedUntil && u.isSuspendedUntil > new Date()) throw new ForbiddenError('Account suspended');
}

const randomSecret = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function issue(config: Config, u: UserRow, sessionId?: string, oldHash?: string): Promise<IssuedSession> {
  assertActive(u);
  const secret = randomSecret();
  const hash = await sha256Hex(secret);
  if (sessionId && oldHash) {
    if (!(await repo.rotateSession(config.DB, sessionId, oldHash, hash))) throw await reuse(config, sessionId);
  } else {
    sessionId = crypto.randomUUID();
    await repo.createSession(config.DB, { id: sessionId, userId: u.id, refreshTokenHash: hash, expiresAt: new Date(Date.now() + REFRESH_TTL_S * 1000) });
  }
  const user = toSessionUser(u);
  return { accessToken: await signAccessToken(user, config), user, refreshToken: `${sessionId}.${secret}` };
}

/** A stale token for a live family means it was copied: kill the family. */
async function reuse(config: Config, sessionId: string) {
  await repo.revokeSession(config.DB, sessionId);
  logger.error('refresh token reuse; session revoked', { session_id: sessionId });
  return new UnauthorizedError('Session expired, sign in again');
}

/** Keyed lookup hash; a pre-HMAC row for the same address is re-keyed first so the account carries over. */
async function keyedEmailHash(config: Config, email: string): Promise<string> {
  const keyed = await emailHash(email, config.ESCROW_ENCRYPTION_KEY);
  await repo.upgradeEmailHash(config.DB, await sha256Hex(email.trim().toLowerCase()), keyed);
  return keyed;
}

export async function loginWithGoogle(config: Config, input: { idToken: string; turnstileToken?: string }, ip?: string) {
  if (!devBypass(config)) await verifyTurnstile(input.turnstileToken, config.TURNSTILE_SECRET_KEY, ip);
  const google = await verifyGoogleIdToken(input.idToken, config.GOOGLE_CLIENT_ID);
  const user = await repo.upsertUser(config.DB, {
    emailDomain: google.domain,
    emailHash: await keyedEmailHash(config, google.email),
    displayName: google.name ?? 'NITW Member',
    role: google.domain === 'student.nitw.ac.in' ? 'STUDENT' : 'FACULTY_STAFF',
  });
  return issue(config, user);
}

const DEV_SCOPE: Partial<Record<UserRole, Pick<AuthUser, 'assignedZoneIds' | 'assignedCategories'>>> = {
  RESOLVER: { assignedZoneIds: ['MHOST'], assignedCategories: ['WATER_SUPPLY', 'ELECTRICAL_LIGHTING'] },
};

/** Local role switcher. 404 unless development + DEV_AUTH_BYPASS, so it is invisible elsewhere. */
export async function devLogin(config: Config, role: UserRole) {
  if (!devBypass(config)) throw new NotFoundError('Route not found');
  const user = await repo.upsertUser(
    config.DB,
    {
      emailDomain: 'nitw.ac.in',
      emailHash: await keyedEmailHash(config, `dev-${role.toLowerCase()}@dev.invalid`),
      displayName: `Dev ${role.replace('_', ' ').toLowerCase()}`,
      role,
      assignedZoneIds: DEV_SCOPE[role]?.assignedZoneIds ?? [],
      assignedCategories: DEV_SCOPE[role]?.assignedCategories ?? [],
    },
    true,
  );
  return issue(config, user);
}

/** `<session id>.<secret>`; anything else is treated as no session. */
function parseRefresh(token: string | undefined) {
  const [sessionId, secret, extra] = token?.split('.') ?? [];
  return sessionId && secret && extra === undefined ? { sessionId, secret } : null;
}

export async function refreshSession(config: Config, token: string | undefined) {
  const parsed = parseRefresh(token);
  if (!parsed) throw new UnauthorizedError('No session');
  const { sessionId, secret } = parsed;
  const session = await repo.findSession(config.DB, sessionId);
  if (!session || session.revokedAt || session.expiresAt <= new Date()) throw new UnauthorizedError('Session expired, sign in again');
  const hash = await sha256Hex(secret);
  if (hash !== session.refreshTokenHash) throw await reuse(config, sessionId);
  const user = await repo.findUser(config.DB, session.userId);
  if (!user) throw new UnauthorizedError('Session expired, sign in again');
  return issue(config, user, sessionId, hash);
}

export async function logout(config: Config, token: string | undefined) {
  const parsed = parseRefresh(token);
  if (!parsed) return;
  const session = await repo.findSession(config.DB, parsed.sessionId);
  // Only the holder of the current token can end the session; anything else is ignored.
  if (session?.refreshTokenHash === (await sha256Hex(parsed.secret))) await repo.revokeSession(config.DB, parsed.sessionId);
}

export async function currentUser(config: Config, id: string): Promise<SessionUser> {
  const user = await repo.findUser(config.DB, id);
  if (!user) throw new UnauthorizedError();
  assertActive(user);
  return toSessionUser(user);
}

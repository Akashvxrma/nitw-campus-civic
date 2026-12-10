// Part 4 fixtures: extra accounts (dev-login gives one per role), filing issues, and raw issue rows.
import type { D1Database } from '@cloudflare/workers-types';
import type { UserRole } from '@nitw/shared';
import { signAccessToken } from '../shared/auth';
import { loadConfig } from '../shared/config';
import { testSecrets } from './env';
import { call, FILES, report, upload, type Env } from './report-helpers';

export const makeEnv = (db: D1Database, overrides: Record<string, unknown> = {}): Env => ({
  DB: db, ENVIRONMENT: 'development', ALLOWED_ORIGINS: 'http://localhost:5173', DEV_AUTH_BYPASS: 'true', PUBLIC_READ_ENABLED: 'true',
  ...testSecrets, ...overrides,
});

export type TestUser = { id: string; token: string; name: string };

/** A fresh account with a real access token, inserted directly (no Google round trip). */
export async function makeUser(env: Env, role: UserRole, scope: { zones?: string[]; categories?: string[] } = {}): Promise<TestUser> {
  const id = crypto.randomUUID();
  const name = `Test ${role.toLowerCase()} ${id.slice(0, 6)}`;
  const zones = scope.zones ?? [];
  const categories = scope.categories ?? [];
  await (env.DB as D1Database)
    .prepare('INSERT INTO users (id, email_domain, email_hash, display_name, role, assigned_zone_ids, assigned_categories, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, 'student.nitw.ac.in', crypto.randomUUID(), name, role, JSON.stringify(zones), JSON.stringify(categories), Date.now())
    .run();
  const token = await signAccessToken({ id, role, assignedZoneIds: zones, assignedCategories: categories }, loadConfig(env));
  return { id, token, name };
}

/** Files through the real API. Photo categories get a real BEFORE upload. */
export async function fileIssue(env: Env, user: TestUser, overrides: Record<string, unknown> = {}): Promise<string> {
  const body = report(overrides);
  if (body.category !== 'WIFI_NETWORK' && body.category !== 'CLASSROOM_LAB_AV' && !(overrides.media as unknown[] | undefined)?.length) {
    const { storageKey } = await upload(env, user.token, 'image/webp', FILES.webp);
    body.media = [{ storageKey, width: 800, height: 600 }] as never;
  }
  const res = await call(env, user.token, 'POST', '/api/issues', { json: body });
  if (res.status !== 201) throw new Error(`fileIssue ${res.status}: ${await res.text()}`);
  return ((await res.json()) as { publicId: string }).publicId;
}

export const row = <T>(db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args).first<T>();
export const issueRow = (db: D1Database, publicId: string) => row<IssueColumns>(db, 'SELECT * FROM issues WHERE public_id = ?', publicId);
type IssueColumns = {
  id: string; status: string; observation_count: number; verified_count: number; disputed_count: number; reopen_count: number;
  resolution_cycle: number; resolved_by_user_id: string | null; verified_at: number | null; chronic_reopen: number; pending_photo_proof: number;
  archive_reason: string | null; escalation_tier: number; sla_due_at: number | null; acknowledged_at: number | null; resolved_at: number | null;
};

export const patchStatus = (env: Env, token: string, publicId: string, json: Record<string, unknown>) =>
  call(env, token, 'PATCH', `/api/issues/${publicId}/status`, { json });
export const vote = (env: Env, token: string, publicId: string, json: Record<string, unknown>) =>
  call(env, token, 'POST', `/api/issues/${publicId}/verify`, { json });
export const observe = (env: Env, token: string, publicId: string, json: Record<string, unknown> = {}) =>
  call(env, token, 'POST', `/api/issues/${publicId}/observe`, { json });

let seq = 0;
/** A raw issue row for spatial fixtures, bypassing creation rules. Only columns without DB defaults are required. */
export async function insertIssueRow(db: D1Database, fields: { category: string; point: [number, number]; zone: string; snap: string; anchor?: string | null; floor?: number | null; status?: string; resolvedAt?: number | null; observations?: number; title?: string }) {
  const id = crypto.randomUUID();
  const publicId = `NITW-INFRA-${fields.zone}-${String(++seq).padStart(6, '0')}`;
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO issues (id, public_id, category, title, description, severity, status, zone_code, osm_anchor, snap_type, floor_level,
        latitude, longitude, observation_count, resolved_at, created_at, updated_at) VALUES (?, ?, ?, ?, '', 'medium', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, publicId, fields.category, fields.title ?? `Fixture ${seq}`, fields.status ?? 'Open', fields.zone, fields.anchor ?? null, fields.snap,
      fields.floor ?? null, fields.point[1], fields.point[0], fields.observations ?? 1, fields.resolvedAt ?? null, now, now)
    .run();
  return publicId;
}

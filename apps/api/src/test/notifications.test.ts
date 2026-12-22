// FR-25: preferences, batching, digest, inbox ownership and the pseudonymity guard.
import type { MyReports, NotificationList } from '@nitw/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deliverPending } from '../features/notifications/delivery';
import { logSender, type Outbound } from '../features/notifications/sender';
import { logger } from '../shared/logger';
import { issueRow, makeUser, observe, type TestUser } from './lifecycle-helpers';
import { all, noticesFor, resolve, setup, water, type World } from './part5-helpers';
import { call } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});
const sent: Outbound[] = [];
const send = vi.spyOn(logSender, 'send').mockImplementation(async (m) => void sent.push(m));

let world: World;
beforeAll(async () => {
  world = await setup();
});
beforeEach(() => void sent.splice(0));
afterAll(() => world.test.dispose());

const prefer = (user: TestUser, frequency: string) => call(world.env, user.token, 'PATCH', '/api/notifications/preferences', { json: { frequency } });
const inbox = async (user: TestUser) => (await (await call(world.env, user.token, 'GET', '/api/notifications')).json()) as NotificationList;
const mine = async (user: TestUser) => (await (await call(world.env, user.token, 'GET', '/api/my-reports')).json()) as MyReports;
const verifySends = () => sent.filter((m) => m.type === 'VERIFY_FIX');
async function watchers(publicId: string, count: number, json: Record<string, unknown> = {}) {
  const users = [];
  for (let i = 0; i < count; i++) {
    const user = await makeUser(world.env, 'STUDENT');
    expect((await observe(world.env, user.token, publicId, json)).status).toBe(201);
    users.push(user);
  }
  return users;
}

describe('preferences', () => {
  it('keeps an In-App Only user out of outbound delivery but fills their inbox', async () => {
    const { publicId, student } = await water(world);
    const [watcher] = await watchers(publicId, 1);
    expect((await prefer(student, 'IN_APP_ONLY')).status).toBe(200);
    await resolve(world, publicId);
    expect(verifySends().flatMap((m) => m.userIds)).toEqual([watcher!.id]);
    const list = await inbox(student);
    expect(list).toMatchObject({ unread: 1, frequency: 'IN_APP_ONLY' });
    expect(list.items[0]).toMatchObject({ type: 'VERIFY_FIX', publicId });
    expect((await prefer(student, 'HOURLY')).status).toBe(422);
  });

  it('holds a Daily Digest user back, then sends one summary exactly once', async () => {
    const { publicId, student } = await water(world);
    await prefer(student, 'DAILY_DIGEST');
    await resolve(world, publicId);
    expect(sent.flatMap((m) => m.userIds ?? [])).not.toContain(student.id);
    sent.splice(0);
    await deliverPending(world.config, 'DAILY_DIGEST');
    await deliverPending(world.config, 'DAILY_DIGEST');
    expect(sent.filter((m) => m.userIds?.includes(student.id))).toHaveLength(1);
  });

  it('retries a send that failed', async () => {
    const { publicId, student } = await water(world);
    send.mockRejectedValueOnce(new Error('relay down'));
    await resolve(world, publicId);
    sent.splice(0);
    await deliverPending(world.config);
    expect(sent.flatMap((m) => m.userIds ?? [])).toContain(student.id);
  });
});

describe('configured sender', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is used for request-path delivery, not the log stub', async () => {
    const mail = { ...world, env: { ...world.env, RESEND_API_KEY: 're_test', EMAIL_FROM: 'civic@nitw.ac.in' } };
    const { publicId } = await water(mail);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    sent.splice(0);
    await resolve(mail, publicId);
    expect(sent).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled(); // member-only notices carry no office address (R12)
    const { id } = (await issueRow(world.test.db, publicId))!;
    expect(await all(world.test.db, 'SELECT id FROM notifications WHERE issue_id = ? AND dispatched_at IS NULL', id)).toEqual([]);
  });
});

describe('mass outage batching', () => {
  it('sends one per recipient normally, and one broadcast above 50 observations', async () => {
    const small = await water(world);
    await watchers(small.publicId, 2);
    await resolve(world, small.publicId);
    expect(verifySends().map((m) => m.userIds!.length)).toEqual([1, 1, 1]);

    sent.splice(0);
    const big = await water(world, { title: 'Whole block dry' });
    await watchers(big.publicId, 2);
    await world.test.db.prepare('UPDATE issues SET observation_count = 51 WHERE public_id = ?').bind(big.publicId).run();
    await resolve(world, big.publicId);
    expect(verifySends().map((m) => m.userIds!.length)).toEqual([3]);
  });
});

describe('pseudonymity (0004)', () => {
  it('never creates a user-linked row for a pseudonymous reporter or observer', async () => {
    const { publicId, student } = await water(world, { isPseudonymous: true });
    const [ghost] = await watchers(publicId, 1, { isPseudonymous: true });
    const [named] = await watchers(publicId, 1);
    await resolve(world, publicId);
    const { id } = (await issueRow(world.test.db, publicId))!;
    const recipients = (await all<{ user_id: string }>(world.test.db, 'SELECT DISTINCT user_id FROM notifications WHERE issue_id = ?', id)).map((r) => r.user_id);
    expect(recipients).toContain(named!.id);
    expect(recipients).not.toContain(student.id);
    expect(recipients).not.toContain(ghost!.id);
    expect((await mine(student)).reported).toEqual([]);
    expect((await mine(ghost!)).watching).toEqual([]);
    expect((await mine(named!)).watching.map((i) => i.publicId)).toEqual([publicId]);
  });

  it('still alerts a scoped resolver who filed anonymously, like every other resolver', async () => {
    const twin = await makeUser(world.env, 'RESOLVER', { zones: ['MHOST'], categories: ['WATER_SUPPLY'] });
    const { fileIssue } = await import('./lifecycle-helpers');
    await fileIssue(world.env, twin, { category: 'WATER_SUPPLY', isPseudonymous: true });
    expect((await noticesFor(world, twin.id)).map((n) => n.type)).toEqual(['ASSIGNED']);
  });
});

describe('inbox and my-reports', () => {
  it('alerts only scoped resolvers to a new issue', async () => {
    const outsider = await makeUser(world.env, 'RESOLVER', { zones: ['ACAD'], categories: ['WATER_SUPPLY'] });
    await water(world, { title: 'Fresh leak' });
    expect((await noticesFor(world, world.resolver.id)).some((n) => n.title === 'New in your queue: Fresh leak')).toBe(true);
    expect(await noticesFor(world, outsider.id)).toEqual([]);
  });

  it('marks only your own notification read', async () => {
    const { publicId, student } = await water(world);
    await resolve(world, publicId);
    const [item] = (await inbox(student)).items;
    const other = await makeUser(world.env, 'STUDENT');
    expect((await call(world.env, other.token, 'PATCH', `/api/notifications/${item!.id}/read`)).status).toBe(404);
    expect((await call(world.env, student.token, 'PATCH', `/api/notifications/${item!.id}/read`)).status).toBe(200);
    expect((await inbox(student)).unread).toBe(0);
    expect((await mine(student)).reported.map((i) => i.publicId)).toEqual([publicId]);
    expect((await call(world.env, null, 'GET', '/api/my-reports')).status).toBe(401);
  });
});

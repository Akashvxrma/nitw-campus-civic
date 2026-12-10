// Part 6 fixtures on top of part5-helpers: a second moderator and the moderation calls.
import type { IssueDetail } from '@nitw/shared';
import { makeUser, observe, type TestUser } from './lifecycle-helpers';
import { call } from './report-helpers';
import { setup } from './part5-helpers';

export async function setup6() {
  const world = await setup();
  const admin = await makeUser(world.env, 'MODERATOR_ADMIN');
  const student = () => makeUser(world.env, 'STUDENT');
  return { ...world, admin, student };
}
export type World6 = Awaited<ReturnType<typeof setup6>>;

export const flag = (w: World6, user: TestUser, publicId: string, reason = 'SPAM', note = '') =>
  call(w.env, user.token, 'POST', `/api/issues/${publicId}/flag`, { json: { reason, note } });
export const moderate = (w: World6, token: string, publicId: string, json: Record<string, unknown>) =>
  call(w.env, token, 'POST', `/api/admin/issues/${publicId}/moderate`, { json });
export const merge = (w: World6, token: string, sourcePublicId: string, targetPublicId: string, extra: Record<string, unknown> = {}) =>
  call(w.env, token, 'POST', '/api/admin/issues/merge', { json: { sourcePublicId, targetPublicId, ...extra } });
export const detail = async (w: World6, publicId: string, token: string | null = null) =>
  (await (await call(w.env, token, 'GET', `/api/issues/${publicId}`)).json()) as IssueDetail;
export const corroborate = (w: World6, user: TestUser, publicId: string, json: Record<string, unknown> = {}) => observe(w.env, user.token, publicId, json);

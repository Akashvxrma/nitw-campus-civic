// FR-25 inbox and preferences, plus /my-reports.
import { NotFoundError, type AuthUser, type MyIssue, type MyReports, type NotificationFrequency, type NotificationList } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { slaOf } from '../../shared/sla-view';
import * as repo from './repository';

const PAGE = 50;

export async function getInbox(config: Config, user: AuthUser): Promise<NotificationList> {
  const [rows, unread, frequency] = await Promise.all([
    repo.listNotifications(config.DB, user.id, PAGE),
    repo.countUnread(config.DB, user.id),
    repo.getFrequency(config.DB, user.id),
  ]);
  return {
    items: rows.map((r) => ({ ...r, readAt: r.readAt?.getTime() ?? null, createdAt: r.createdAt.getTime() })),
    unread,
    frequency: frequency ?? 'INSTANT',
  };
}

export async function readNotification(config: Config, user: AuthUser, id: string) {
  if (!(await repo.markRead(config.DB, user.id, id))) throw new NotFoundError('Notification not found');
  return { ok: true as const };
}

export async function updatePreferences(config: Config, user: AuthUser, frequency: NotificationFrequency) {
  await repo.setFrequency(config.DB, user.id, frequency);
  return { frequency };
}

type IssueRow = Awaited<ReturnType<typeof repo.findReported>>[number];
const toMine = (i: IssueRow): MyIssue => ({
  publicId: i.publicId, title: i.title, category: i.category, status: i.status, observationCount: i.observationCount,
  updatedAt: i.updatedAt.getTime(), sla: slaOf(i),
});
const visible = (i: IssueRow) => i.moderationState !== 'rejected';

export async function getMyReports(config: Config, user: AuthUser): Promise<MyReports> {
  const [reported, watching] = await Promise.all([repo.findReported(config.DB, user.id, PAGE), repo.findWatching(config.DB, user.id, PAGE)]);
  return { reported: reported.filter(visible).map(toMine), watching: watching.filter(visible).map(toMine) };
}

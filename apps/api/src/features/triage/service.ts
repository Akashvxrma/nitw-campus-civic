// FR-26: the scoped queue, ordered by priority, and batch intake.
import {
  ForbiddenError, NotFoundError, priorityScore,
  type AuthUser, type BulkAcknowledgeResult, type PublicIdZoneCode, type TriageItem, type TriageList, type TriageQuery,
} from '@nitw/shared';
import type { Config } from '../../shared/config';
import type { HistoryRow } from '../../shared/db/guarded';
import { canManage } from '../../shared/issue-policy';
import { slaOf } from '../../shared/sla-view';
import { findDisplayName } from '../issues/create-repository';
import { locationNameOf } from '../issues/service';
import { deliverPending } from '../notifications/delivery';
import * as repo from './repository';

const PAGE = 100;

/** Moderators see everything; a resolver sees exactly (assigned zones) x (assigned categories). */
function scopeOf(user: AuthUser): repo.Scope {
  if (user.role === 'MODERATOR_ADMIN') return { zones: null, categories: null };
  return { zones: user.assignedZoneIds, categories: user.assignedCategories };
}

export async function getQueue(config: Config, user: AuthUser, query: TriageQuery): Promise<TriageList> {
  const rows = await repo.findQueue(config.DB, scopeOf(user), query);
  const now = Date.now();
  const items: TriageItem[] = rows.map(({ issue, asset }) => {
    const sla = slaOf(issue, now);
    return {
      publicId: issue.publicId, title: issue.title, category: issue.category, severity: issue.severity, status: issue.status,
      zoneCode: issue.zoneCode as PublicIdZoneCode, locationName: locationNameOf(asset), floorLevel: issue.floorLevel, roomLabel: issue.roomLabel,
      observationCount: issue.observationCount, createdAt: issue.createdAt.getTime(), externalTicketRef: issue.externalTicketRef,
      waitingPartsEta: sla?.pausedUntil ? (issue.waitingPartsEta?.getTime() ?? null) : null,
      chronicReopen: issue.chronicReopen, priorityScore: priorityScore(issue.severity, issue.observationCount, sla),
      escalationTier: issue.escalationTier, sla,
    };
  });
  const matching = query.overdue === 'true' ? items.filter((i) => i.sla?.state === 'OVERDUE' && !i.sla.pausedUntil) : items;
  // Scored in code, so every in-scope row is ranked before the page is cut. Oldest first on ties.
  matching.sort((a, b) => b.priorityScore - a.priorityScore || a.createdAt - b.createdAt);
  return { items: matching.slice(0, PAGE), total: matching.length };
}

/** All or nothing on authorisation: one out-of-scope id refuses the whole request. */
export async function bulkAcknowledge(config: Config, user: AuthUser, publicIds: string[]): Promise<BulkAcknowledgeResult> {
  const wanted = [...new Set(publicIds)];
  const found = await repo.findByPublicIds(config.DB, wanted);
  if (found.length !== wanted.length) throw new NotFoundError('One or more issues were not found');
  if (!found.every((issue) => canManage(issue, user))) throw new ForbiddenError('Outside your assigned zone or category');

  const open = found.filter((i) => i.status === 'Open' && !i.mergedIntoIssueId);
  const label = (await findDisplayName(config.DB, user.id)) ?? 'Campus staff';
  const now = Date.now();
  const histories: HistoryRow[] = open.map((issue) => ({
    id: crypto.randomUUID(), issue_id: issue.id, event_type: 'STATUS_CHANGE', from_status: 'Open', to_status: 'Acknowledged',
    note: null, actor_role: user.role, actor_label: label, created_at: now,
  }));
  const applied = histories.length ? await repo.acknowledgeAll(config.DB, histories) : [];
  await deliverPending(config);
  const acknowledged = open.filter((_, i) => applied[i]).map((i) => i.publicId);
  return { acknowledged, skipped: wanted.filter((id) => !acknowledged.includes(id)) };
}

// FR-26 ticket linking and "Wrong Department / Wrong Zone" transfer; FR-24 WAITING_PARTS pause.
import {
  ConflictError, DAY_MS, ForbiddenError, isClosed, SLA, ValidationError,
  type AuthUser, type ReassignInput, type TicketInput,
} from '@nitw/shared';
import type { Config } from '../../shared/config';
import type { HistoryRow } from '../../shared/db/guarded';
import { notifyStatement } from '../../shared/db/notify';
import { canManage } from '../../shared/issue-policy';
import { findDisplayName } from '../issues/create-repository';
import { loadIssue } from '../issues/detail-service';
import { deliverPending } from '../notifications/delivery';
import { guardedChange } from './repository';

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const STALE = 'The issue changed while you were editing it. Reload and try again.';

async function manageable(config: Config, user: AuthUser, publicId: string) {
  const { issue } = await loadIssue(config, publicId, user);
  if (!canManage(issue, user)) throw new ForbiddenError('Outside your assigned zone or category');
  if (issue.mergedIntoIssueId) throw new ConflictError('This issue was merged into another one');
  if (isClosed(issue.status)) throw new ConflictError(`A ${issue.status.toLowerCase()} issue cannot be changed here`);
  const label = (await findDisplayName(config.DB, user.id)) ?? 'Campus staff';
  const history = (eventType: string, note: string, move: Partial<HistoryRow> = {}): HistoryRow => ({
    id: crypto.randomUUID(), issue_id: issue.id, event_type: eventType, from_status: null, to_status: null,
    note, actor_role: user.role, actor_label: label, created_at: Date.now(), ...move,
  });
  return { issue, history };
}

/** Unchanged since it was read: same status, owner and pause. */
const unchanged = (i: { id: string; status: string; zoneCode: string; category: string; slaPauseTotalDays: number }) => ({
  sql: 'EXISTS (SELECT 1 FROM issues WHERE id = ? AND status = ? AND zone_code = ? AND category = ? AND sla_pause_total_days = ?)',
  params: [i.id, i.status, i.zoneCode, i.category, i.slaPauseTotalDays],
});

/** Stops the clock until the ETA, within what is left of the 14-day allowance. Throws before anything is written. */
function planPause(issue: Loaded['issue'], eta: number, now: number) {
  if (eta <= now) throw new ValidationError('The parts ETA must be in the future', [{ path: 'waitingParts.eta', message: 'Pick a later date' }]);
  // An earlier pause still running is replaced, so its unused days return to the allowance.
  const unused = Math.max((issue.slaPausedUntil?.getTime() ?? 0) - now, 0);
  const used = issue.slaPauseTotalDays - Math.floor(unused / DAY_MS);
  const days = Math.min(Math.ceil((eta - now) / DAY_MS), SLA.pauseCapDays - used);
  if (days <= 0) throw new ConflictError(`The ${SLA.pauseCapDays}-day waiting-parts extension is used up`);
  const until = Math.min(eta, now + days * DAY_MS);
  // Window start and due date move together: the new pause, less what the replaced one had not used.
  return { until, totalDays: used + days, shift: until - now - unused };
}

export async function updateTicket(config: Config, user: AuthUser, publicId: string, input: TicketInput) {
  const { issue, history } = await manageable(config, user, publicId);
  const now = Date.now();
  const parts = input.waitingParts && { ...input.waitingParts, ...planPause(issue, input.waitingParts.eta, now) };
  if (input.externalTicketRef) {
    const linked = history('TICKET_LINKED', `Linked external ticket ${input.externalTicketRef}`);
    const set = { sql: 'external_ticket_ref = ?, acknowledged_at = COALESCE(acknowledged_at, ?), updated_at = ?', params: [input.externalTicketRef, now, now] };
    if (!(await guardedChange(config.DB, linked, unchanged(issue), set))) throw new ConflictError(STALE);
  }
  if (parts) {
    const text = `WAITING_PARTS: parts expected ${day(parts.eta)}; SLA paused until ${day(parts.until)}${parts.note ? `. ${parts.note}` : ''}`;
    const applied = await guardedChange(
      config.DB,
      history('STATUS_CHANGE', text, { from_status: issue.status, to_status: 'Under review', created_at: now }),
      unchanged(issue),
      {
        sql: `status = 'Under review', sla_started_at = sla_started_at + ?, sla_due_at = sla_due_at + ?, sla_paused_until = ?, sla_pause_reason = 'WAITING_PARTS',
          waiting_parts_eta = ?, sla_pause_total_days = ?, acknowledged_at = COALESCE(acknowledged_at, ?), updated_at = ?`,
        params: [parts.shift, parts.shift, parts.until, parts.eta, parts.totalDays, now, now],
      },
      (guard) => [notifyStatement(config.DB, ['WATCHERS'], { issueId: issue.id, type: 'STATUS_CHANGE', title: `Waiting for parts: ${issue.title}`, body: text, now }, guard)],
    );
    if (!applied) throw new ConflictError(STALE);
  }
  await deliverPending(config);
  const { issue: after } = await loadIssue(config, publicId, user);
  return { status: after.status, externalTicketRef: after.externalTicketRef, slaPausedUntil: after.slaPausedUntil?.getTime() ?? null, slaDueAt: after.slaDueAt?.getTime() ?? null };
}

type Loaded = Awaited<ReturnType<typeof manageable>>;

/** The public ID, SLA clock, tier and history all stay with the issue; only its owner changes. */
export async function reassign(config: Config, user: AuthUser, publicId: string, input: ReassignInput) {
  const { issue, history } = await manageable(config, user, publicId);
  if (input.zoneCode === issue.zoneCode && input.category === issue.category) throw new ValidationError('Choose a different zone or category');
  const text = `Transferred (Wrong Department / Wrong Zone): ${issue.zoneCode}/${issue.category} to ${input.zoneCode}/${input.category}. ${input.note}`;
  const row = history('REASSIGNED', text);
  const applied = await guardedChange(
    config.DB,
    row,
    unchanged(issue),
    { sql: 'zone_code = ?, category = ?, updated_at = ?', params: [input.zoneCode, input.category, row.created_at] },
    (guard) => [notifyStatement(config.DB, ['RESOLVERS'], { issueId: issue.id, type: 'ASSIGNED', title: `Transferred to your queue: ${issue.title}`, body: text, now: row.created_at }, guard)],
  );
  if (!applied) throw new ConflictError(STALE);
  await deliverPending(config);
  return { publicId, zoneCode: input.zoneCode, category: input.category };
}

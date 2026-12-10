// FR-27: community flags, the review queue, and the three moderator decisions.
import {
  ConflictError, FLAG_LIMIT, ForbiddenError, type AuthUser, type FlagInput, type FlagReason, type FlagResult,
  type ModerateInput, type ModerationQueue, type PublicIdZoneCode,
} from '@nitw/shared';
import type { Config } from '../../shared/config';
import { isUniqueViolation, type HistoryRow } from '../../shared/db/guarded';
import { issueFlagHmac, scopedPseudonym } from '../../shared/escrow';
import { mediaUrl } from '../../shared/media-url';
import { consume } from '../../shared/rate-limit';
import { findDisplayName } from '../issues/create-repository';
import { loadIssue } from '../issues/detail-service';
import * as queue from './queue-repository';
import * as repo from './repository';

const history = (issueId: string, now: number, note: string, over: Partial<HistoryRow> = {}): HistoryRow => ({
  id: crypto.randomUUID(), issue_id: issueId, event_type: 'MODERATED', from_status: null, to_status: null,
  note, actor_role: null, actor_label: 'Community flags', created_at: now, ...over,
});

export async function flagIssue(config: Config, user: AuthUser, publicId: string, input: FlagInput): Promise<FlagResult> {
  const key = config.ESCROW_ENCRYPTION_KEY;
  await consume(config.DB, `flag:${await scopedPseudonym('quota', user.id, key)}`, FLAG_LIMIT);
  const { issue } = await loadIssue(config, publicId, user);
  const now = Date.now();
  const flag = { id: crypto.randomUUID(), issue_id: issue.id, reporter_hmac: await issueFlagHmac(user.id, issue.id, key), reason: input.reason, note: input.note || null, created_at: now };
  try {
    const applied = await repo.insertFlag(config.DB, flag, history(issue.id, now, 'Media hidden pending moderator review'));
    if (!applied) throw new ConflictError('This issue is no longer open to flags');
  } catch (error) {
    if (isUniqueViolation(error, 'issue_flags.reporter_hmac')) throw new ConflictError('You have already flagged this issue');
    throw error;
  }
  return { moderationState: await queue.findState(config.DB, issue.id) };
}

export async function getQueue(config: Config, user: AuthUser): Promise<ModerationQueue> {
  const rows = await queue.findQueue(config.DB, 50);
  const ids = rows.map((r) => r.id);
  const [flags, evidence, overrides] = await Promise.all([
    ids.length ? queue.findOpenFlags(config.DB, ids) : [],
    ids.length ? queue.findEvidenceFor(config.DB, ids) : [],
    queue.findPendingOverrides(config.DB),
  ]);
  const items = await Promise.all(
    rows.map(async ({ id, zoneCode, ...row }) => {
      const mine = flags.filter((f) => f.issueId === id);
      const reasons: Partial<Record<FlagReason, number>> = {};
      for (const f of mine) reasons[f.reason] = (reasons[f.reason] ?? 0) + 1;
      const media = evidence.filter((e) => e.issueId === id);
      return {
        ...row, zoneCode: zoneCode as PublicIdZoneCode, reasons, notes: mine.flatMap((f) => (f.note ? [f.note] : [])),
        evidence: await Promise.all(media.map(async (e) => ({ url: await mediaUrl(config, e.storageKey), mediaType: e.mediaType, phase: e.phase }))),
      };
    }),
  );
  return {
    items,
    overrides: overrides.map(({ requestedById, requestedAt, ...o }) => ({ ...o, requestedAt: requestedAt.getTime(), canApprove: requestedById !== user.id })),
  };
}

export async function moderate(config: Config, user: AuthUser, publicId: string, input: ModerateInput) {
  const { issue } = await loadIssue(config, publicId, user);
  const now = Date.now();
  const action: repo.ActionRow = {
    id: crypto.randomUUID(), issue_id: issue.id, moderator_user_id: user.id, action: input.action,
    reason_code: input.action === 'reject' ? input.reasonCode : null, note: input.note || null, created_at: now,
  };

  if (input.action === 'suspend') {
    // Identity escrow is deliberately not opened here: unmasking has its own dual-custody rule.
    if (!issue.creatorUserId) throw new ConflictError('This report is anonymous, so its author cannot be suspended from here');
    if (issue.creatorUserId === user.id || (await queue.findRole(config.DB, issue.creatorUserId)) === 'MODERATOR_ADMIN') {
      throw new ForbiddenError('Moderators cannot be suspended');
    }
    await repo.suspendUser(config.DB, issue.creatorUserId, now + input.days * 86_400_000, action);
    return { publicId, moderationState: issue.moderationState };
  }

  const actor = { actor_role: user.role, actor_label: (await findDisplayName(config.DB, user.id)) ?? 'Moderator' };
  const applied =
    input.action === 'restore'
      ? await repo.restoreIssue(config.DB, history(issue.id, now, 'Restored after moderator review', actor), action)
      : await repo.rejectIssue(
          config.DB,
          history(issue.id, now, [`Rejected. Reason: ${input.reasonCode}`, input.note].filter(Boolean).join('. '), { ...actor, from_status: issue.status, to_status: 'Archived' }),
          action,
        );
  if (!applied) throw new ConflictError(input.action === 'restore' ? 'There is nothing to restore here' : 'This issue was already rejected or merged');
  return { publicId, moderationState: await queue.findState(config.DB, issue.id) };
}

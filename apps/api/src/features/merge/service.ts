// FR-13 canonical merge: the rules. The batch re-checks them, so a lost race writes nothing.
import { ConflictError, type AuthUser, type MergeInput, type MergeResult } from '@nitw/shared';
import type { Config } from '../../shared/config';
import type { HistoryRow } from '../../shared/db/guarded';
import { findDisplayName } from '../issues/create-repository';
import { loadIssue } from '../issues/detail-service';
import { deliverPending } from '../notifications/delivery';
import { observationCount } from '../observations/repository';
import { applyMerge } from './repository';

export async function mergeIssues(config: Config, user: AuthUser, input: MergeInput): Promise<MergeResult> {
  const { sourcePublicId: from, targetPublicId: into } = input;
  const [{ issue: source }, { issue: target }] = await Promise.all([loadIssue(config, from, user), loadIssue(config, into, user)]);
  if (target.mergedIntoIssueId === source.id) throw new ConflictError(`Circular merge: ${into} was already merged into ${from}`);
  if (source.mergedIntoIssueId) throw new ConflictError(`${from} is already merged`);
  if (target.mergedIntoIssueId) throw new ConflictError(`${into} was itself merged; pick its canonical issue`);
  if (target.status === 'Archived' || target.moderationState === 'rejected') throw new ConflictError(`${into} is archived and cannot receive a merge`);
  if (source.moderationState !== 'published') throw new ConflictError(`Review the flags on ${from} before merging it`);
  if (source.zoneCode !== target.zoneCode && !input.confirmCrossZone) {
    throw new ConflictError(`Cross-zone merge (${source.zoneCode} into ${target.zoneCode}) needs explicit confirmation`, { crossZone: true });
  }

  const now = Date.now();
  const actor = (await findDisplayName(config.DB, user.id)) ?? 'Moderator';
  const history = (issueId: string, note: string, fromStatus: HistoryRow['from_status'], toStatus: HistoryRow['to_status']): HistoryRow => ({
    id: crypto.randomUUID(), issue_id: issueId, event_type: 'MERGED', from_status: fromStatus, to_status: toStatus,
    note, actor_role: user.role, actor_label: actor, created_at: now,
  });
  const applied = await applyMerge(config.DB, {
    sourceId: source.id,
    targetId: target.id,
    sourceHistory: history(source.id, [`Merged into ${into}`, input.note].filter(Boolean).join('. '), source.status, 'Archived'),
    targetHistory: history(target.id, `${from} merged into this issue`, null, null),
    action: { id: crypto.randomUUID(), issue_id: source.id, moderator_user_id: user.id, action: 'merge', reason_code: 'DUPLICATE', note: `Into ${into}`, created_at: now },
    notice: { title: `Merged: ${source.title}`, body: `${from} was merged into ${into}. Follow that issue for updates.` },
  });
  if (!applied) throw new ConflictError('One of the issues changed while you were merging. Reload and try again.');
  await deliverPending(config);
  return { sourcePublicId: from, targetPublicId: into, observationCount: await observationCount(config.DB, target.id) };
}

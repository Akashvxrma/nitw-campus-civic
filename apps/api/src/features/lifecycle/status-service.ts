// FR-14 transitions and the FR-15 AFTER-photo gate. Every accepted move writes an append-only history row.
import {
  canTransition, ConflictError, ForbiddenError, NOTE_PROOF_CATEGORIES, RESOLUTION_NOTE_MIN, ValidationError, VERIFY,
  type AuthUser, type Category, type StatusChangeInput, type StatusChangeResult,
} from '@nitw/shared';
import type { Config } from '../../shared/config';
import type { HistoryRow } from '../../shared/db/guarded';
import { canManage } from '../../shared/issue-policy';
import { evidencePath } from '../../shared/media-url';
import { findDisplayName } from '../issues/create-repository';
import { loadIssue } from '../issues/detail-service';
import { checkEvidence, type CheckedFile } from '../issues/evidence';
import { deliverPending } from '../notifications/delivery';
import { reopenAlerts, statusAlerts } from './alerts';
import { findOverride, requestOverride } from './override-repository';
import { applyTransition, type Approval, type TransitionKind } from './repository';

const field = (path: string, message: string) => [{ path, message }];

/** Which proof a resolution has, or a 422 naming what is missing. An override needs a note, flags the issue and takes two moderators. */
function resolutionProof(category: Category, input: StatusChangeInput, user: AuthUser, photos: CheckedFile[]) {
  const noted = input.note.length >= RESOLUTION_NOTE_MIN;
  const noteProof = NOTE_PROOF_CATEGORIES.includes(category);
  if (photos.length) return { pendingPhotoProof: false };
  if (noteProof && noted) return { pendingPhotoProof: false };
  if (input.emergencyOverride && user.role === 'MODERATOR_ADMIN' && noted) return { pendingPhotoProof: true };
  const message = noteProof
    ? `Add an AFTER photo or a resolution note of at least ${RESOLUTION_NOTE_MIN} characters`
    : 'Upload at least one AFTER photo before marking this resolved';
  throw new ValidationError(message, field('afterMedia', 'AFTER photo required'));
}

export async function changeStatus(config: Config, user: AuthUser, publicId: string, input: StatusChangeInput): Promise<StatusChangeResult> {
  const { issue } = await loadIssue(config, publicId, user);
  if (!canManage(issue, user)) throw new ForbiddenError('Outside your assigned zone or category');
  if (input.emergencyOverride && user.role !== 'MODERATOR_ADMIN') throw new ForbiddenError('Only moderators can override photo proof');
  if (issue.mergedIntoIssueId) throw new ConflictError('This issue was merged into another one');
  const { status: from } = issue;
  const { to, note } = input;
  if (!canTransition(from, to)) throw new ConflictError(`An issue cannot move from ${from} to ${to}`);
  if (to === 'Archived' && !input.archiveReason) throw new ValidationError('Archiving needs a reason code', field('archiveReason', 'Required'));
  if (from === 'Open' && to === 'Resolved' && !(input.instantFix && note.length >= RESOLUTION_NOTE_MIN)) {
    throw new ValidationError(`Resolving straight from Open needs an instant-fix note of at least ${RESOLUTION_NOTE_MIN} characters`, field('note', 'Instant-fix note required'));
  }
  if (to !== 'Resolved' && input.afterMedia.length) throw new ValidationError('AFTER photos belong to a resolution', field('afterMedia', 'Only when resolving'));

  const now = Date.now();
  const label = (await findDisplayName(config.DB, user.id)) ?? 'Campus staff';
  const history = (eventType: string, text: string | null, overrides: Partial<HistoryRow> = {}): HistoryRow => ({
    id: crypto.randomUUID(), issue_id: issue.id, event_type: eventType, from_status: from, to_status: to,
    note: text, actor_role: user.role, actor_label: label, created_at: now, ...overrides,
  });

  const unchanged: StatusChangeResult = { status: from, resolutionCycle: issue.resolutionCycle, pendingPhotoProof: false, overrideRequested: false };
  let change: TransitionKind = { kind: 'plain', to };
  let historyNote = note || null;
  const reopen = to === 'Reopened' ? await reopenAlerts(config, issue, now) : null;
  if (to === 'Resolved') {
    const photos = await checkEvidence(config, user.id, input.afterMedia, 'AFTER', { photosOnly: true });
    const { pendingPhotoProof } = resolutionProof(issue.category, input, user, photos);
    let override: Approval | undefined;
    if (pendingPhotoProof) {
      const pending = await findOverride(config.DB, issue.id, issue.resolutionCycle);
      if (!pending) {
        const requested = history('MODERATED', 'Emergency override requested: a second moderator must approve', { from_status: null, to_status: null });
        await requestOverride(config.DB, { id: crypto.randomUUID(), cycle: issue.resolutionCycle, userId: user.id, note }, from, requested);
        return { ...unchanged, overrideRequested: true };
      }
      if (pending.requestedBy === user.id) throw new ConflictError('A second moderator must approve your override request');
      override = { id: pending.id, approverId: user.id };
      historyNote = `Pending photo proof (override requested by ${pending.requesterName}, approved by ${label}). ${note}`;
    }
    const reportId = crypto.randomUUID();
    const body = [note, input.resolutionRef && `Ref: ${input.resolutionRef}`].filter(Boolean).join('\n') || null;
    change = {
      kind: 'resolve', resolverId: user.id, pendingPhotoProof, override,
      report: { id: reportId, issue_id: issue.id, author_user_id: user.id, is_pseudonymous: false, author_label: label, kind: 'resolution_note', body, severity_vote: null, reporter_hmac: null, created_at: now },
      evidence: photos.map((f) => ({
        id: crypto.randomUUID(), issue_id: issue.id, report_id: reportId, storage_key: f.storageKey, public_url: evidencePath(f.storageKey), media_type: f.mediaType,
        phase: 'AFTER', bytes: f.bytes, width: f.width ?? null, height: f.height ?? null, redacted_client_side: true, created_at: now,
      })),
    };
  } else if (to === 'Archived') {
    change = { kind: 'archive', reason: input.archiveReason! };
    historyNote = [`Reason: ${input.archiveReason}`, note].filter(Boolean).join('. ');
  } else if (to === 'Reopened') {
    change = {
      kind: 'reopen', slaDueAt: now + VERIFY.reopenSlaHours * 3600_000,
      escalation: history('ESCALATED', `CHRONIC_REOPEN: reopened ${VERIFY.chronicAt}+ times, escalated to Tier 3`, { from_status: null, to_status: null }),
    };
  }

  const applied = await applyTransition(config.DB, history(to === 'Reopened' ? 'REOPENED' : 'STATUS_CHANGE', historyNote), issue.resolutionCycle, change, reopen?.alerts ?? statusAlerts(config, issue, to, now));
  if (!applied) throw new ConflictError('The issue changed while you were editing it. Reload and try again.');
  await reopen?.send();
  await deliverPending(config);
  const after = await loadIssue(config, publicId, user);
  return { status: after.issue.status, resolutionCycle: after.issue.resolutionCycle, pendingPhotoProof: after.issue.pendingPhotoProof, overrideRequested: false };
}

// FR-16: community fix verification, the Verified Resolved milestone and the automatic reopen.
import { ANONYMOUS_AUTHOR, ConflictError, VERIFY, type AuthUser, type VerifyInput, type VerifyResult } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { isUniqueViolation, type HistoryRow } from '../../shared/db/guarded';
import { reporterHmac } from '../../shared/escrow';
import { isCreator, verifyDenial } from '../../shared/issue-policy';
import { findDisplayName } from '../issues/create-repository';
import { loadIssue } from '../issues/detail-service';
import { deliverPending } from '../notifications/delivery';
import { reopenAlerts } from './alerts';
import { applyVote } from './repository';

const SYSTEM_ACTOR = 'Community verification';

export async function verifyFix(config: Config, user: AuthUser, publicId: string, input: VerifyInput): Promise<VerifyResult> {
  const { issue } = await loadIssue(config, publicId, user);
  const denial = verifyDenial(issue, user);
  if (denial) throw denial;

  const now = Date.now();
  const cycle = issue.resolutionCycle;
  const system = (eventType: string, note: string, toStatus: HistoryRow['to_status'] = null): HistoryRow => ({
    id: crypto.randomUUID(), issue_id: issue.id, event_type: eventType, from_status: toStatus ? 'Resolved' : null, to_status: toStatus,
    note, actor_role: null, actor_label: SYSTEM_ACTOR, created_at: now,
  });
  const anonymous = input.isPseudonymous;
  const label = anonymous ? ANONYMOUS_AUTHOR : ((await findDisplayName(config.DB, user.id)) ?? 'Campus Member');
  const broken = input.verdict === 'STILL_BROKEN';
  const reopen = broken ? await reopenAlerts(config, issue, now) : null;

  try {
    const applied = await applyVote(config.DB, {
      // The note lives only in issue_reports (pseudonymous when asked); the ballot keeps no comment.
      vote: { id: crypto.randomUUID(), issue_id: issue.id, resolution_cycle: cycle, user_id: user.id, verdict: input.verdict, comment: null, evidence_media_id: null, created_at: now },
      isCreator: isCreator(issue, user.id, await reporterHmac(user.id, config.ESCROW_ENCRYPTION_KEY)),
      verified: broken ? undefined : system('VERIFIED', `Verified Resolved by the community (cycle ${cycle})`),
      dispute: reopen
        ? {
            alerts: reopen.alerts,
            report: {
              id: crypto.randomUUID(), issue_id: issue.id, author_user_id: anonymous ? null : user.id, is_pseudonymous: anonymous, author_label: label,
              kind: 'dispute_note', body: input.note, severity_vote: null, reporter_hmac: null, created_at: now,
            },
            reopened: system(
              'REOPENED',
              `Auto-reopened: ${VERIFY.disputedAt} community members reported it still broken within ${VERIFY.disputeWindowDays} days. SLA reset to ${VERIFY.reopenSlaHours} h; Tier 2 alerted.`,
              'Reopened',
            ),
            escalation: system('ESCALATED', `CHRONIC_REOPEN: reopened ${VERIFY.chronicAt}+ times, escalated to Tier 3`),
            slaDueAt: now + VERIFY.reopenSlaHours * 3600_000,
          }
        : undefined,
    });
    if (!applied) throw new ConflictError('This issue is no longer awaiting verification');
  } catch (error) {
    if (isUniqueViolation(error, 'verifications.user_id')) throw new ConflictError('You have already voted on this fix');
    throw error;
  }

  const { issue: after } = await loadIssue(config, publicId, user);
  const reopened = after.status === 'Reopened' && after.resolutionCycle === cycle + 1;
  if (reopened) {
    await reopen?.send();
    await deliverPending(config);
  }
  return {
    status: after.status,
    verifiedCount: after.verifiedCount,
    disputedCount: after.disputedCount,
    verifiedResolved: after.status === 'Resolved' && after.verifiedAt !== null,
    reopened,
    chronicReopen: after.chronicReopen,
  };
}

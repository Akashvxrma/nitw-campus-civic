// FR-12 "I saw it too": one corroboration per person per issue, never by the reporter or an assignee.
import { ANONYMOUS_AUTHOR, ConflictError, OBSERVE_LIMIT, type AuthUser, type ObserveInput, type ObserveResult } from '@nitw/shared';
import { devBypass, type Config } from '../../shared/config';
import { isUniqueViolation } from '../../shared/db/guarded';
import { issueVoterHmac, reporterHmac, scopedPseudonym } from '../../shared/escrow';
import { isCreator, observeDenial } from '../../shared/issue-policy';
import { evidencePath } from '../../shared/media-url';
import { consume } from '../../shared/rate-limit';
import { verifyTurnstile } from '../../shared/turnstile';
import { findDisplayName } from '../issues/create-repository';
import { hasCorroborated, loadIssue } from '../issues/detail-service';
import { checkEvidence } from '../issues/evidence';
import * as repo from './repository';

export async function observeIssue(config: Config, user: AuthUser, publicId: string, input: ObserveInput, ip?: string): Promise<ObserveResult> {
  if (!devBypass(config)) await verifyTurnstile(input.turnstileToken, config.TURNSTILE_SECRET_KEY, ip);
  const key = config.ESCROW_ENCRYPTION_KEY;
  // Keyed quota pseudonym, so rate-limit rows cannot be joined to reports.
  await consume(config.DB, `observe:${await scopedPseudonym('quota', user.id, key)}`, OBSERVE_LIMIT);

  const { issue } = await loadIssue(config, publicId, user);
  const denial = observeDenial(issue, user, isCreator(issue, user.id, await reporterHmac(user.id, key)));
  if (denial) throw denial;
  if (await hasCorroborated(config, issue.id, user.id)) throw new ConflictError('You have already confirmed this issue');
  const files = await checkEvidence(config, user.id, input.media, 'OBSERVATION', { max: 1 });

  const anonymous = input.isPseudonymous;
  const label = anonymous ? ANONYMOUS_AUTHOR : ((await findDisplayName(config.DB, user.id)) ?? 'Campus Member');
  const now = Date.now();
  const reportId = crypto.randomUUID();
  try {
    const applied = await repo.insertObservation(config.DB, {
      report: {
        id: reportId, issue_id: issue.id, author_user_id: anonymous ? null : user.id, is_pseudonymous: anonymous, author_label: label,
        kind: 'observation', body: input.note || null, severity_vote: input.severityVote ?? null,
        reporter_hmac: await issueVoterHmac(user.id, issue.id, key), created_at: now,
      },
      evidence: files.map((f) => ({
        id: crypto.randomUUID(), issue_id: issue.id, report_id: reportId, storage_key: f.storageKey, public_url: evidencePath(f.storageKey),
        media_type: f.mediaType, phase: 'OBSERVATION', bytes: f.bytes, width: f.width ?? null, height: f.height ?? null,
        redacted_client_side: f.mediaType.startsWith('image/'), created_at: now,
      })),
      history: {
        id: crypto.randomUUID(), issue_id: issue.id, event_type: 'OBSERVED', from_status: null, to_status: null,
        note: 'Confirmed: I saw it too', actor_role: anonymous ? null : user.role, actor_label: label, created_at: now,
      },
    });
    if (!applied) throw new ConflictError('This issue is no longer taking observations');
  } catch (error) {
    if (isUniqueViolation(error, 'issue_reports.reporter_hmac')) throw new ConflictError('You have already confirmed this issue');
    throw error;
  }
  return { observationCount: await repo.observationCount(config.DB, issue.id) };
}

// FR-25 status alerts and the FR-16 reopen escalation (audit R4). Everything returned here joins the
// transition's own guarded batch, so an alert exists exactly when the change it describes does.
import { VERIFY, type IssueStatus } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { findContact } from '../../shared/db/contacts';
import { escalationLogStatement, notifyStatement, type Audience } from '../../shared/db/notify';
import { logger } from '../../shared/logger';
import { logSender } from '../notifications/sender';
import type { Alerts } from './repository';

type Subject = { id: string; publicId: string; title: string; zoneCode: string; category: string; reopenCount: number };

export function statusAlerts(config: Config, issue: Subject, to: IssueStatus, now: number): Alerts {
  const resolved = to === 'Resolved';
  return (guard) => [
    notifyStatement(config.DB, ['WATCHERS'], {
      issueId: issue.id,
      type: resolved ? 'VERIFY_FIX' : 'STATUS_CHANGE',
      title: resolved ? `Verify fix: ${issue.title}` : `${to}: ${issue.title}`,
      body: resolved ? `${issue.publicId} is marked resolved. Check it and tap Verify fix or Still broken.` : `${issue.publicId} is now ${to}.`,
      now,
    }, guard),
  ];
}

/** Tier 2 is alerted on a reopen, Tier 3 from the third one. `send` goes out only after the batch lands. */
export async function reopenAlerts(config: Config, issue: Subject, now: number) {
  const chronic = issue.reopenCount + 1 >= VERIFY.chronicAt;
  const tier = chronic ? 3 : 2;
  const contact = await findContact(config.DB, issue.zoneCode, issue.category, tier);
  if (!contact) logger.error('no escalation contact for a reopened issue', { issue: issue.publicId, tier });
  const notice = {
    issueId: issue.id,
    type: chronic ? ('CHRONIC_REOPEN' as const) : ('REOPENED' as const),
    title: `${chronic ? 'Chronic reopen' : 'Reopened'}: ${issue.title}`,
    body: `${issue.publicId} was reopened; Tier ${tier} has been alerted.`,
    now,
  };
  const audiences: Audience[] = ['RESOLVERS', 'WATCHERS'];
  const alerts: Alerts = (guard) => [
    ...(contact ? [escalationLogStatement(config.DB, { issueId: issue.id, contactId: contact.id, tier, channel: logSender.channel, triggeredBy: 'AUTO_SLA', now }, guard)] : []),
    notifyStatement(config.DB, audiences, notice, guard),
  ];
  const send = async () => {
    if (!contact?.email) return;
    try {
      await logSender.send({ type: notice.type, title: notice.title, body: notice.body, officeEmails: [contact.email] });
    } catch (error) {
      logger.error('reopen alert send failed', { issue: issue.publicId, error: String(error) });
    }
  };
  return { alerts, send };
}

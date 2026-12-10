// FR-24 automated escalation: >=100% of the SLA window reaches Tier 2, >=150% reaches Tier 3.
import { SLA } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { findContact, mailable } from '../../shared/db/contacts';
import { logger } from '../../shared/logger';
import { deliverPending } from '../notifications/delivery';
import { logSender, type NotificationSender } from '../notifications/sender';
import { applyEscalation, findOwedEscalation, type Overdue } from './repository';

const MAX_PER_RUN = 200;
const TIERS = [2, 3] as const;

const owedTiers = (issue: Overdue, now: number) => {
  const window = Math.max(issue.sla_due_at - issue.started_at, 1);
  const share = (now - issue.started_at) / window;
  // A missed run still alerts Tier 2 before Tier 3.
  return TIERS.filter((tier) => tier > issue.escalation_tier && share >= SLA.escalateAt[tier]);
};

export async function runSlaSweep(config: Config, now = Date.now(), sender: NotificationSender = logSender) {
  const digests = new Map<string, { email: string; tier: number; lines: string[] }>();
  let escalated = 0;
  for (const issue of await findOwedEscalation(config.DB, now, MAX_PER_RUN)) {
    for (const tier of owedTiers(issue, now)) {
      const contact = await findContact(config.DB, issue.zone_code, issue.category, tier);
      if (!contact) logger.error('no escalation contact; tier raised without an office alert', { issue: issue.public_id, tier });
      const applied = await applyEscalation(config.DB, {
        tier,
        contactId: contact?.id ?? null,
        channel: sender.channel,
        history: {
          id: crypto.randomUUID(), issue_id: issue.id, event_type: 'ESCALATED', from_status: null, to_status: null,
          note: `SLA ${SLA.escalateAt[tier] * 100}% elapsed: escalated to Tier ${tier}${contact ? ` (${contact.roleTitle})` : ''}`,
          actor_role: null, actor_label: 'SLA monitor', created_at: now,
        },
        notice: { issueId: issue.id, type: 'SLA_ESCALATED', title: `Tier ${tier} escalation: ${issue.title}`, body: `${issue.public_id} is past its service deadline.`, now },
      });
      if (!applied) continue;
      escalated++;
      const email = mailable(contact);
      if (!contact || !email) continue;
      const digest = digests.get(contact.id) ?? { email, tier: contact.tier, lines: [] };
      digest.lines.push(`${issue.public_id} (Tier ${tier}): ${issue.title}`);
      digests.set(contact.id, digest);
    }
  }
  // One message per office, however many of its issues slipped in this run.
  for (const { email, tier, lines } of digests.values()) {
    try {
      await sender.send({ type: 'SLA_ESCALATED', title: `${lines.length} overdue campus issue(s)`, body: lines.join('\n'), officeEmails: [email] });
    } catch (error) {
      logger.error('escalation digest failed', { tier, error: String(error) });
    }
  }
  await deliverPending(config, 'INSTANT', sender);
  logger.info('sla sweep complete', { escalated });
  return { escalated };
}

// Manual "escalate" tap: records that someone contacted a rung of the ladder. It changes no tier and stores no user.
import { ConflictError, isClosed, NotFoundError, type AuthUser, type EscalateInput } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { findContact, toPublicContact } from '../../shared/db/contacts';
import { escalationLogStatement } from '../../shared/db/notify';
import { scopedPseudonym } from '../../shared/escrow';
import { consume } from '../../shared/rate-limit';
import { loadIssue } from '../issues/detail-service';

export const ESCALATE_LIMIT = { limit: 10, windowS: 3600 };

export async function escalateManually(config: Config, user: AuthUser, publicId: string, input: EscalateInput) {
  // Keyed quota pseudonym: a rate-limit row must not tie a user to an issue they care about.
  await consume(config.DB, `escalate:${await scopedPseudonym('quota', user.id, config.ESCROW_ENCRYPTION_KEY)}`, ESCALATE_LIMIT);
  const { issue } = await loadIssue(config, publicId, user);
  if (isClosed(issue.status) || issue.mergedIntoIssueId) throw new ConflictError('This issue is no longer open');
  const tier = input.tier ?? issue.escalationTier;
  const contact = await findContact(config.DB, issue.zoneCode, issue.category, tier);
  if (!contact) throw new NotFoundError(`No Tier ${tier} contact is listed for this zone yet`);
  await escalationLogStatement(config.DB, {
    issueId: issue.id, contactId: contact.id, tier, channel: input.channel, triggeredBy: 'USER_TAP', now: Date.now(),
  }).run();
  return { tier, contact: toPublicContact(contact) };
}

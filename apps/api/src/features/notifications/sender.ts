// Outbound (email / push) delivery behind one interface. Local development only logs: no SMTP, no credentials.
// Real email also needs recipient addresses, which this schema deliberately does not store (see audit.md).
import type { NotificationType } from '@nitw/shared';
import { logger } from '../../shared/logger';

export type Outbound = { type: NotificationType; title: string; body: string; userIds?: string[]; officeEmails?: string[] };

export interface NotificationSender {
  /** Recorded on escalation_logs.channel. */
  readonly channel: string;
  send(message: Outbound): Promise<void>;
}

export const logSender: NotificationSender = {
  channel: 'LOG_STUB',
  // Counts only: user ids and addresses stay out of the logs.
  send: async ({ type, userIds = [], officeEmails = [] }) =>
    logger.info('notification delivery (stub)', { type, users: userIds.length, offices: officeEmails.length }),
};

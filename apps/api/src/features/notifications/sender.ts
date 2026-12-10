// Outbound (email / push) delivery behind one interface. Without RESEND_API_KEY delivery only logs.
// Contact-only by design (R12): the schema stores no member addresses (only a keyed email hash), so people get
// in-app notifications and email goes solely to institute office addresses that a moderator has verified.
import type { NotificationType } from '@nitw/shared';
import { UnavailableError } from '@nitw/shared';
import type { Config } from '../../shared/config';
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

const RESEND_URL = 'https://api.resend.com/emails';
const SEND_TIMEOUT_MS = 10_000;
const MAX_RECIPIENTS = 50; // Resend's per-message limit

export function resendSender(apiKey: string, from: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): NotificationSender {
  return {
    channel: 'EMAIL_RESEND',
    async send({ type, title, body, officeEmails = [] }) {
      const to = [...new Set(officeEmails)].slice(0, MAX_RECIPIENTS);
      if (to.length === 0) return; // member-only messages stay in the in-app inbox
      const res = await fetchImpl(RESEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, subject: `[NITW Civic] ${title}`, text: body }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      // Status only: the response body could echo addresses. The caller releases the rows for the next run.
      if (!res.ok) throw new UnavailableError(`Email provider answered ${res.status}`);
      logger.info('notification delivered', { type, channel: 'EMAIL_RESEND', offices: to.length });
    },
  };
}

/** The configured sender: Resend when both email settings are present, the log stub otherwise. */
export const notificationSender = (config: Config): NotificationSender =>
  config.RESEND_API_KEY && config.EMAIL_FROM ? resendSender(config.RESEND_API_KEY, config.EMAIL_FROM) : logSender;

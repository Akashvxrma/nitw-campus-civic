import { describe, expect, it, vi } from 'vitest';
import { mailable } from '../../shared/db/contacts';
import { logSender, notificationSender, resendSender } from './sender';

const ok = () => vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(async () => Response.json({ id: 'email_1' }));
const message = { type: 'SLA_ESCALATED' as const, title: '2 overdue campus issue(s)', body: 'NITW-INFRA-MHOST-ABC123' };

describe('ResendNotificationSender', () => {
  it('posts one email to the verified office addresses, key in the header only', async () => {
    const fetchMock = ok();
    await resendSender('re_test_key', 'civic@nitw.ac.in', fetchMock).send({ ...message, officeEmails: ['ee@nitw.ac.in', 'ee@nitw.ac.in'], userIds: ['u1'] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(new Headers(init!.headers).get('Authorization')).toBe('Bearer re_test_key');
    const body = JSON.parse(String(init!.body));
    expect(body).toEqual({ from: 'civic@nitw.ac.in', to: ['ee@nitw.ac.in'], subject: '[NITW Civic] 2 overdue campus issue(s)', text: message.body });
    expect(JSON.stringify(body)).not.toContain('u1'); // member ids never leave the Worker
  });

  it('never emails members: a user-only message makes no request', async () => {
    const fetchMock = ok();
    await resendSender('re_test_key', 'civic@nitw.ac.in', fetchMock).send({ ...message, userIds: ['u1', 'u2'] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws on a provider refusal so delivery releases the rows, without leaking the key', async () => {
    const fetchMock = vi.fn(async () => new Response('{"message":"bad key re_test_key"}', { status: 401 }));
    const error = await resendSender('re_test_key', 'civic@nitw.ac.in', fetchMock).send({ ...message, officeEmails: ['ee@nitw.ac.in'] }).catch((e: unknown) => e);
    expect(String(error)).toMatch(/401/);
    expect(String(error)).not.toContain('re_test_key');
  });

  it('is chosen only when both email settings are present', () => {
    const base = { RESEND_API_KEY: undefined, EMAIL_FROM: undefined } as Parameters<typeof notificationSender>[0];
    expect(notificationSender(base)).toBe(logSender);
    expect(notificationSender({ ...base, RESEND_API_KEY: 're_x', EMAIL_FROM: 'civic@nitw.ac.in' }).channel).toBe('EMAIL_RESEND');
  });

  it('only mails verified contacts, never seeded placeholders', () => {
    const contact = { id: 'c', tier: 1, roleTitle: 'JE', officeName: 'Estate', officerName: null, phone: null, whatsappEnabled: false };
    expect(mailable({ ...contact, email: 'placeholder.je@nitw.ac.in', verified: false })).toBeNull();
    expect(mailable({ ...contact, email: 'je@nitw.ac.in', verified: true })).toBe('je@nitw.ac.in');
    expect(mailable(undefined)).toBeNull();
  });
});

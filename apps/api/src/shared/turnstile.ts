import { ForbiddenError } from '@nitw/shared';

export const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Cloudflare siteverify. Any failure, including a missing token, is a 403. */
export async function verifyTurnstile(token: string | undefined, secret: string, ip: string | undefined): Promise<void> {
  if (!token) throw new ForbiddenError('Bot check required');
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  if (ip) form.set('remoteip', ip);
  const res = await fetch(TURNSTILE_URL, { method: 'POST', body: form });
  const body = (await res.json().catch(() => null)) as { success?: boolean } | null;
  if (!res.ok || body?.success !== true) throw new ForbiddenError('Bot check failed');
}

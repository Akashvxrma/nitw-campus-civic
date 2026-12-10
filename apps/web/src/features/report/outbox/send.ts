// One draft to the server: presign and upload each file, then file the issue.
import type { CreatedIssue } from '@nitw/shared';
import { api, apiBaseUrl, authFetch } from '../../../lib/api-client';
import { ApiError, toApiError } from '../../../lib/errors';
import type { Draft, DraftFile } from './db';
import { getTurnstileToken } from './turnstile';

const TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 90_000;
const timeout = (ms = TIMEOUT_MS) => ({ signal: AbortSignal.timeout(ms) });

async function upload(file: DraftFile, index: number): Promise<string> {
  const presign = await api.api.uploads.presign.$post(
    { json: { filename: `evidence-${index + 1}`, contentType: file.type, bytes: file.data.byteLength, phase: 'BEFORE' } },
    { init: timeout() },
  );
  if (!presign.ok) throw await toApiError(presign);
  const { token, storageKey } = await presign.json();
  const put = await authFetch(new URL('/api/uploads/object', apiBaseUrl), {
    method: 'PUT',
    headers: { 'Content-Type': file.type, 'X-Upload-Token': token },
    body: file.data,
    ...timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!put.ok) throw await toApiError(put);
  return storageKey;
}

export async function sendDraft(draft: Draft): Promise<CreatedIssue> {
  const media = [];
  for (const [index, file] of draft.files.entries()) {
    media.push({ storageKey: await upload(file, index), width: file.width, height: file.height });
  }
  const turnstileToken = await getTurnstileToken();
  const res = await api.api.issues.$post({ json: { ...draft.fields, draftId: draft.draftId, media, turnstileToken } }, { init: timeout() });
  if (!res.ok) throw await toApiError(res);
  return res.json();
}

/** No answer, or a server fault: the same draft may well succeed later. */
export const isOffline = (error: unknown) => !(error instanceof ApiError) || error.status >= 500;
/** Worth keeping and trying again, as opposed to a draft the server will always refuse. */
export const isRetryable = (error: unknown) => isOffline(error) || [401, 429].includes((error as ApiError).status);

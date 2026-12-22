// One draft to the server: presign and upload each file, then file the issue.
import type { CreatedIssue, UploadPhase } from '@nitw/shared';
import { api, apiBaseUrl, authFetch } from '../../../lib/api-client';
import { ApiError, toApiError } from '../../../lib/errors';
import { watch } from '../../../lib/watchlist';
import type { Draft, DraftFile } from './db';
import { getTurnstileToken } from './turnstile';

const TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 90_000;
const timeout = (ms = TIMEOUT_MS) => ({ signal: AbortSignal.timeout(ms) });

/**
 * Presign then PUT one file. Also used for OBSERVATION and AFTER photos on the issue page, and for AI_SCAN
 * frames, which are declared redacted: only pass that phase for frames already blurred on this device.
 */
export async function uploadFile(file: DraftFile, index: number, phase: UploadPhase = 'BEFORE'): Promise<string> {
  const presign = await api.api.uploads.presign.$post(
    { json: { filename: `evidence-${index + 1}`, contentType: file.type, bytes: file.data.byteLength, phase, ...(phase === 'AI_SCAN' ? { redacted: true } : {}) } },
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
    media.push({ storageKey: await uploadFile(file, index), width: file.width, height: file.height });
  }
  const created = await fileIssue(draft, media);
  if (draft.fields.isPseudonymous) watch({ publicId: created.publicId, title: draft.fields.title, kind: 'reported' });
  return created;
}

/**
 * A 2xx means the server has the report, so it must never end up queued. Its body is read under the same
 * timeout and can still fail (slow link, dropped connection): the same draftId then replays to the same issue.
 * Nothing that goes wrong in that replay (bot check, network, a 4xx or 5xx) undoes the first answer.
 */
async function fileIssue(draft: Draft, media: { storageKey: string; width?: number; height?: number }[]): Promise<CreatedIssue> {
  const post = async () => {
    const turnstileToken = await getTurnstileToken(); // single-use, so one per request
    const res = await api.api.issues.$post({ json: { ...draft.fields, draftId: draft.draftId, media, turnstileToken } }, { init: timeout() });
    if (!res.ok) throw await toApiError(res);
    return res;
  };
  const accepted = await post();
  try {
    return await accepted.json();
  } catch {
    try {
      return await (await post()).json();
    } catch {
      throw new AcceptedError();
    }
  }
}

/** The server accepted the report but its reply could not be read, nor fetched again. Not a connectivity failure: never queued. */
export class AcceptedError extends Error {
  constructor() {
    super('Your report was received. Open My reports to see it.');
    this.name = 'AcceptedError';
  }
}

const NETWORK_ERRORS = ['TimeoutError', 'AbortError', 'NetworkError'];
/**
 * No answer, or a server fault: the same draft may well succeed later. Only fetch's own failures count
 * (TypeError for an unreachable network, DOMException for a timeout); any other exception is a bug or a refusal.
 */
export const isOffline = (error: unknown) =>
  error instanceof ApiError
    ? error.status >= 500
    : error instanceof TypeError || (error instanceof DOMException && NETWORK_ERRORS.includes(error.name));
/** Worth keeping and trying again, as opposed to a draft the server will always refuse. */
export const isRetryable = (error: unknown) => isOffline(error) || [401, 429].includes((error as ApiError).status);

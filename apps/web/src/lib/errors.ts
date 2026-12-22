import { errorResponseSchema } from '@nitw/shared';

export function messageForStatus(status: number): string {
  if (status === 401) return 'Please sign in to continue.';
  if (status === 403) return 'You do not have permission to do that.';
  if (status === 404) return 'We could not find what you were looking for.';
  if (status === 409) return 'That conflicts with the current state. Reload and try again.';
  if (status === 422) return 'Some of the submitted details are invalid.';
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status >= 500) return 'The server had a problem. Try again shortly.';
  return 'The request failed.';
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly requestId?: string,
    /** The API's own wording for a 4xx (typed AppError messages); never set for 5xx. */
    readonly detail?: string,
  ) {
    super(messageForStatus(status));
    this.name = 'ApiError';
  }
}

/** What to show a person: the API's explanation for a refusal, otherwise the status message. */
export function userMessage(error: unknown): string {
  if (error instanceof ApiError) return error.detail ?? error.message;
  // fetch rejects with a TypeError whose wording differs by browser ("Failed to fetch", "Load failed").
  if (error instanceof TypeError) return 'Could not reach the server. Check your connection and try again.';
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/** For queries and mutations: the typed body, or the ApiError. */
export async function unwrap<T>(request: Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>): Promise<T> {
  const res = await request;
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

export async function toApiError(res: { status: number; json: () => Promise<unknown> }): Promise<ApiError> {
  // A proxy or crash can return a non-JSON body; the status alone still maps to a message.
  const body = await res.json().catch(() => null);
  const parsed = errorResponseSchema.safeParse(body);
  const detail = res.status < 500 ? parsed.data?.error.message : undefined;
  return new ApiError(res.status, parsed.data?.error.request_id, detail);
}

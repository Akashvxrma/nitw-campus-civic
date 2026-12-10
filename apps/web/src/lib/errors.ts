import { errorResponseSchema } from '@nitw/shared';

export function messageForStatus(status: number): string {
  if (status === 401) return 'Please sign in to continue.';
  if (status === 403) return 'You do not have permission to do that.';
  if (status === 404) return 'We could not find what you were looking for.';
  if (status === 422) return 'Some of the submitted details are invalid.';
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status >= 500) return 'The server had a problem. Try again shortly.';
  return 'The request failed.';
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly requestId?: string,
  ) {
    super(messageForStatus(status));
    this.name = 'ApiError';
  }
}

export async function toApiError(res: { status: number; json: () => Promise<unknown> }): Promise<ApiError> {
  // A proxy or crash can return a non-JSON body; the status alone still maps to a message.
  const body = await res.json().catch(() => null);
  const parsed = errorResponseSchema.safeParse(body);
  return new ApiError(res.status, parsed.data?.error.request_id);
}

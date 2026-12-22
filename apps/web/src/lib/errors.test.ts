import { describe, expect, it } from 'vitest';
import { messageForStatus, toApiError, userMessage } from './errors';

describe('API error mapping', () => {
  it('gives each handled status its own message', () => {
    const messages = [401, 403, 404, 409, 422, 429, 500].map(messageForStatus);
    expect(new Set(messages).size).toBe(7);
    expect(messageForStatus(503)).toBe(messageForStatus(500));
  });

  it('keeps the request id from the error envelope', async () => {
    const body = { error: { code: 'NOT_FOUND', message: 'x', request_id: 'abc' } };
    const error = await toApiError({ status: 404, json: async () => body });
    expect(error.requestId).toBe('abc');
  });

  it('keeps the API wording for refusals, never for server faults', async () => {
    const body = (message: string) => ({ error: { code: 'X', message, request_id: 'r' } });
    expect(userMessage(await toApiError({ status: 409, json: async () => body('You have already confirmed this issue') }))).toBe('You have already confirmed this issue');
    expect(userMessage(new TypeError('Failed to fetch'))).toMatch(/^Could not reach the server/);
    expect(userMessage(await toApiError({ status: 500, json: async () => body('SQLITE_BUSY at line 3') }))).toBe(messageForStatus(500));
  });

  it('survives a non-JSON body', async () => {
    const error = await toApiError({
      status: 502,
      json: async () => {
        throw new SyntaxError('not json');
      },
    });
    expect(error.message).toBe(messageForStatus(502));
  });
});

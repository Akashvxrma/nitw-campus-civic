import { describe, expect, it } from 'vitest';
import { messageForStatus, toApiError } from './errors';

describe('API error mapping', () => {
  it('gives each handled status its own message', () => {
    const messages = [401, 403, 404, 422, 429, 500].map(messageForStatus);
    expect(new Set(messages).size).toBe(6);
    expect(messageForStatus(503)).toBe(messageForStatus(500));
  });

  it('keeps the request id from the error envelope', async () => {
    const body = { error: { code: 'NOT_FOUND', message: 'x', request_id: 'abc' } };
    const error = await toApiError({ status: 404, json: async () => body });
    expect(error.requestId).toBe('abc');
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

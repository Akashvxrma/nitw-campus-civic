import { UnavailableError } from '@nitw/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGemini, geminiUrl, VERTEX_EXPRESS } from './gemini';

const STUDIO_KEY = 'AIzaSy-test-studio-key-000000000000000';
const VERTEX_KEY = 'AQ.test-vertex-express-key-0000000000';

afterEach(() => vi.unstubAllGlobals());

describe('geminiUrl', () => {
  it('uses AI Studio for every key shape and Vertex only when GEMINI_API_BASE asks for it', () => {
    expect(geminiUrl('gemini-x')).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent');
    expect(geminiUrl('gemini-x', VERTEX_EXPRESS)).toBe('https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-x:generateContent');
    expect(geminiUrl('../x?key=1')).toBe('https://generativelanguage.googleapis.com/v1beta/models/..%2Fx%3Fkey%3D1:generateContent');
  });
});

describe('key handling', () => {
  it.each([STUDIO_KEY, VERTEX_KEY])('sends %s only in the header, never in the URL or an error', async (key) => {
    const fetchMock = vi.fn(async () => new Response('{"error":"denied"}', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    const error = await createGemini(key, 'gemini-x').parseIntent('broken taps').catch((e: unknown) => e);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain(key);
    expect(new Headers(init.headers).get('x-goog-api-key')).toBe(key);
    expect(JSON.parse(String(init.body)).contents[0].role).toBe('user');
    expect(String(error)).toMatch(/403/);
    expect(String(error)).not.toContain(key);
    expect(JSON.stringify(error)).not.toContain(key);
  });

  it('reports truncated or non-JSON output as unavailable, without echoing it', async () => {
    const reply = { candidates: [{ content: { parts: [{ text: '{"intent":"secret wor' }] } }] };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(reply)));
    const error = await createGemini(STUDIO_KEY, 'gemini-x').parseIntent('hi').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnavailableError);
    expect(String(error)).not.toContain('secret');
  });

  it('returns the model JSON for the caller to validate', async () => {
    const reply = { candidates: [{ content: { parts: [{ text: '{"intent":"clarify"}' }] } }] };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(reply)));
    await expect(createGemini(STUDIO_KEY, 'gemini-x').parseIntent('hi')).resolves.toEqual({ intent: 'clarify' });
  });
});

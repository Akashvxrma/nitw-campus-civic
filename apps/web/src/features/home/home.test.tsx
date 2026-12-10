import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore, setSession } from '../../lib/session';
import { HomePage } from './HomePage';

vi.hoisted(() => vi.stubEnv('VITE_API_URL', 'http://api.test'));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, className, children }: { to: string; className?: string; children: ReactNode }) => <a href={to} className={className}>{children}</a>,
}));
// A server render has no getServerSnapshot; read the same store directly.
vi.mock('../../lib/session', async (original) => {
  const session = await original<typeof import('../../lib/session')>();
  return { ...session, useSession: () => session.sessionStore.get() };
});

/** PUBLIC_READ_ENABLED=false as a signed-out visitor sees it: campus reads 401, /health stays open. */
const fetchMock = vi.fn((input: RequestInfo | URL) => {
  const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
  return Promise.resolve(
    path === '/health'
      ? Response.json({ status: 'ok' })
      : Response.json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to view campus data', request_id: 'r1' } }, { status: 401 }),
  );
});

const setup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  const render = () => renderToStaticMarkup(<QueryClientProvider client={client}><HomePage /></QueryClientProvider>);
  render(); // registers the page's own queries, with their client and retry rules
  const run = (name: string) => client.getQueryCache().getAll().filter((q) => q.queryKey.includes(name)).map((q) => q.fetch().catch(() => null));
  return { render, run };
};

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
  setSession(null);
});
afterEach(() => vi.unstubAllGlobals());

describe('"/" signed out in private mode', () => {
  it('offers sign-in: one request per read, no refresh, retry or redirect', async () => {
    const errors = vi.spyOn(console, 'error');
    const page = setup();
    await Promise.all([...page.run('pulse'), ...page.run('issues'), ...page.run('health')]);

    const paths = fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname).sort();
    expect(paths).toEqual(['/api/issues/map', '/api/pulse', '/health']);
    expect(sessionStore.get().authRequired).toBe(false); // AppShell redirects to /auth only when this is set

    const html = page.render();
    expect(html).toContain('Live campus figures are for signed-in members.');
    expect(html).toContain('href="/auth"');
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('Campus scorecard');
    expect(errors).not.toHaveBeenCalled();
  });

  it('shows the prompt, not an error, when the issues read is refused first', async () => {
    const page = setup();
    await Promise.all(page.run('issues'));
    const html = page.render();
    expect(html).toContain('Live campus figures are for signed-in members.');
    expect(html).not.toContain('role="alert"');
  });
});

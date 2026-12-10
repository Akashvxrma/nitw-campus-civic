import type { AppType } from '@nitw/api';
import { hc } from 'hono/client';
import { createAuthFetch } from './session';

const baseUrl: unknown = import.meta.env.VITE_API_URL;
if (typeof baseUrl !== 'string' || !URL.canParse(baseUrl)) {
  throw new Error('VITE_API_URL is missing or invalid. Copy apps/web/.env.example to .env.local.');
}

export const apiBaseUrl = baseUrl;
export const { authFetch, refresh: refreshSession } = createAuthFetch(baseUrl);
export const api = hc<AppType>(baseUrl, { fetch: authFetch });

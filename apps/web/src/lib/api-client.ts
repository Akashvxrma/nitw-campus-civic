import type { AppType } from '@nitw/api';
import { hc } from 'hono/client';

const baseUrl: unknown = import.meta.env.VITE_API_URL;
if (typeof baseUrl !== 'string' || !URL.canParse(baseUrl)) {
  throw new Error('VITE_API_URL is missing or invalid. Copy apps/web/.env.example to .env.local.');
}

export const api = hc<AppType>(baseUrl);

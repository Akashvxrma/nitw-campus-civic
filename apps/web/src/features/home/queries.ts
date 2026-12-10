import type { AppType } from '@nitw/api';
import type { MapIssues, Pulse } from '@nitw/shared';
import { useQuery } from '@tanstack/react-query';
import { hc } from 'hono/client';
import { api, apiBaseUrl } from '../../lib/api-client';
import { ApiError, unwrap } from '../../lib/errors';
import { useSession } from '../../lib/session';

// The landing page must stay put in private mode: a signed-out 401 here means "sign in to see figures",
// not the app-wide redirect that authFetch triggers.
const anonymous = hc<AppType>(apiBaseUrl);
const useReader = () => {
  const { user, ready } = useSession();
  return { client: user ? api : anonymous, who: user?.id ?? 'anonymous', ready };
};
const retry = (count: number, error: Error) => !(error instanceof ApiError && error.status === 401) && count < 2;

export function useHomePulse() {
  const { client, who, ready } = useReader();
  return useQuery({ queryKey: ['home', 'pulse', who], enabled: ready, retry, queryFn: () => unwrap<Pulse>(client.api.pulse.$get({ query: {} })) });
}

export function useHomeIssues() {
  const { client, who, ready } = useReader();
  return useQuery({ queryKey: ['home', 'issues', who], enabled: ready, retry, queryFn: () => unwrap<MapIssues>(client.api.issues.map.$get({ query: {} })) });
}

export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: () => unwrap<{ status: string }>(anonymous.health.$get()) });

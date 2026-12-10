import type { UserRole } from '@nitw/shared';
import type { QueryClient } from '@tanstack/react-query';
import { api, refreshSession } from '../../lib/api-client';
import { toApiError } from '../../lib/errors';
import { sessionStore, setSession } from '../../lib/session';
import { clearWatchlist } from '../../lib/watchlist';
import { forgetPatrol } from '../patrol/buffer';
import { forgetUser, markUnreachable } from '../report/outbox/owner';

async function sessionFrom(res: Awaited<ReturnType<typeof api.api.auth.google.$post>>) {
  if (!res.ok) throw await toApiError(res);
  setSession(await res.json());
}

export const signInWithGoogle = async (idToken: string, turnstileToken?: string) =>
  sessionFrom(await api.api.auth.google.$post({ json: { idToken, turnstileToken } }));

export const devSignIn = async (role: UserRole) => sessionFrom(await api.api.auth['dev-login'].$post({ json: { role } }));

export async function signOut() {
  try {
    const res = await api.api.auth.logout.$post();
    if (!res.ok) throw await toApiError(res);
  } finally {
    forgetUser();
    clearWatchlist();
    forgetPatrol(); // unreviewed patrol frames are unblurred: they do not outlive the session on this device
    setSession(null); // the in-memory token goes even if the network call fails
  }
}

/** On boot: the refresh cookie, if any, silently restores the session. No cookie means signed out. */
export function restoreSession() {
  refreshSession().catch(() => {
    markUnreachable();
    sessionStore.update({ ready: true });
  });
}

/** Server data depends on who asks; bundled campus geometry does not, and refetching it would rebuild the map. */
export const invalidateUserData = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'campus' });

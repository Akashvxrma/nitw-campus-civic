// The app's single outbox, its sync triggers, and who a draft belongs to.
import { useSyncExternalStore } from 'react';
import { refreshSession } from '../../../lib/api-client';
import { sessionStore } from '../../../lib/session';
import { createOutbox } from './outbox';
import { lastUserId, rememberUser, serverUnreachable } from './owner';

export const outbox = createOutbox();
export const useDrafts = () => useSyncExternalStore(outbox.subscribe, outbox.snapshot);

/** The signed-in user, or the last one if the app was reloaded without a network. */
export const draftOwner = () => sessionStore.get().user?.id ?? (serverUnreachable() ? lastUserId() : null);

const RETRY_MS = 60_000; // campus Wi-Fi can report "online" while nothing gets through

const quietly = (work: Promise<unknown>) => void work.catch(() => undefined); // retried on the next trigger

function sync() {
  const user = sessionStore.get().user;
  if (user && navigator.onLine && outbox.snapshot().length) quietly(outbox.flush(user.id));
}

export function startOutboxSync() {
  let userId: string | undefined;
  sessionStore.subscribe(() => {
    const next = sessionStore.get().user?.id;
    if (next === userId) return;
    userId = next;
    if (next) rememberUser(next);
    sync();
  });
  window.addEventListener('online', () => {
    // After an offline reload there is no token yet; restoring the session triggers the flush above.
    if (sessionStore.get().user) sync();
    else quietly(refreshSession());
  });
  setInterval(sync, RETRY_MS);
  quietly(outbox.reload().then(sync));
}

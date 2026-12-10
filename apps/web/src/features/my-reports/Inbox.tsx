import { NOTIFICATION_FREQUENCIES, type NotificationFrequency } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { userMessage } from '../../lib/errors';
import { fromNow } from '../issue/StatusStrip';
import { useInbox, useMarkRead, useSetFrequency } from './queries';

const FREQUENCY: Record<NotificationFrequency, string> = { INSTANT: 'Instant', DAILY_DIGEST: 'Daily digest', IN_APP_ONLY: 'In-app only' };

export function Inbox() {
  const inbox = useInbox();
  const read = useMarkRead();
  const frequency = useSetFrequency();
  const error = inbox.error ?? read.error ?? frequency.error;

  return (
    <div className="inbox">
      <fieldset>
        <legend>Alert me</legend>
        <div className="segmented">
          {NOTIFICATION_FREQUENCIES.map((f) => (
            <button key={f} type="button" aria-pressed={inbox.data?.frequency === f} disabled={frequency.isPending} onClick={() => frequency.mutate(f)}>
              {FREQUENCY[f]}
            </button>
          ))}
        </div>
        <p className="hint">Email and push are not switched on yet. Every update appears here whichever you choose.</p>
      </fieldset>
      {error && <p className="problem" role="alert">{userMessage(error)}</p>}
      {inbox.data && !inbox.data.items.length && <p className="queue-empty">No notifications yet.</p>}
      <ul className="queue-list">
        {inbox.data?.items.map((n) => (
          <li key={n.id} className="notice" data-unread={n.readAt === null}>
            <p><strong>{n.title}</strong></p>
            <p className="hint">{n.body}</p>
            <p className="notice-foot">
              <span className="hint">{n.readAt === null ? 'New · ' : ''}{fromNow(n.createdAt)}</span>
              {n.publicId && (
                <Link className="button" to="/i/$issueId" params={{ issueId: n.publicId }} onClick={() => n.readAt === null && read.mutate(n.id)}>Open</Link>
              )}
              {n.readAt === null && <button type="button" className="ghost" onClick={() => read.mutate(n.id)}>Mark read</button>}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

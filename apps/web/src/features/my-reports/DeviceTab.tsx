// What only this browser knows: unsent drafts and anonymous follows.
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { readWatchlist, unwatch } from '../../lib/watchlist';
import { useDrafts } from '../report/outbox';
import { QueuedDrafts } from '../report/QueuedDrafts';

export function DeviceTab() {
  const drafts = useDrafts();
  const [watched, setWatched] = useState(readWatchlist);
  return (
    <div className="device-tab">
      <h2>Offline drafts</h2>
      {drafts.length ? <QueuedDrafts /> : <p className="queue-empty">Nothing is waiting to be sent.</p>}
      <h2>Anonymous watchlist</h2>
      <p className="hint">Anonymous reports are not linked to your account, so this list exists only in this browser and is cleared when you sign out.</p>
      {!watched.length && <p className="queue-empty">No anonymous reports from this browser.</p>}
      <ul className="queue-list">
        {watched.map((w) => (
          <li key={w.publicId} className="notice">
            <Link className="triage-id" to="/i/$issueId" params={{ issueId: w.publicId }}>{w.publicId}</Link>
            <p><strong>{w.title}</strong></p>
            <p className="notice-foot">
              <span className="hint">You {w.kind === 'reported' ? 'reported' : 'confirmed'} this anonymously</span>
              <button type="button" className="ghost" onClick={() => { unwatch(w.publicId); setWatched(readWatchlist()); }}>Remove</button>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

import { CloudOff, Trash2 } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { outbox, useDrafts } from './outbox';

const watchNetwork = (changed: () => void) => {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
};

export function QueuedDrafts() {
  const drafts = useDrafts();
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine, () => true);
  const offline = !online && <p className="offline-note" role="status"><CloudOff size={18} />You are offline. A report you file now is saved here and sent later.</p>;
  if (!drafts.length) return offline || null;
  return (
    <>
      {offline}
      <section className="queued" aria-label="Reports waiting to be sent">
        <h3>
          <CloudOff size={16} />{drafts.length} waiting to be sent
        </h3>
        <ul>
          {drafts.map((d) => (
            <li key={d.draftId}>
              <span>
                {d.fields.title}
                {d.error && <em className="problem"> Not accepted: {d.error}</em>}
              </span>
              <button type="button" className="ghost" onClick={() => void outbox.discard(d.draftId)}>
                <Trash2 size={16} />Discard
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

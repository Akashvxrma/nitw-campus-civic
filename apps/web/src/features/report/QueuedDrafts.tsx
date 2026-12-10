import { outbox, useDrafts } from './outbox';

export function QueuedDrafts() {
  const drafts = useDrafts();
  if (!drafts.length) return null;
  return (
    <section className="queued" aria-label="Reports waiting to be sent">
      <h3>
        {drafts.length} waiting to be sent
      </h3>
      <ul>
        {drafts.map((d) => (
          <li key={d.draftId}>
            <span>
              {d.fields.title}
              {d.error && <em className="problem"> Not accepted: {d.error}</em>}
            </span>
            <button type="button" className="ghost" onClick={() => void outbox.discard(d.draftId)}>
              Discard
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

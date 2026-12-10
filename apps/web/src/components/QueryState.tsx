import { userMessage } from '../lib/errors';

/** Loading and failure for a page that needs one query before it can draw anything. */
export function QueryState({ error, retry }: { error: unknown; retry: () => void }) {
  if (!error) return <p className="page-state" role="status">Loading…</p>;
  return (
    <div className="page-state" role="alert">
      <p>{userMessage(error)}</p>
      <button type="button" className="primary" onClick={retry}>Retry</button>
    </div>
  );
}

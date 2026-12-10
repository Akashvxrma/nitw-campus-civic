import { Link } from '@tanstack/react-router';
import { Flag, MapPinned, Siren } from 'lucide-react';
import { QueryState } from '../../components/QueryState';
import '../../styles/insights.css';
import { AdminGate } from './AdminGate';
import { MergeForm } from './MergeForm';
import { ModerationCard } from './ModerationCard';
import { OverrideCard } from './OverrideCard';
import { UsersPanel } from './UsersPanel';
import { useModerationQueue } from './queries';

function Console() {
  const queue = useModerationQueue();
  if (!queue.data) return <QueryState error={queue.error} retry={() => void queue.refetch()} />;
  const { items, overrides } = queue.data;
  return (
    <section className="insights" aria-labelledby="admin-title">
      <header>
        <h1 id="admin-title">Moderation</h1>
        <div className="actions"><Link to="/admin/spatial" className="button soft"><MapPinned size={18} />Spatial catalogue and contacts</Link></div>
      </header>
      <section className="stack" aria-label="Flagged reports">
        <h2 className="section-title"><Flag size={18} />Flagged reports ({items.length})</h2>
        {!items.length && <p className="queue-empty">No flags are waiting for review.</p>}
        <ul className="queue-list">{items.map((item) => <ModerationCard key={item.publicId} item={item} />)}</ul>
      </section>
      {overrides.length > 0 && (
        <section className="stack" aria-label="Emergency overrides">
          <h2 className="section-title"><Siren size={18} />Emergency overrides awaiting approval ({overrides.length})</h2>
          <ul className="queue-list">{overrides.map((o) => <OverrideCard key={o.publicId} request={o} />)}</ul>
        </section>
      )}
      <MergeForm />
      <UsersPanel />
    </section>
  );
}

export function AdminPage() {
  return <AdminGate redirect="/admin"><Console /></AdminGate>;
}

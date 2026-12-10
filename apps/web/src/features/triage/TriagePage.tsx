import { CATEGORIES, ISSUE_STATUSES, PUBLIC_ID_ZONE_CODES, type Category, type IssueStatus, type PublicIdZoneCode, type TriageQuery } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { CheckCheck, Timer } from 'lucide-react';
import { useState } from 'react';
import { userMessage } from '../../lib/errors';
import { useSession } from '../../lib/session';
import '../../styles/triage.css';
import { CATEGORY_LABELS } from '../map/labels';
import { useQueue, useTriageAction } from './queries';
import { TriageCard } from './TriageCard';

/** FR-26: the resolver's queue, highest priority first. */
export function TriagePage() {
  const { user, ready } = useSession();
  const [filter, setFilter] = useState<TriageQuery>({});
  const [selected, setSelected] = useState<string[]>([]);
  const staff = user?.role === 'RESOLVER' || user?.role === 'MODERATOR_ADMIN';
  const queue = useQueue(filter, staff);
  const action = useTriageAction();

  if (!ready) return <p className="page-state" role="status">Loading…</p>;
  if (!user || !staff) {
    return (
      <div className="page-state">
        <p>The triage queue is for maintenance staff and moderators.</p>
        {!user && <Link to="/auth" search={{ redirect: '/triage' }}>Sign in</Link>}
      </div>
    );
  }

  const admin = user.role === 'MODERATOR_ADMIN';
  const items = queue.data?.items ?? [];
  const openIds = items.filter((i) => i.status === 'Open').map((i) => i.publicId);
  const chosen = selected.filter((id) => openIds.includes(id));
  const set = (patch: Partial<TriageQuery>) => setFilter((f) => ({ ...f, ...patch }));

  return (
    <section className="queue-page" aria-labelledby="queue-title">
      <header>
        <h1 id="queue-title">Triage</h1>
        <p className="hint">{admin ? 'All zones' : `${user.assignedZoneIds.join(', ') || 'No zones'} · ${user.assignedCategories.length} departments`}{queue.data ? ` · ${queue.data.total} issues` : ''}</p>
      </header>
      <div className="queue-filters">
        <label>Status
          <select value={filter.status ?? ''} onChange={(e) => set({ status: (e.target.value || undefined) as IssueStatus | undefined })}>
            <option value="">All active</option>
            {ISSUE_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label>Department
          <select value={filter.category ?? ''} onChange={(e) => set({ category: (e.target.value || undefined) as Category | undefined })}>
            <option value="">All</option>
            {(admin ? CATEGORIES : (user.assignedCategories as Category[])).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </select>
        </label>
        {admin && (
          <label>Zone
            <select value={filter.zone ?? ''} onChange={(e) => set({ zone: (e.target.value || undefined) as PublicIdZoneCode | undefined })}>
              <option value="">All</option>
              {PUBLIC_ID_ZONE_CODES.map((z) => <option key={z}>{z}</option>)}
            </select>
          </label>
        )}
        <button type="button" aria-pressed={filter.overdue === 'true'} onClick={() => set({ overdue: filter.overdue ? undefined : 'true' })}><Timer size={16} />Overdue only</button>
      </div>
      {openIds.length > 0 && (
        <div className="queue-bulk">
          <button type="button" onClick={() => setSelected(chosen.length === openIds.length ? [] : openIds)}>
            {chosen.length === openIds.length ? 'Clear selection' : `Select all open (${openIds.length})`}
          </button>
          <button type="button" className="primary" disabled={!chosen.length || action.isPending}
            onClick={() => action.mutate({ kind: 'acknowledge', publicIds: chosen.slice(0, 50) }, { onSuccess: () => setSelected([]) })}>
            <CheckCheck size={18} />Acknowledge {chosen.length || ''}
          </button>
        </div>
      )}
      {/* A card reports its own failures; this line covers the queue and the bulk button. */}
      {(queue.error || (action.error && action.variables?.kind === 'acknowledge')) && (
        <p className="problem" role="alert">{userMessage(queue.error ?? action.error)}</p>
      )}
      {queue.isLoading && <p role="status">Loading queue…</p>}
      {queue.data && !items.length && <p className="queue-empty">Nothing here. Your queue is clear for these filters.</p>}
      <ul className="queue-list">
        {items.map((item) => (
          <TriageCard key={item.publicId} item={item} selected={chosen.includes(item.publicId)} run={(a) => action.mutateAsync(a)}
            onSelect={(on) => setSelected((s) => (on ? [...s, item.publicId] : s.filter((id) => id !== item.publicId)))} />
        ))}
      </ul>
    </section>
  );
}

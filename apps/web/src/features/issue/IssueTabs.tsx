import type { IssueDetail } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { Navigation } from 'lucide-react';
import { lazy, Suspense, useId, useState, type KeyboardEvent } from 'react';
import { floorName } from '../map/labels';
import { fromNow } from './StatusStrip';

// MapLibre is heavy: the mini-map loads only when the Location tab opens.
const MiniMap = lazy(() => import('./MiniMap'));

const TABS = ['About', 'Reports', 'History', 'Location'] as const;
type Tab = (typeof TABS)[number];
const when = (t: number) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const KIND = { initial_report: 'Report', observation: 'Saw it too', resolution_note: 'Resolution', dispute_note: 'Still broken' } as const;

export const placeOf = (issue: IssueDetail) =>
  [issue.locationName, issue.floorLevel !== null ? floorName(issue.floorLevel) : null, issue.roomLabel].filter(Boolean).join(' · ') || 'Open area';

/** Navigate hands /map a destination; it routes to the building's nearest mapped entrance (gatesOf). */
export function NavigateLink({ issue }: { issue: IssueDetail }) {
  return (
    <Link className="button primary" to="/map"
      search={{ to: issue.osmAnchor ?? undefined, lng: issue.longitude, lat: issue.latitude, label: issue.title }}>
      <Navigation size={18} />Navigate here
    </Link>
  );
}

export function IssueTabs({ issue }: { issue: IssueDetail }) {
  const [tab, setTab] = useState<Tab>('About');
  const base = useId();
  // WAI-ARIA tabs: arrow keys move between tabs.
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]!;
    setTab(next);
    document.getElementById(`${base}-${next}`)?.focus();
  };
  return (
    <section className="tabs">
      <div role="tablist" aria-label="Issue details" onKeyDown={onKey}>
        {TABS.map((t) => (
          <button key={t} id={`${base}-${t}`} type="button" role="tab" aria-selected={tab === t} aria-controls={`${base}-panel`}
            tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)}>
            {t}{t === 'Reports' ? ` (${issue.reports.length})` : ''}
          </button>
        ))}
      </div>
      <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-${tab}`} className="tab-panel">
        {tab === 'About' && (
          <dl className="facts">
            <dt>Details</dt><dd>{issue.description || 'No further details given.'}</dd>
            <dt>Where</dt><dd>{placeOf(issue)} ({issue.zoneCode})</dd>
            <dt>Reported by</dt><dd>{issue.authorDisplay}, {when(issue.createdAt)}</dd>
            <dt>Corroborated</dt><dd>{issue.observationCount} {issue.observationCount === 1 ? 'person' : 'people'}</dd>
            {issue.resolvedAt && <><dt>Last resolved</dt><dd>{when(issue.resolvedAt)}</dd></>}
          </dl>
        )}
        {tab === 'Reports' && (
          <ol className="timeline">
            {issue.reports.map((r, i) => (
              <li key={i}>
                <strong>{KIND[r.kind]}</strong> · {r.authorLabel} · <time dateTime={new Date(r.createdAt).toISOString()}>{fromNow(r.createdAt)}</time>
                {r.severityVote && <span className="hint"> · rated {r.severityVote}</span>}
                {r.body && <p>{r.body}</p>}
              </li>
            ))}
          </ol>
        )}
        {tab === 'History' && (
          // FR-14: append-only, so there is nothing to edit or delete here.
          <ol className="timeline">
            {issue.history.map((h, i) => (
              <li key={i}>
                <strong>{h.toStatus && h.fromStatus ? `${h.fromStatus} → ${h.toStatus}` : h.toStatus ?? h.eventType.replace('_', ' ').toLowerCase()}</strong>
                {' · '}{h.actorLabel} · <time dateTime={new Date(h.createdAt).toISOString()}>{when(h.createdAt)}</time>
                {h.note && <p>{h.note}</p>}
              </li>
            ))}
          </ol>
        )}
        {tab === 'Location' && (
          <div className="location-tab">
            <p>{placeOf(issue)}</p>
            <Suspense fallback={<p role="status">Loading map…</p>}>
              <MiniMap point={[issue.longitude, issue.latitude]} />
            </Suspense>
            <NavigateLink issue={issue} />
          </div>
        )}
      </div>
    </section>
  );
}

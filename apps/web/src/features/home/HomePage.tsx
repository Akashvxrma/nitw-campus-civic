import { Link } from '@tanstack/react-router';
import { ArrowRight, Camera, Map as MapIcon, RefreshCw, ScanLine } from 'lucide-react';
import { hoursText } from '../../components/Scorecard';
import { ApiError, userMessage } from '../../lib/errors';
import { ago } from '../../lib/time';
import '../../styles/home.css';
import { CATEGORY_LABELS } from '../map/labels';
import { useHealth, useHomeIssues, useHomePulse } from './queries';

function HealthPill() {
  const health = useHealth();
  if (health.error) {
    return (
      <button type="button" className="live" data-state="down" onClick={() => void health.refetch()}>
        <i aria-hidden="true" />Service unreachable<RefreshCw size={14} />
      </button>
    );
  }
  return (
    <p className="live" role="status" data-state={health.data ? 'up' : 'wait'}>
      <i aria-hidden="true" />{health.data ? 'Live' : 'Connecting…'}
    </p>
  );
}

/** "/": the campus civic desk. What to do first, how the campus is doing, what is open now. */
export function HomePage() {
  const pulse = useHomePulse();
  const issues = useHomeIssues();
  const kpis = pulse.data?.kpis;
  // Either read can be refused first; neither may flash an error alert while the other is still in flight.
  const locked = [pulse.error, issues.error].some((e) => e instanceof ApiError && e.status === 401);
  const latest = issues.data?.features
    .map((f) => f.properties)
    .filter((p) => p.status !== 'Resolved' && p.status !== 'Archived')
    .sort((a, b) => b.updated_at - a.updated_at)
    .slice(0, 4);

  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <HealthPill />
        <p className="eyebrow">NIT Warangal · campus civic desk</p>
        <h2 id="hero-title">Report it. Track it.<br />See it fixed.</h2>
        <p className="hero-lede">A dry tap, a dark path, an exposed wire. Each report gets a ticket ID, a repair deadline and a public trail until the fix is verified.</p>
        <div className="hero-actions">
          <Link to="/report" className="button primary"><Camera size={18} />Report an Issue</Link>
          <Link to="/map" className="button"><MapIcon size={18} />Open Live Map</Link>
          <Link to="/scan" className="button ghost"><ScanLine size={18} />Scan QR</Link>
        </div>
      </section>

      {locked ? (
        <p className="home-locked">
          Live campus figures are for signed-in members. <Link to="/auth" search={{ redirect: '/' }}>Sign in</Link>
        </p>
      ) : (
        <>
          <section className="scoreboard" aria-label="Campus scorecard">
            <dl>
              <div>
                <dt>Open</dt>
                <dd>{kpis?.open ?? '–'}</dd>
                <dd className="score-note">{kpis ? `of ${kpis.total} reported` : 'loading'}</dd>
              </div>
              <div>
                <dt>Within SLA</dt>
                <dd>{kpis && kpis.overduePct !== null ? `${100 - kpis.overduePct}%` : '–'}</dd>
                <dd className="score-note">{kpis ? `${kpis.overdue} overdue now` : 'loading'}</dd>
              </div>
              <div>
                <dt>Median fix</dt>
                <dd data-small={kpis?.medianResolveHours === null}>{kpis ? hoursText(kpis.medianResolveHours, kpis.closedSample) : '–'}</dd>
                <dd className="score-note">{kpis ? `${kpis.closedSample} closed` : 'loading'}</dd>
              </div>
            </dl>
            <Link to="/pulse" className="scoreboard-more">Full campus pulse<ArrowRight size={16} /></Link>
          </section>

          <section className="updates" aria-labelledby="updates-title">
            <h3 id="updates-title">Open on campus now</h3>
            {(issues.error ?? pulse.error) && (
              <div role="alert" className="home-locked">
                <p>{userMessage(issues.error ?? pulse.error)}</p>
                <button type="button" onClick={() => { void issues.refetch(); void pulse.refetch(); }}>Retry</button>
              </div>
            )}
            {!latest && !issues.error && <p role="status" className="hint">Loading reports…</p>}
            {latest && !latest.length && <p className="hint">Nothing is open right now. Spotted something? Report it.</p>}
            <ul>
              {latest?.map((p) => (
                <li key={p.public_id}>
                  <Link to="/i/$issueId" params={{ issueId: p.public_id }} className={`stub sev-${p.severity}`}>
                    <span className="stub-id mono">{p.public_id}</span>
                    <strong>{p.title}</strong>
                    <span className="hint">{[p.location_name, CATEGORY_LABELS[p.category]].filter(Boolean).join(' · ')}</span>
                    <span className="stub-foot">
                      <span className={`badge status-${p.status.toLowerCase().replaceAll(' ', '-')}`}>{p.status.toUpperCase()}</span>
                      <span className="badge">{p.severity.toUpperCase()}</span>
                      <time dateTime={new Date(p.updated_at).toISOString()}>{ago(p.updated_at)}</time>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

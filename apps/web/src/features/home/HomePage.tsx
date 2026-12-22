import { Link } from '@tanstack/react-router';
import { ArrowRight, Camera, Map as MapIcon, RefreshCw, ScanLine } from 'lucide-react';
import { hoursText } from '../../components/Scorecard';
import { StatusIcon, statusClass } from '../../components/StatusBadge';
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

/** "/": what to do first, then the newest open reports standing as milestones, then how the campus is doing. */
export function HomePage() {
  const pulse = useHomePulse();
  const issues = useHomeIssues();
  const kpis = pulse.data?.kpis;
  // Either read can be refused first; neither may flash an error alert while the other is still in flight.
  const locked = [pulse.error, issues.error].some((e) => e instanceof ApiError && e.status === 401);
  const error = issues.error ?? pulse.error;
  const latest = issues.data?.features
    .map((f) => f.properties)
    .filter((p) => p.status !== 'Resolved' && p.status !== 'Archived')
    .sort((a, b) => b.updated_at - a.updated_at)
    .slice(0, 4);

  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Something broken on campus?</h1>
          <p className="hero-lede">Photograph it and pin it on the map. It gets a number, a repair deadline and a public record until people on the spot confirm the fix.</p>
          <div className="hero-actions">
            <Link to="/report" className="button paint"><Camera size={20} />Report a problem</Link>
            <Link to="/map" className="button"><MapIcon size={18} />Open the map</Link>
            <Link to="/scan" className="button"><ScanLine size={18} />Scan a tag</Link>
          </div>
        </div>
        <HealthPill />

        <div className="verge">
          {locked ? (
            <p className="verge-note">
              Live campus figures are for signed-in members. <Link to="/auth" search={{ redirect: '/' }}>Sign in</Link>
            </p>
          ) : (
            <>
              <h2>Open now</h2>
              {error && (
                <div role="alert" className="verge-note">
                  <p>{userMessage(error)}</p>
                  <button type="button" onClick={() => { void issues.refetch(); void pulse.refetch(); }}>Retry</button>
                </div>
              )}
              {!latest && !issues.error && <p role="status" className="verge-note">Loading reports…</p>}
              {latest && !latest.length && <p className="verge-note">Nothing is open right now.</p>}
              <ul className="stones">
                {latest?.map((p) => (
                  <li key={p.public_id}>
                    <Link to="/i/$issueId" params={{ issueId: p.public_id }} className={`stone ${statusClass(p.status)}`}>
                      <span className="stone-cap"><StatusIcon status={p.status} size={16} />{p.status}</span>
                      <span className="stone-face">
                        <strong>{p.title}</strong>
                        <span className="hint">{p.location_name ?? CATEGORY_LABELS[p.category]}</span>
                        <span className="stone-foot">{p.severity} severity, <time dateTime={new Date(p.updated_at).toISOString()}>{ago(p.updated_at)}</time></span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      {!locked && (
        <section className="home-figures" aria-label="Campus scorecard">
          <dl className="figures-row">
            <div>
              <dt>Open</dt>
              <dd>{kpis?.open ?? '–'}</dd>
              <dd className="hint">{kpis ? `of ${kpis.total} reported` : 'loading'}</dd>
            </div>
            <div>
              <dt>Within deadline</dt>
              <dd>{kpis && kpis.overduePct !== null ? `${100 - kpis.overduePct}%` : '–'}</dd>
              <dd className="hint">{kpis ? `${kpis.overdue} overdue now` : 'loading'}</dd>
            </div>
            <div>
              <dt>Median fix</dt>
              <dd data-small={kpis?.medianResolveHours === null}>{kpis ? hoursText(kpis.medianResolveHours, kpis.closedSample) : '–'}</dd>
              <dd className="hint">{kpis ? `${kpis.closedSample} closed` : 'loading'}</dd>
            </div>
          </dl>
          <Link to="/pulse" className="button soft">Full campus pulse<ArrowRight size={16} /></Link>
        </section>
      )}
    </div>
  );
}

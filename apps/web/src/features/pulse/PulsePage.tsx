import { CATEGORIES, PUBLIC_ID_ZONE_CODES, type Category, type PublicIdZoneCode, type PulseQuery } from '@nitw/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, ChevronDown, Map as MapIcon, Table2 } from 'lucide-react';
import { useState } from 'react';
import { QueryState } from '../../components/QueryState';
import { hoursText, percent, Scorecard } from '../../components/Scorecard';
import '../../styles/insights.css';
import { CATEGORY_LABELS, ZONE_COLOURS } from '../map/labels';
import { BacklogChart, WeeklyChart, weekLabel } from './charts';
import { usePulse } from './queries';

/** FR-20: how fast the campus is being fixed. */
export function PulsePage() {
  const [filter, setFilter] = useState<PulseQuery>({});
  const pulse = usePulse(filter);
  const navigate = useNavigate();
  if (!pulse.data) return <QueryState error={pulse.error} retry={() => void pulse.refetch()} />;
  const { kpis, weekly, zones } = pulse.data;
  const toZone = (zoneId: PublicIdZoneCode) => void navigate({ to: '/zones/$zoneId', params: { zoneId } });
  const set = (patch: PulseQuery) => setFilter((f) => ({ ...f, ...patch }));

  return (
    <section className="insights" aria-labelledby="pulse-title">
      <header>
        <h1 id="pulse-title">Campus pulse</h1>
        <p className="hint">Resolution speed against the service deadlines. <Link to="/reports">Thematic reports and CSV</Link></p>
      </header>
      <div className="toolbar">
        <label>Zone
          <select value={filter.zone ?? ''} onChange={(e) => set({ zone: (e.target.value || undefined) as PublicIdZoneCode | undefined })}>
            <option value="">All campus</option>
            {PUBLIC_ID_ZONE_CODES.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
        <label>Category
          <select value={filter.category ?? ''} onChange={(e) => set({ category: (e.target.value || undefined) as Category | undefined })}>
            <option value="">All</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </select>
        </label>
        <Link className="button soft" to="/map" search={filter}><MapIcon size={18} />See these on the map<ArrowRight size={16} /></Link>
      </div>
      <Scorecard score={kpis} />
      <div className="two-up stack">
        <div className="panel">
          <h2>Opened vs resolved, weekly</h2>
          <WeeklyChart weekly={weekly} onSelect={() => void navigate({ to: '/map', search: filter })} />
          <details className="figures">
            <summary><Table2 size={16} />Figures<ChevronDown size={16} /></summary>
            <table>
              <thead><tr><th scope="col">Week of</th><th scope="col">Opened</th><th scope="col">Resolved</th></tr></thead>
              <tbody>{weekly.map((w) => <tr key={w.weekStart}><td>{weekLabel(w.weekStart)}</td><td>{w.opened}</td><td>{w.resolved}</td></tr>)}</tbody>
            </table>
          </details>
        </div>
        <div className="panel">
          <h2>Open backlog by zone</h2>
          <BacklogChart zones={zones} onSelect={toZone} />
        </div>
      </div>
      <div className="panel">
        <h2>Zone leaderboard</h2>
        <p className="hint">Best share of fixes inside the deadline first. Zones with too few closed issues are not ranked.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">Zone</th><th scope="col">Within SLA</th><th scope="col">Open</th><th scope="col">Overdue</th><th scope="col">Median fix</th></tr></thead>
            <tbody>
              {zones.map((z) => (
                <tr key={z.zoneCode}>
                  <td><Link to="/zones/$zoneId" params={{ zoneId: z.zoneCode }}><i className="swatch" style={{ background: ZONE_COLOURS[z.zoneCode] }} aria-hidden="true" />{z.name}</Link></td>
                  <td>{z.slaMetPct === null ? 'Insufficient sample' : percent(z.slaMetPct)}</td>
                  <td>{z.open}</td>
                  <td data-alert={z.overdue > 0}>{z.overdue}</td>
                  <td>{hoursText(z.medianResolveHours, z.closedSample)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

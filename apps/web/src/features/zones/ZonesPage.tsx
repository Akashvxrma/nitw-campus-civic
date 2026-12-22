import { Link } from '@tanstack/react-router';
import type { CSSProperties } from 'react';
import { QueryState } from '../../components/QueryState';
import { percent } from '../../components/Scorecard';
import '../../styles/insights.css';
import { ZONE_COLOURS } from '../map/labels';
import { useZones } from './queries';

export function ZonesPage() {
  const zones = useZones();
  if (!zones.data) return <QueryState error={zones.error} retry={() => void zones.refetch()} />;
  return (
    <section className="insights" aria-labelledby="zones-title">
      <header>
        <h1 id="zones-title">Zones</h1>
        <p className="hint">Who is responsible for each sector, and how they are doing.</p>
      </header>
      <ul className="zone-stones">
        {zones.data.zones.map((z) => (
          <li key={z.zoneCode} className="stone" style={{ '--cap': ZONE_COLOURS[z.zoneCode] } as CSSProperties}>
            <p className="stone-cap">{z.zoneCode}</p>
            <div className="stone-face">
            <h2><Link to="/zones/$zoneId" params={{ zoneId: z.zoneCode }}>{z.name}</Link></h2>
            <p className="tally"><span><b>{z.open}</b> open</span> <span><b>{z.resolved}</b> solved</span> <span data-alert={z.overdue > 0}><b>{z.overdue}</b> overdue</span></p>
            <p className="hint">Within SLA: {z.slaMetPct === null ? 'Insufficient sample' : percent(z.slaMetPct)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

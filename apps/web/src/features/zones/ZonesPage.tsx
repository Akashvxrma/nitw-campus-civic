import { Link } from '@tanstack/react-router';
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
      <ul className="tiles">
        {zones.data.zones.map((z) => (
          <li key={z.zoneCode} style={{ borderTop: `4px solid ${ZONE_COLOURS[z.zoneCode] ?? 'var(--line)'}` }}>
            <h2><Link to="/zones/$zoneId" params={{ zoneId: z.zoneCode }}>{z.name}</Link></h2>
            <p>{z.open} open · {z.resolved} solved · {z.overdue} overdue</p>
            <p className="hint">Within SLA: {z.slaMetPct === null ? 'Insufficient sample' : percent(z.slaMetPct)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

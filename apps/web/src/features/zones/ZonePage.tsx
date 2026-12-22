import { anchorSlug, PUBLIC_ID_ZONE_CODES, type PublicIdZoneCode } from '@nitw/shared';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ArrowLeft, Map as MapIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { ContactCard } from '../../components/ContactCard';
import { ProfileIssues } from '../../components/ProfileIssues';
import { QueryState } from '../../components/QueryState';
import { Scorecard } from '../../components/Scorecard';
import '../../styles/insights.css';
import { ZONE_COLOURS } from '../map/labels';
import { useZone } from './queries';

const route = getRouteApi('/zones/$zoneId');

function Zone({ zoneId }: { zoneId: PublicIdZoneCode }) {
  const zone = useZone(zoneId);
  if (!zone.data) return <QueryState error={zone.error} retry={() => void zone.refetch()} />;
  const { name, scorecard, active, solved, blocks, contacts } = zone.data;
  return (
    <section className="insights" aria-labelledby="zone-title">
      <header className="board place-head" style={{ '--zone': ZONE_COLOURS[zoneId] } as CSSProperties}>
        <p><Link to="/zones" className="crumb"><ArrowLeft size={16} />All zones</Link></p>
        <h1 id="zone-title">{name}</h1>
        <p className="hint">{zoneId} zone</p>
        <div className="actions">
          <Link className="button soft" to="/map" search={{ zone: zoneId }}><MapIcon size={18} />See on the map</Link>
        </div>
      </header>
      <Scorecard score={scorecard} />
      <section className="stack" aria-label="Know your zone">
        <h2>Know your zone</h2>
        <div className="tiles">{contacts.map((c) => <ContactCard key={c.tier} contact={c} heading={`Tier ${c.tier}`} />)}</div>
      </section>
      <ProfileIssues active={active} solved={solved} />
      {blocks.length > 0 && (
        <section className="stack" aria-label="Buildings">
          <h2>Buildings</h2>
          <ul className="tiles">
            {blocks.map((b) => (
              <li key={b.osmAnchor}>
                <Link to="/blocks/$anchorId" params={{ anchorId: anchorSlug(b.osmAnchor) }}>{b.name}</Link>
                <span className="hint">{b.open} open · {b.total} total{b.isAbandoned ? ' · decommissioned' : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

export function ZonePage() {
  const { zoneId } = route.useParams();
  const known = PUBLIC_ID_ZONE_CODES.find((z) => z === zoneId.toUpperCase());
  return known ? <Zone zoneId={known} /> : <div className="page-state"><p>There is no such zone.</p><Link to="/zones">All zones</Link></div>;
}

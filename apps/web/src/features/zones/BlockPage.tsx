import { slugAnchor } from '@nitw/shared';
import { getRouteApi, Link } from '@tanstack/react-router';
import { Archive, ArrowLeft, Camera } from 'lucide-react';
import type { CSSProperties } from 'react';
import { ContactCard } from '../../components/ContactCard';
import { ProfileIssues } from '../../components/ProfileIssues';
import { QueryState } from '../../components/QueryState';
import { percent, Scorecard } from '../../components/Scorecard';
import '../../styles/insights.css';
import { ZONE_COLOURS } from '../map/labels';
import { useBlock } from './queries';

const route = getRouteApi('/blocks/$anchorId');

/** FR-22: one building's record and who answers for it. */
export function BlockPage() {
  const { anchorId } = route.useParams();
  const block = useBlock(anchorId);
  if (!block.data) return <QueryState error={block.error} retry={() => void block.refetch()} />;
  const { name, zoneCode, levels, aliases, isAbandoned, notice, scorecard, active, solved, contacts } = block.data;
  const rate = scorecard.total ? Math.round((scorecard.resolved / scorecard.total) * 100) : null;
  return (
    <section className="insights" aria-labelledby="block-title">
      <header className="board place-head" style={{ '--zone': ZONE_COLOURS[zoneCode] } as CSSProperties}>
        <p><Link to="/zones/$zoneId" params={{ zoneId: zoneCode }} className="crumb"><ArrowLeft size={16} />{zoneCode} zone</Link></p>
        <h1 id="block-title">{name}</h1>
        <p className="hint">
          {[levels && `${levels} floors`, aliases.length && `Also known as ${aliases.join(', ')}`, `Resolution rate ${percent(rate)}`].filter(Boolean).join(' · ')}
        </p>
        <div className="actions">
          <Link className="button paint" to="/report" search={{ anchor: slugAnchor(anchorId) }}><Camera size={18} />Report an issue here</Link>
        </div>
      </header>
      {isAbandoned && (
        <p className="banner" role="note">
          <Archive size={20} />
          <span>Historical / Decommissioned Building. {notice} Report safety hazards here to the Estate Office.</span>
        </p>
      )}
      <Scorecard score={scorecard} />
      <section className="stack" aria-label="Know your block">
        <h2>{isAbandoned ? 'Estate Office contacts' : 'Know your block'}</h2>
        <div className="tiles">{contacts.map((c) => <ContactCard key={c.tier} contact={c} heading={`Tier ${c.tier}`} />)}</div>
      </section>
      <ProfileIssues active={active} solved={solved} />
    </section>
  );
}

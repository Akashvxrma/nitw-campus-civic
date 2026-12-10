import { slugAnchor } from '@nitw/shared';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ContactCard } from '../../components/ContactCard';
import { ProfileIssues } from '../../components/ProfileIssues';
import { QueryState } from '../../components/QueryState';
import { percent, Scorecard } from '../../components/Scorecard';
import '../../styles/insights.css';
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
      <header>
        <p><Link to="/zones/$zoneId" params={{ zoneId: zoneCode }}>{zoneCode} zone</Link></p>
        <h1 id="block-title">{name}</h1>
        <p className="hint">
          {[levels && `${levels} floors`, aliases.length && `Also known as ${aliases.join(', ')}`, `Resolution rate ${percent(rate)}`].filter(Boolean).join(' · ')}
        </p>
      </header>
      {isAbandoned && (
        <p className="banner" role="note">
          Historical / Decommissioned Building. {notice} Report safety hazards here to the Estate Office.
        </p>
      )}
      <div className="actions">
        <Link className="button primary" to="/report" search={{ anchor: slugAnchor(anchorId) }}>Report an issue here</Link>
      </div>
      <Scorecard score={scorecard} />
      <section className="stack" aria-label="Know your block">
        <h2>{isAbandoned ? 'Estate Office contacts' : 'Know your block'}</h2>
        <div className="tiles">{contacts.map((c) => <ContactCard key={c.tier} contact={c} heading={`Tier ${c.tier}`} />)}</div>
      </section>
      <ProfileIssues active={active} solved={solved} />
    </section>
  );
}

import type { MapIssues } from '@nitw/shared';
import { Navigation, X } from 'lucide-react';
import { describeBuilding, type Campus } from '../campus';
import type { Destination, Selection } from '../state';
import { BuildingDrawer } from './BuildingDrawer';
import { IssueRow } from './IssueRow';

type Props = {
  campus: Campus;
  selection: NonNullable<Selection>;
  issues: MapIssues['features'];
  onClose: () => void;
  onOpen: (selection: Selection) => void;
  onNavigate: (destination: Destination) => void;
  onStorey: (storey: number | null) => void;
};

/** Whatever was tapped: a building (as a floor section), one outdoor report, or a named spot. */
export function DetailPanel({ campus, selection, issues, onClose, onOpen, onNavigate, onStorey }: Props) {
  const building = selection.kind === 'building' ? describeBuilding(campus, selection.anchor) : null;
  if (building) return <BuildingDrawer key={building.anchor} building={building} issues={issues} onClose={onClose} onOpen={onOpen} onNavigate={onNavigate} onStorey={onStorey} />;

  const shown = issues.filter((i) =>
    selection.kind === 'issue'
      ? i.properties.public_id === selection.publicId
      : selection.kind === 'building' && i.properties.osm_anchor === selection.anchor,
  );
  const title = selection.kind === 'place' ? selection.name : (shown[0]?.properties.location_name ?? 'Reports here');
  return (
    <section className="drawer" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="ghost icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </header>
      {selection.kind === 'place' && (
        <button type="button" className="primary" onClick={() => onNavigate({ label: selection.name, point: selection.point })}>
          <Navigation size={16} />Navigate
        </button>
      )}
      <ul>
        {shown.map((issue) => (
          <IssueRow key={issue.properties.public_id} issue={issue} showPlace onOpen={onOpen} onNavigate={onNavigate} />
        ))}
      </ul>
    </section>
  );
}

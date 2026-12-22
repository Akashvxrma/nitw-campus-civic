import type { MapIssues } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Navigation } from 'lucide-react';
import { StatusBadge } from '../../../components/StatusBadge';
import { ago } from '../../../lib/time';
import { CATEGORY_LABELS, SEVERITY_COLOURS } from '../labels';
import type { Destination, Selection } from '../state';

type Issue = MapIssues['features'][number];

export const destinationFor = ({ geometry, properties: p }: Issue): Destination => ({
  label: p.title,
  point: geometry.coordinates,
  anchor: p.osm_anchor,
  floor: p.floor_level,
  room: p.room_label,
});

type Props = {
  issue: Issue;
  showPlace?: boolean;
  onOpen: (selection: Selection) => void;
  onNavigate: (destination: Destination) => void;
};

export function IssueRow({ issue, showPlace, onOpen, onNavigate }: Props) {
  const p = issue.properties;
  const place = [showPlace ? p.location_name : null, p.room_label].filter(Boolean).join(', ');
  return (
    <li className="issue">
      <button
        type="button"
        className="issue-main"
        onClick={() => onOpen(p.osm_anchor ? { kind: 'building', anchor: p.osm_anchor } : { kind: 'issue', publicId: p.public_id })}
      >
        <span className="issue-top">
          <StatusBadge status={p.status} />
          <time dateTime={new Date(p.updated_at).toISOString()}>{ago(p.updated_at)}</time>
        </span>
        <strong>{p.title}</strong>
        <span className="issue-meta">
          <i style={{ background: SEVERITY_COLOURS[p.severity] }} aria-hidden="true" />{p.severity[0]!.toUpperCase() + p.severity.slice(1)} severity · {CATEGORY_LABELS[p.category]}{place && ` · ${place}`}
        </span>
        <span className="issue-id mono">{p.public_id}</span>
      </button>
      <div className="issue-actions">
        <button type="button" className="soft" onClick={() => onNavigate(destinationFor(issue))}>
          <Navigation size={16} />Navigate
        </button>
        <Link to="/i/$issueId" params={{ issueId: p.public_id }} className="issue-link">
          Details<ArrowRight size={16} />
        </Link>
      </div>
    </li>
  );
}

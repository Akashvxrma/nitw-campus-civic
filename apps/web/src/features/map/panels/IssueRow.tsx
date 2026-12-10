import type { MapIssues } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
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

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function ago(time: number): string {
  const minutes = Math.round((time - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  if (Math.abs(minutes) < 1440) return relative.format(Math.round(minutes / 60), 'hour');
  return relative.format(Math.round(minutes / 1440), 'day');
}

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
    <li className="issue" style={{ borderInlineStartColor: SEVERITY_COLOURS[p.severity] }}>
      <button
        type="button"
        className="issue-main"
        onClick={() => onOpen(p.osm_anchor ? { kind: 'building', anchor: p.osm_anchor } : { kind: 'issue', publicId: p.public_id })}
      >
        <strong>{p.title}</strong>
        <span>
          {p.status}, {p.severity} severity, {CATEGORY_LABELS[p.category]}
        </span>
        {place && <span>{place}</span>}
        <span className="issue-meta">
          {p.public_id}, updated {ago(p.updated_at)}
        </span>
      </button>
      <div className="issue-actions">
        <Link to="/i/$issueId" params={{ issueId: p.public_id }} className="issue-link">
          Details
        </Link>
        <button type="button" className="ghost" onClick={() => onNavigate(destinationFor(issue))}>
          Navigate
        </button>
      </div>
    </li>
  );
}

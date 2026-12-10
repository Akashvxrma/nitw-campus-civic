import type { MyIssue } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { SlaBadge } from '../../components/SlaBadge';
import { fromNow, statusSlug } from '../issue/StatusStrip';

export function IssueList({ issues, empty }: { issues: MyIssue[]; empty: string }) {
  if (!issues.length) return <p className="queue-empty">{empty}</p>;
  return (
    <ul className="queue-list">
      {issues.map((i) => (
        <li key={i.publicId} className="notice">
          <Link className="triage-id" to="/i/$issueId" params={{ issueId: i.publicId }}>{i.publicId}</Link>
          <p><strong>{i.title}</strong></p>
          <p className="strip">
            <span className={`badge status-${statusSlug(i.status)}`}>{i.status.toUpperCase()}</span>
            <SlaBadge sla={i.sla} />
          </p>
          <p className="hint">{i.observationCount} saw it · updated {fromNow(i.updatedAt)}</p>
        </li>
      ))}
    </ul>
  );
}

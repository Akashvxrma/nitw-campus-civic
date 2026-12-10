import type { ProfileIssue } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { fromNow, statusSlug } from '../features/issue/StatusStrip';
import { CATEGORY_LABELS, floorName } from '../features/map/labels';

const byFloor = (a: ProfileIssue, b: ProfileIssue) => (b.floorLevel ?? -99) - (a.floorLevel ?? -99);

function Row({ issue }: { issue: ProfileIssue }) {
  const where = [issue.locationName, issue.floorLevel !== null ? floorName(issue.floorLevel) : null].filter(Boolean).join(' · ');
  return (
    <li className="notice">
      <p className="strip">
        <Link className="triage-id" to="/i/$issueId" params={{ issueId: issue.publicId }}>{issue.publicId}</Link>
        <span className={`badge status-${statusSlug(issue.status)}`}>{issue.status.toUpperCase()}</span>
      </p>
      <p><strong>{issue.title}</strong></p>
      <p className="hint">{[where, `${issue.observationCount} saw it`, `filed ${fromNow(issue.createdAt)}`].filter(Boolean).join(' · ')}</p>
    </li>
  );
}

/** FR-22: open issues grouped by category, highest floor first, then what was solved. */
export function ProfileIssues({ active, solved }: { active: ProfileIssue[]; solved: ProfileIssue[] }) {
  const categories = [...new Set(active.map((i) => i.category))];
  return (
    <>
      <section aria-label="Open issues" className="stack">
        <h2>Open issues ({active.length})</h2>
        {!active.length && <p className="queue-empty">Nothing is open here.</p>}
        {categories.map((category) => (
          <div key={category} className="stack">
            <h3>{CATEGORY_LABELS[category]}</h3>
            <ul className="queue-list">{active.filter((i) => i.category === category).sort(byFloor).map((i) => <Row key={i.publicId} issue={i} />)}</ul>
          </div>
        ))}
      </section>
      {solved.length > 0 && (
        <details>
          <summary>Recently solved ({solved.length})</summary>
          <ul className="queue-list">{solved.map((i) => <Row key={i.publicId} issue={i} />)}</ul>
        </details>
      )}
    </>
  );
}

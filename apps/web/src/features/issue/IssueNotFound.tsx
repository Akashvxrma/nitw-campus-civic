import { Link } from '@tanstack/react-router';

/** FR-10: a calm placeholder for a mistyped or unknown ID, with the next useful steps. */
export function IssueNotFound({ id }: { id: string }) {
  return (
    <section className="not-found" role="status">
      <p className="not-found-mark" aria-hidden="true">?</p>
      <h2>Issue not found</h2>
      <p>
        No issue matches <code>{id}</code>. IDs look like <code>NITW-INFRA-MHOST-7K4Q9M</code>; check the letters on the tag.
      </p>
      <div className="not-found-actions">
        <Link to="/scan" className="button">Scan again</Link>
        <Link to="/map" className="button">Browse the map</Link>
        <Link to="/report" className="button primary">Report a problem</Link>
      </div>
    </section>
  );
}

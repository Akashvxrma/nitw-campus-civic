import type { MapIssues } from '@nitw/shared';
import { ApiError } from '../../../lib/errors';
import type { Destination, Selection } from '../state';
import { IssueRow } from './IssueRow';

type Props = {
  issues: MapIssues | undefined;
  error: Error | null;
  filtered: boolean;
  onRetry: () => void;
  onReset: () => void;
  onOpen: (selection: Selection) => void;
  onNavigate: (destination: Destination) => void;
};

export function ActivityFeed({ issues, error, filtered, onRetry, onReset, onOpen, onNavigate }: Props) {
  return (
    <section className="feed" aria-label="Latest activity">
      <h2>Latest activity</h2>
      {error && (
        <div role="alert" className="note">
          <p>{error instanceof ApiError ? error.message : 'Reports are unavailable. Check your connection.'}</p>
          <button type="button" className="ghost" onClick={onRetry}>Retry</button>
        </div>
      )}
      {!issues && !error && <p role="status" className="note">Loading reports…</p>}
      {issues && !issues.features.length && (
        <div className="note" role="status">
          {filtered ? (
            <>
              <p>No reports match these filters.</p>
              <button type="button" className="ghost" onClick={onReset}>Reset filters</button>
            </>
          ) : (
            <p>No reports on campus yet. Reporting opens in a later release.</p>
          )}
        </div>
      )}
      <ul>
        {issues?.features.map((issue) => (
          <IssueRow key={issue.properties.public_id} issue={issue} showPlace onOpen={onOpen} onNavigate={onNavigate} />
        ))}
      </ul>
    </section>
  );
}

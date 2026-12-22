import { isPublicId } from '@nitw/shared';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ApiError, userMessage } from '../../lib/errors';
import '../../styles/issue.css';
import { CommunityActions } from './CommunityActions';
import { EvidencePanel } from './Evidence';
import { FlagControl } from './FlagControl';
import { IssueNotFound } from './IssueNotFound';
import { IssueTabs, NavigateLink, placeOf } from './IssueTabs';
import { QrTag } from './QrTag';
import { useIssue } from './queries';
import { ResolverPanel } from './ResolverPanel';
import { SlaLadder } from './SlaLadder';
import { IssueStone, ProgressBar, StatusStrip } from './StatusStrip';

const route = getRouteApi('/i/$issueId');

/** FR-09 permanent page: 7/5 columns at max-w-5xl on desktop, one vertical stack on phones (SRS 9.4). */
export function IssuePage() {
  const { issueId } = route.useParams();
  const publicId = issueId.trim().toUpperCase();
  const valid = isPublicId(publicId);
  const query = useIssue(publicId);

  if (!valid || (query.error instanceof ApiError && query.error.status === 404)) {
    return <div className="ticket-page"><h1 className="visually-hidden">Issue {issueId}</h1><IssueNotFound id={issueId} /></div>;
  }
  if (query.error) {
    return (
      <div className="page-state" role="alert">
        <p>{userMessage(query.error)}</p>
        <button type="button" className="primary" onClick={() => void query.refetch()}>Retry</button>
      </div>
    );
  }
  if (!query.data) return <p className="page-state" role="status">Loading issue…</p>;
  const issue = query.data;

  return (
    <article className="ticket-page" aria-labelledby="ticket-title">
      {issue.mergedIntoPublicId && (
        <p className="merged" role="note">
          Merged into <Link to="/i/$issueId" params={{ issueId: issue.mergedIntoPublicId }}>{issue.mergedIntoPublicId}</Link>. Follow that issue for updates.
        </p>
      )}
      <header className="board ticket-head">
        <div className="ticket-name">
          <p className="ticket-id mono">{issue.publicId}</p>
          <h1 id="ticket-title">{issue.title}</h1>
          <p className="ticket-place">{placeOf(issue)}, {issue.zoneCode} zone</p>
          <StatusStrip issue={issue} />
        </div>
        <IssueStone issue={issue} />
      </header>
      <ProgressBar issue={issue} />
      <div className="ticket-grid">
        <div className="ticket-main">
          <EvidencePanel key={issue.publicId} evidence={issue.evidence} hidden={issue.moderationState === 'flagged'} />
          <CommunityActions issue={issue} />
          <IssueTabs issue={issue} />
          <FlagControl key={`flag-${issue.publicId}`} issue={issue} />
        </div>
        <aside className="ticket-side">
          <section className="card" aria-label="At a glance">
            <dl className="glance">
              <div><dt>Saw it</dt><dd>{issue.observationCount}</dd></div>
              <div><dt>Verified</dt><dd>{issue.verifiedCount}</dd></div>
              <div><dt>Disputed</dt><dd>{issue.disputedCount}</dd></div>
              <div><dt>Reopened</dt><dd>{issue.reopenCount}</dd></div>
            </dl>
            <NavigateLink issue={issue} />
          </section>
          <SlaLadder issue={issue} />
          <ResolverPanel issue={issue} />
          <QrTag publicId={issue.publicId} />
        </aside>
      </div>
    </article>
  );
}

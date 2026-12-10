import { progressStage, type IssueDetail, type IssueStatus, type Severity } from '@nitw/shared';
import { CATEGORY_LABELS } from '../map/labels';

// NFR-05: state is never colour alone; every pill pairs an icon glyph with uppercase text.
const STATUS_ICON: Record<IssueStatus, string> = {
  Open: '●', Acknowledged: '◐', 'Under review': '◑', 'In progress': '▶', Resolved: '✓', Reopened: '↺', Archived: '▣',
};
const SEVERITY_ICON: Record<Severity, string> = { high: '▲', medium: '◆', low: '▽' };
export const statusSlug = (status: IssueStatus) => status.toLowerCase().replace(/\s+/g, '-');

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function fromNow(time: number): string {
  const minutes = Math.round((time - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  if (Math.abs(minutes) < 2880) return relative.format(Math.round(minutes / 60), 'hour');
  return relative.format(Math.round(minutes / 1440), 'day');
}

export function StatusStrip({ issue }: { issue: IssueDetail }) {
  const open = issue.status !== 'Resolved' && issue.status !== 'Archived';
  return (
    <ul className="strip" aria-label="Status">
      <li className={`pill status-${statusSlug(issue.status)}`}>
        <i aria-hidden="true">{STATUS_ICON[issue.status]}</i> {issue.status.toUpperCase()}
      </li>
      <li className={`pill sev-${issue.severity}`}>
        <i aria-hidden="true">{SEVERITY_ICON[issue.severity]}</i> {issue.severity.toUpperCase()} SEVERITY
      </li>
      <li className="pill">{CATEGORY_LABELS[issue.category].toUpperCase()}</li>
      {issue.verifiedResolved && <li className="pill flag-ok"><i aria-hidden="true">✓</i> VERIFIED RESOLVED</li>}
      {issue.pendingPhotoProof && <li className="pill flag-warn"><i aria-hidden="true">⚠</i> PENDING PHOTO PROOF</li>}
      {issue.chronicReopen && <li className="pill flag-bad"><i aria-hidden="true">↺</i> CHRONIC REOPEN · TIER {issue.escalationTier}</li>}
      {open && issue.slaDueAt !== null && (
        <li className={`pill ${issue.slaDueAt < Date.now() ? 'flag-bad' : ''}`}>
          <i aria-hidden="true">⏱</i> SLA {issue.slaDueAt < Date.now() ? 'BREACHED' : 'DUE'} {fromNow(issue.slaDueAt).toUpperCase()}
        </li>
      )}
    </ul>
  );
}

const STAGES = [
  ['reported', 'Reported'],
  ['in_progress', 'Being fixed'],
  ['resolved', 'Resolved'],
] as const;

/** FR-14's 3-stage citizen view of the 7 internal states. */
export function ProgressBar({ issue }: { issue: IssueDetail }) {
  const stage = progressStage(issue.status);
  if (stage === 'archived') {
    return <p className="progress-archived">Archived{issue.archiveReason ? ` (${issue.archiveReason.replace('_', ' ').toLowerCase()})` : ''}. No further work is planned.</p>;
  }
  const at = STAGES.findIndex(([key]) => key === stage);
  return (
    <ol className="progress" aria-label="Progress">
      {STAGES.map(([key, label], i) => (
        <li key={key} data-done={i <= at} aria-current={i === at ? 'step' : undefined}>
          {label}
          {key === 'reported' && issue.reopenCount > 0 && <small> · reopened ×{issue.reopenCount}</small>}
        </li>
      ))}
    </ol>
  );
}

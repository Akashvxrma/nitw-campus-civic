import { progressStage, type IssueDetail } from '@nitw/shared';
import { BadgeCheck, RotateCcw, TriangleAlert } from 'lucide-react';
import { deadlineFigure, SlaBadge } from '../../components/SlaBadge';
import { SeverityBadge, StatusIcon, statusClass } from '../../components/StatusBadge';
import { CATEGORY_LABELS } from '../map/labels';

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function fromNow(time: number): string {
  const minutes = Math.round((time - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  if (Math.abs(minutes) < 2880) return relative.format(Math.round(minutes / 60), 'hour');
  return relative.format(Math.round(minutes / 1440), 'day');
}

/** The issue's own milestone: status on the cap, the distance to its deadline on the face. */
export function IssueStone({ issue }: { issue: IssueDetail }) {
  const { figure, unit } = issue.sla ? deadlineFigure(issue.sla) : { figure: String(issue.observationCount), unit: 'saw it' };
  return (
    <div className={`stone issue-stone ${statusClass(issue.status)}`}>
      <p className="stone-cap"><StatusIcon status={issue.status} size={18} />{issue.status.toUpperCase()}</p>
      <p className="stone-face"><b>{figure}</b>{unit}</p>
    </div>
  );
}

export function StatusStrip({ issue }: { issue: IssueDetail }) {
  return (
    <ul className="strip" aria-label="Classification">
      <li><SeverityBadge severity={issue.severity} /></li>
      <li className="badge">{CATEGORY_LABELS[issue.category].toUpperCase()}</li>
      {issue.verifiedResolved && <li className="badge flag-ok"><BadgeCheck size={14} /> VERIFIED RESOLVED</li>}
      {issue.pendingPhotoProof && <li className="badge flag-warn"><TriangleAlert size={14} /> PENDING PHOTO PROOF</li>}
      {issue.chronicReopen && <li className="badge flag-bad"><RotateCcw size={14} /> CHRONIC REOPEN · TIER {issue.escalationTier}</li>}
      {issue.sla?.pausedUntil && <li><SlaBadge sla={issue.sla} /></li>}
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

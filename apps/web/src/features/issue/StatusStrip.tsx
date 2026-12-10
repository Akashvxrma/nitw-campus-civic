import { progressStage, type IssueDetail, type IssueStatus, type Severity } from '@nitw/shared';
import { Archive, BadgeCheck, ChevronDown, CircleCheck, CircleDot, Diamond, Eye, RotateCcw, Search, TriangleAlert, Wrench, type LucideIcon } from 'lucide-react';
import { SlaBadge } from '../../components/SlaBadge';
import { CATEGORY_LABELS } from '../map/labels';

// NFR-05: state is never colour alone; every badge pairs an icon with uppercase text.
const STATUS_ICON: Record<IssueStatus, LucideIcon> = {
  Open: CircleDot, Acknowledged: Eye, 'Under review': Search, 'In progress': Wrench, Resolved: CircleCheck, Reopened: RotateCcw, Archived: Archive,
};
const SEVERITY_ICON: Record<Severity, LucideIcon> = { high: TriangleAlert, medium: Diamond, low: ChevronDown };
export const statusSlug = (status: IssueStatus) => status.toLowerCase().replace(/\s+/g, '-');

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function fromNow(time: number): string {
  const minutes = Math.round((time - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  if (Math.abs(minutes) < 2880) return relative.format(Math.round(minutes / 60), 'hour');
  return relative.format(Math.round(minutes / 1440), 'day');
}

export function StatusStrip({ issue }: { issue: IssueDetail }) {
  const StatusIcon = STATUS_ICON[issue.status];
  const SeverityIcon = SEVERITY_ICON[issue.severity];
  return (
    <ul className="strip" aria-label="Status">
      <li className={`badge status-${statusSlug(issue.status)}`}>
        <StatusIcon size={14} /> {issue.status.toUpperCase()}
      </li>
      <li className={`badge sev-${issue.severity}`}>
        <SeverityIcon size={14} /> {issue.severity.toUpperCase()} SEVERITY
      </li>
      <li className="badge">{CATEGORY_LABELS[issue.category].toUpperCase()}</li>
      {issue.verifiedResolved && <li className="badge flag-ok"><BadgeCheck size={14} /> VERIFIED RESOLVED</li>}
      {issue.pendingPhotoProof && <li className="badge flag-warn"><TriangleAlert size={14} /> PENDING PHOTO PROOF</li>}
      {issue.chronicReopen && <li className="badge flag-bad"><RotateCcw size={14} /> CHRONIC REOPEN · TIER {issue.escalationTier}</li>}
      {issue.sla && !issue.sla.closed && <li><SlaBadge sla={issue.sla} /></li>}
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

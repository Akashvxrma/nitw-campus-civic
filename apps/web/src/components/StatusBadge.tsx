import type { IssueStatus, Severity } from '@nitw/shared';
import { Archive, ChevronDown, CircleCheck, CircleDot, Diamond, Eye, RotateCcw, Search, TriangleAlert, Wrench, type LucideIcon } from 'lucide-react';

// NFR-05: state is never colour alone; every badge pairs an icon with uppercase text.
const STATUS_ICON: Record<IssueStatus, LucideIcon> = {
  Open: CircleDot, Acknowledged: Eye, 'Under review': Search, 'In progress': Wrench, Resolved: CircleCheck, Reopened: RotateCcw, Archived: Archive,
};
const SEVERITY_ICON: Record<Severity, LucideIcon> = { high: TriangleAlert, medium: Diamond, low: ChevronDown };

/** `status-in-progress`: sets --tone (tints) and --cap (solid paint) for whatever it is put on. */
export const statusClass = (status: IssueStatus) => `status-${status.toLowerCase().replaceAll(' ', '-')}`;

export function StatusIcon({ status, size = 14 }: { status: IssueStatus; size?: number }) {
  const Icon = STATUS_ICON[status];
  return <Icon size={size} aria-hidden="true" />;
}

export function StatusBadge({ status }: { status: IssueStatus }) {
  return <span className={`badge ${statusClass(status)}`}><StatusIcon status={status} />{status.toUpperCase()}</span>;
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const Icon = SEVERITY_ICON[severity];
  return <span className={`badge sev-${severity}`}><Icon size={14} aria-hidden="true" />{severity.toUpperCase()} SEVERITY</span>;
}

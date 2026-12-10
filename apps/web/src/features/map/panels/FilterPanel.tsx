import { CATEGORIES, ISSUE_STATUSES, SEVERITIES, type IssueStatus } from '@nitw/shared';
import { CATEGORY_LABELS, SEVERITY_COLOURS } from '../labels';
import { activeFilterCount, type Filters, type ViewMode } from '../state';

type Props = { filters: Filters; onChange: (filters: Filters) => void; mode: ViewMode; onMode: (mode: ViewMode) => void };

const MODES: [ViewMode, string][] = [['markers', 'Markers'], ['heatmap', 'Heatmap'], ['zones', 'Zones']];

export function FilterPanel({ filters, onChange, mode, onMode }: Props) {
  const toggle = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    onChange({ ...filters, [key]: filters[key] === value ? undefined : value });
  return (
    <div className="filters">
      <div className="segmented" role="group" aria-label="Map view">
        {MODES.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => onMode(value)}>{label}</button>
        ))}
      </div>
      <label className="field">
        Status
        <select value={filters.status ?? ''} onChange={(e) => onChange({ ...filters, status: (e.target.value || undefined) as IssueStatus | undefined })}>
          <option value="">Any status</option>
          {ISSUE_STATUSES.filter((s) => s !== 'Archived').map((status) => <option key={status}>{status}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>Severity</legend>
        {SEVERITIES.map((severity) => (
          <button key={severity} type="button" className="chip" aria-pressed={filters.severity === severity} onClick={() => toggle('severity', severity)}>
            <i style={{ background: SEVERITY_COLOURS[severity] }} />
            {severity.charAt(0).toUpperCase() + severity.slice(1)}
          </button>
        ))}
      </fieldset>
      <fieldset>
        <legend>Category</legend>
        {CATEGORIES.map((category) => (
          <button key={category} type="button" className="chip" aria-pressed={filters.category === category} onClick={() => toggle('category', category)}>
            {CATEGORY_LABELS[category]}
          </button>
        ))}
      </fieldset>
      {activeFilterCount(filters) > 0 && (
        <button type="button" className="ghost" onClick={() => onChange({})}>Reset filters</button>
      )}
    </div>
  );
}

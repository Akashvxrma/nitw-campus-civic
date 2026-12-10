import { CATEGORIES, ISSUE_STATUSES, SEVERITIES, type IssueStatus } from '@nitw/shared';
import { ChevronDown, Flame, Layers, MapPin, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { CATEGORY_LABELS, SEVERITY_COLOURS } from '../labels';
import { activeFilterCount, type Filters, type ViewMode } from '../state';

type Props = { filters: Filters; onChange: (filters: Filters) => void; mode: ViewMode; onMode: (mode: ViewMode) => void };

const MODES = [['markers', 'Markers', MapPin], ['heatmap', 'Heatmap', Flame], ['zones', 'Zones', Layers]] as const;

export function FilterPanel({ filters, onChange, mode, onMode }: Props) {
  const toggle = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    onChange({ ...filters, [key]: filters[key] === value ? undefined : value });
  // Thirteen categories stay folded away unless one is already applied.
  const [startOpen] = useState(() => !!filters.category);
  return (
    <div className="filters">
      <div className="segmented" role="group" aria-label="Map view">
        {MODES.map(([value, label, Icon]) => (
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => onMode(value)}><Icon size={15} />{label}</button>
        ))}
      </div>
      <label className="field">
        <span className="eyebrow">Status</span>
        <select value={filters.status ?? ''} onChange={(e) => onChange({ ...filters, status: (e.target.value || undefined) as IssueStatus | undefined })}>
          <option value="">Any status</option>
          {ISSUE_STATUSES.filter((s) => s !== 'Archived').map((status) => <option key={status}>{status}</option>)}
        </select>
      </label>
      <fieldset className="severity">
        <legend className="eyebrow">Severity</legend>
        {SEVERITIES.map((severity) => (
          <button key={severity} type="button" className="chip" aria-pressed={filters.severity === severity} onClick={() => toggle('severity', severity)}>
            <i style={{ background: SEVERITY_COLOURS[severity] }} />
            {severity.charAt(0).toUpperCase() + severity.slice(1)}
          </button>
        ))}
      </fieldset>
      <details className="fold" open={startOpen}>
        <summary>
          <span className="eyebrow">Category</span>
          <span className="fold-value">{filters.category ? CATEGORY_LABELS[filters.category] : 'Any'}</span>
          <ChevronDown size={16} />
        </summary>
        <fieldset className="categories">
          <legend className="visually-hidden">Category</legend>
          {CATEGORIES.map((category) => (
            <button key={category} type="button" className="chip" aria-pressed={filters.category === category} onClick={() => toggle('category', category)}>
              {CATEGORY_LABELS[category]}
            </button>
          ))}
        </fieldset>
      </details>
      {activeFilterCount(filters) > 0 && (
        <button type="button" className="ghost" onClick={() => onChange({})}><RotateCcw size={16} />Reset filters</button>
      )}
    </div>
  );
}

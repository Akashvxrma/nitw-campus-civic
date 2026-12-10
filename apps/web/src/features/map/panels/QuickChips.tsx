import { CATEGORIES, ZONE_CODES } from '@nitw/shared';
import { ZONES } from '../campus';
import { CATEGORY_LABELS, ZONE_COLOURS } from '../labels';
import type { Filters } from '../state';

/** The phone's one-tap filters; the full set lives in the bottom sheet. */
export function QuickChips({ filters, onChange }: { filters: Filters; onChange: (filters: Filters) => void }) {
  return (
    <div className="chips" role="group" aria-label="Quick filters">
      {ZONE_CODES.map((code) => (
        <button key={code} type="button" className="pill" aria-pressed={filters.zone === code}
          onClick={() => onChange({ ...filters, zone: filters.zone === code ? undefined : code })}>
          <i style={{ background: ZONE_COLOURS[code] }} />
          {ZONES.features.find((f) => f.properties.code === code)?.properties.short_label}
        </button>
      ))}
      {CATEGORIES.map((category) => (
        <button key={category} type="button" className="pill" aria-pressed={filters.category === category}
          onClick={() => onChange({ ...filters, category: filters.category === category ? undefined : category })}>
          {CATEGORY_LABELS[category]}
        </button>
      ))}
    </div>
  );
}

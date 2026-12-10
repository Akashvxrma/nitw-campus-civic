import { useState, type ReactNode } from 'react';

type Props = { summary: string; detail: ReactNode; activity: ReactNode; filters: ReactNode };

/** Mobile dock: a tapped item takes it over; otherwise it holds activity or filters. */
export function BottomSheet({ summary, detail, activity, filters }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'activity' | 'filters'>('activity');
  const expanded = open || !!detail;
  return (
    <div className={expanded ? 'sheet sheet-open' : 'sheet'}>
      {!detail && (
        <button type="button" className="sheet-handle" aria-expanded={expanded} onClick={() => setOpen(!open)}>
          {summary}
        </button>
      )}
      {expanded && (
        <div className="sheet-body">
          {detail ?? (
            <>
              <div className="segmented" role="group" aria-label="Panel">
                <button type="button" aria-pressed={tab === 'activity'} onClick={() => setTab('activity')}>Activity</button>
                <button type="button" aria-pressed={tab === 'filters'} onClick={() => setTab('filters')}>Filters and zones</button>
              </div>
              {tab === 'activity' ? activity : filters}
            </>
          )}
        </div>
      )}
    </div>
  );
}

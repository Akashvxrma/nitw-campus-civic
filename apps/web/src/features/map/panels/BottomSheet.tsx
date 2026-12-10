import { useRef, useState, type PointerEvent, type ReactNode } from 'react';

type Props = { summary: string; detail: ReactNode; activity: ReactNode; filters: ReactNode };
type Size = 'peek' | 'half' | 'full';

/** Mobile dock: a tapped item takes it over; otherwise it holds activity or filters and can be dragged. */
export function BottomSheet({ summary, detail, activity, filters }: Props) {
  const [size, setSize] = useState<Size>('peek');
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [tab, setTab] = useState<'activity' | 'filters'>('activity');
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef({ y: 0, height: 0, live: false, moved: false });
  const expanded = size !== 'peek' || dragHeight !== null || !!detail;

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    drag.current = { y: e.clientY, height: sheet.current?.offsetHeight ?? 0, live: true, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d.live || (!d.moved && Math.abs(e.clientY - d.y) < 8)) return;
    d.moved = true;
    setDragHeight(Math.max(60, d.height + d.y - e.clientY));
  };
  const up = () => {
    drag.current.live = false;
    if (dragHeight === null) return;
    const share = dragHeight / (sheet.current?.parentElement?.clientHeight || window.innerHeight);
    setSize(share < 0.28 ? 'peek' : share < 0.66 ? 'half' : 'full');
    setDragHeight(null);
  };

  return (
    <div ref={sheet} className="sheet" data-size={detail ? 'detail' : size} style={dragHeight === null ? undefined : { height: dragHeight, transition: 'none' }}>
      {!detail && (
        <button type="button" className="sheet-handle" aria-expanded={expanded} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          // A drag ends with a click too; only a plain tap toggles.
          onClick={() => !drag.current.moved && setSize(size === 'peek' ? 'half' : 'peek')}>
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

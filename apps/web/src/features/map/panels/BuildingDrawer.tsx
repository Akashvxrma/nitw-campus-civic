import type { MapIssues } from '@nitw/shared';
import { Navigation, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { describeBuilding } from '../campus';
import { floorName } from '../labels';
import type { Destination, Selection } from '../state';
import { buildFloors } from './floors';
import { IssueRow } from './IssueRow';

type Props = {
  building: NonNullable<ReturnType<typeof describeBuilding>>;
  issues: MapIssues['features'];
  onClose: () => void;
  onOpen: (selection: Selection) => void;
  onNavigate: (destination: Destination) => void;
  /** The storey to light in the 3D X-ray: hovered or focused first, else the one picked. */
  onStorey: (storey: number | null) => void;
};

export function BuildingDrawer({ building, issues, onClose, onOpen, onNavigate, onStorey }: Props) {
  const here = issues.filter((i) => i.properties.osm_anchor === building.anchor);
  const [picked, setPicked] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const lit = hovered ?? picked;
  useEffect(() => onStorey(lit), [lit, onStorey]);
  useEffect(() => () => onStorey(null), [onStorey]);
  return (
    <section className="drawer" aria-label={building.name}>
      <header>
        <h2>{building.name}</h2>
        <button type="button" className="ghost icon" onClick={onClose} aria-label="Close building"><X size={18} /></button>
      </header>
      <p className="drawer-facts">
        Zone {building.zone}. {building.levels ? `${building.levels} floors.` : 'Floor count not mapped.'} {building.anchor}
      </p>
      {building.notice && <p className="warning">{building.notice}</p>}
      <button
        type="button"
        className="primary"
        onClick={() => onNavigate({ label: building.name, point: building.centroid, anchor: building.anchor })}
      >
        <Navigation size={16} />Navigate
      </button>
      {!here.length && <p className="note">No reports in this building match the current filters.</p>}
      <ol className="section">
        {buildFloors(building.levels, here, building.rooms).map(({ floor, issues: onFloor, rooms }) => (
          <li
            key={floor ?? 'unplaced'}
            className={onFloor.length ? 'storey storey-busy' : 'storey'}
            data-lit={floor !== null && floor === lit}
            onMouseEnter={() => floor !== null && setHovered(floor)}
            onMouseLeave={() => setHovered(null)}
          >
            <h3>
              {floor === null ? 'Floor not given' : (
                <button type="button" className="storey-pick" aria-pressed={picked === floor} onClick={() => setPicked(picked === floor ? null : floor)}
                  onFocus={() => setHovered(floor)} onBlur={() => setHovered(null)}>
                  {floorName(floor)}
                </button>
              )}
            </h3>
            <div>
              {rooms.length > 0 && <p>{rooms.map((r) => r.name ?? (r.room ? `Room ${r.room}` : r.kind)).join(', ')}</p>}
              <ul>
                {onFloor.map((issue) => (
                  <IssueRow key={issue.properties.public_id} issue={issue} onOpen={onOpen} onNavigate={onNavigate} />
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

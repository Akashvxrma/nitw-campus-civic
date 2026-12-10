import { LANDMARK_MAX, ROOM_MAX } from '@nitw/shared';
import type { ResolveResult } from '@nitw/shared/spatial';
import { ArrowRight, LocateFixed } from 'lucide-react';
import { useState } from 'react';
import { floorName } from '../map/labels';
import { floorsOf, isUnnamed, locationProblem, placeName, type Form } from './form';
import type { ReportCampus } from './location/campus-resolver';

type Props = { form: Form; spot: ResolveResult | null; campus: ReportCampus; set: (patch: Partial<Form>) => void; onNext: () => void };

export function LocationStep({ form, spot, campus, set, onNext }: Props) {
  const [gps, setGps] = useState<string | null>(null);
  const problem = locationProblem(form, spot);

  const locate = () => {
    if (!navigator.geolocation) return setGps('This device has no location service. Tap the map instead.');
    setGps('Finding you…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setGps(`Located to within ${Math.round(coords.accuracy)} m. Drag the pin to adjust.`);
        set({ point: [coords.longitude, coords.latitude], floorLevel: null });
      },
      () => setGps('Location is unavailable or blocked. Tap the map to place the pin.'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <>
      <h2>Confirm the location</h2>
      <div className="row">
        <button type="button" onClick={locate}>
          <LocateFixed size={18} />Use my location
        </button>
        <select
          aria-label="Jump to a building"
          value=""
          onChange={(e) => set({ point: campus.pointOf(e.target.value), floorLevel: null })}
        >
          <option value="">Pick a building…</option>
          {campus.named.map((b) => (
            <option key={b.anchor} value={b.anchor}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      {gps && <p className="hint" role="status">{gps}</p>}
      {spot?.inside_campus && (
        <dl className="readout" aria-live="polite">
          <dt>Zone</dt>
          <dd>{spot.zone_code}</dd>
          <dt>{spot.osm_anchor ? 'Building or place' : 'Place'}</dt>
          <dd>{placeName(spot)}</dd>
        </dl>
      )}
      {spot && floorsOf(spot) > 0 && (
        <label>
          Floor
          <select value={form.floorLevel ?? ''} onChange={(e) => set({ floorLevel: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">Not sure or outside</option>
            {Array.from({ length: floorsOf(spot) }, (_, floor) => (
              <option key={floor} value={floor}>
                {floorName(floor)}
              </option>
            ))}
          </select>
        </label>
      )}
      {spot?.inside_campus && (
        <label>
          Room or wing (optional)
          <input value={form.roomLabel} maxLength={ROOM_MAX} onChange={(e) => set({ roomLabel: e.target.value })} />
        </label>
      )}
      {spot && isUnnamed(spot) && (
        <label>
          Nearby landmark
          <input value={form.landmarkNote} maxLength={LANDMARK_MAX} onChange={(e) => set({ landmarkNote: e.target.value })} />
        </label>
      )}
      {problem && <p className={spot && !spot.inside_campus ? 'problem' : 'hint'} role="status">{problem}</p>}
      <button type="button" className="primary" disabled={problem !== null} onClick={onNext}>
        Add details<ArrowRight size={18} />
      </button>
    </>
  );
}

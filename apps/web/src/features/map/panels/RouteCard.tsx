import { Bike, Footprints, X } from 'lucide-react';
import { floorName } from '../labels';
import type { RouteState } from '../useRoute';

export function RouteCard({ state }: { state: RouteState }) {
  const { destination, route, profile, origin, outside } = state;
  if (!destination) return null;
  const [lng, lat] = destination.point;
  const guidance = [destination.floor != null && floorName(destination.floor), destination.room].filter(Boolean).join(', ');
  return (
    <section className="route-card" aria-label="Directions">
      <header>
        <div>
          <h2 title={destination.label}>To {destination.label}</h2>
          {outside ? (
            <p role="status">
              You are outside the campus.{' '}
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${profile === 'walk' ? 'walking' : 'bicycling'}`}
                target="_blank"
                rel="noreferrer"
              >
                Open in Google Maps
              </a>
            </p>
          ) : route ? (
            <p className="route-eta" role="status">
              <strong>{route.minutes} min</strong> {Math.round(route.distance)} m by {profile === 'walk' ? 'foot' : 'cycle'}
            </p>
          ) : (
            <p role="status">No mapped path reaches this place.</p>
          )}
        </div>
        <button type="button" className="ghost icon" onClick={state.clear} aria-label="Close directions"><X size={18} /></button>
      </header>
      <div className="segmented" role="group" aria-label="Travel by">
        {(['walk', 'cycle'] as const).map((option) => (
          <button key={option} type="button" aria-pressed={profile === option} onClick={() => state.setProfile(option)}>
            {option === 'walk' ? <Footprints size={15} /> : <Bike size={15} />}
            {option === 'walk' ? 'Walk' : 'Cycle'}
          </button>
        ))}
      </div>
      <div className="segmented" role="group" aria-label="Start from">
        <button type="button" aria-pressed={origin.kind !== 'me'} onClick={state.useGate}>From Main Gate</button>
        <button type="button" aria-pressed={origin.kind === 'me'} onClick={state.locate}>From my location</button>
      </div>
      {origin.kind === 'locating' && <p role="status">Finding your location…</p>}
      {origin.kind === 'denied' && <p role="alert">Location is unavailable, so this starts at the Main Gate.</p>}
      {guidance && <p>Then go to {guidance}.</p>}
    </section>
  );
}

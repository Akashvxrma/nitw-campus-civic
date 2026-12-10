import { centroid } from '@nitw/shared/spatial';
import { ZONES, describeBuilding, type Campus } from '../campus';

/** For devices without WebGL: the same campus as a list, grouped by zone. */
export function FallbackList({ campus, onSelect }: { campus: Campus; onSelect: (anchor: string) => void }) {
  const buildings = campus.data.buildings.features
    .filter((f) => f.properties.name && centroid(f.geometry))
    .flatMap((f) => describeBuilding(campus, f.properties['@id']) ?? []);
  return (
    <div className="fallback">
      <p role="status">This device cannot draw the map, so places are listed by zone.</p>
      {ZONES.features.map(({ properties: zone }) => (
        <section key={zone.code}>
          <h2>{zone.name}</h2>
          <ul>
            {buildings.filter((b) => b.zone === zone.code).map((b) => (
              <li key={b.anchor}>
                <button type="button" className="ghost" onClick={() => onSelect(b.anchor)}>
                  {b.name} ({b.centroid[1].toFixed(5)}, {b.centroid[0].toFixed(5)})
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

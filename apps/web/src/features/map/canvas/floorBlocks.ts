// FR-01: in 3D, a floor-tagged report stands at floor_level * LEVEL_M, so storeys of tall hostels separate.
import { LEVEL_M, type MapIssues, type Severity } from '@nitw/shared';

/** Half the block's side, its height inside one 3.2 m storey, and its lift off the slab. */
export const BLOCK = { halfM: 1.4, heightM: 1.8, liftM: 0.4 } as const;
const M_PER_DEG_LAT = 111_320;

type Issue = MapIssues['features'][number];
export type FloorBlock = {
  type: 'Feature';
  geometry: { type: 'Polygon'; coordinates: [number, number][][] };
  properties: { public_id: string; anchor: string; severity: Severity; floor: number; base: number; top: number };
};

export const floorBase = (floor: number) => floor * LEVEL_M + BLOCK.liftM;

/** A small square around each report's own point, raised to its storey. Reports without a floor stay on the ground pins. */
export function floorBlocks(issues: Issue[]): { type: 'FeatureCollection'; features: FloorBlock[] } {
  const features = issues.flatMap(({ geometry, properties: p }): FloorBlock[] => {
    if (p.floor_level === null) return [];
    const [lng, lat] = geometry.coordinates;
    const dLat = BLOCK.halfM / M_PER_DEG_LAT;
    const dLng = BLOCK.halfM / (M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
    const ring: [number, number][] = [
      [lng - dLng, lat - dLat],
      [lng + dLng, lat - dLat],
      [lng + dLng, lat + dLat],
      [lng - dLng, lat + dLat],
      [lng - dLng, lat - dLat],
    ];
    const base = floorBase(p.floor_level);
    return [{
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: { public_id: p.public_id, anchor: p.osm_anchor ?? '', severity: p.severity, floor: p.floor_level, base, top: base + BLOCK.heightM },
    }];
  });
  return { type: 'FeatureCollection', features };
}

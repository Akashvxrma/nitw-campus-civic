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

/** A floor-tagged report in the X-rayed building, drawn as a three.js beacon above its storey. */
export type FloorBeacon = { publicId: string; position: [number, number]; floor: number; severity: Severity };

/** The X-rayed building's floor-tagged reports, lowest storey first, capped to the floors it has. */
export function floorBeacons(issues: Issue[], anchor: string, levels: number): FloorBeacon[] {
  return issues
    .flatMap(({ geometry, properties: p }) => {
      const floor = p.floor_level;
      if (p.osm_anchor !== anchor || floor === null || floor < 0 || floor >= levels) return [];
      return [{ publicId: p.public_id, position: geometry.coordinates as [number, number], floor, severity: p.severity }];
    })
    .sort((a, b) => a.floor - b.floor || a.publicId.localeCompare(b.publicId));
}

/** MapLibre's 512 px tiles: metres per screen pixel at `zoom` and latitude `lat`. */
const metresPerPixel = (zoom: number, lat: number) => (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

/** A beacon's half width: never smaller than the click block, and at least `minPx` on screen at any zoom. */
export const beaconHalfM = (zoom: number, lat: number, minPx = 10) => Math.max(BLOCK.halfM * 1.25, minPx * metresPerPixel(zoom, lat));

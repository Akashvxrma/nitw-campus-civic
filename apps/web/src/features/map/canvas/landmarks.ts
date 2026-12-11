// Pure placement maths and manifest loading for the 3D landmarks. No three.js here: this module ships in
// the main chunk; everything that touches three lives behind the dynamic import in useThreeD.
import { landmarkManifestSchema, type LandmarkManifest } from '@nitw/shared';
import type { Geometry, Position } from '@nitw/shared/spatial';
import { MercatorCoordinate, type FilterSpecification } from 'maplibre-gl';

export const MESH_LAYER = 'buildings-3d-meshes';
export const EXTRUSION_LAYER = 'buildings-3d';
const MANIFEST_URL = '/models/campus/manifest.json';

export async function loadManifest(): Promise<LandmarkManifest> {
  const response = await fetch(MANIFEST_URL);
  if (!response.ok) throw new Error(`Landmark manifest failed to load (${response.status})`);
  return landmarkManifestSchema.parse(await response.json());
}

/**
 * Column-major matrix from scene metres (x east, y north, z up) around `origin` to MapLibre Mercator units.
 * Multiplied into the projection on the CPU in float64, so the GPU only ever sees small local metres.
 */
export function sceneMatrix(origin: Position): number[] {
  const o = MercatorCoordinate.fromLngLat(origin, 0);
  const s = o.meterInMercatorCoordinateUnits();
  return [s, 0, 0, 0, 0, -s, 0, 0, 0, 0, s, 0, o.x, o.y, o.z, 1];
}

/** Where a lng/lat at `altitudeM` above ground sits in the scene's local metres. */
export function localOffset(origin: Position, point: Position, altitudeM = 0): [number, number, number] {
  const o = MercatorCoordinate.fromLngLat(origin, 0);
  const p = MercatorCoordinate.fromLngLat(point, altitudeM);
  const s = o.meterInMercatorCoordinateUnits();
  return [(p.x - o.x) / s, -(p.y - o.y) / s, (p.z - o.z) / s];
}

/** A footprint's rings (outer first, then courtyards) in metres east/north of `centre`, closing point dropped. */
export function footprintRings(geometry: Geometry, centre: Position): Position[][] {
  const polygon = geometry.type === 'Polygon' ? geometry.coordinates : geometry.type === 'MultiPolygon' ? geometry.coordinates[0] : undefined;
  return (polygon ?? []).map((ring) => ring.slice(0, -1).map((point) => localOffset(centre, point).slice(0, 2) as Position));
}

/**
 * The upstream `buildings-3d` filter minus the given buildings, so a hand-modelled mesh (or an X-ray shell)
 * never z-fights with the extrusion it replaces. Sorted so the same set always yields the same filter.
 */
export function exclusionFilter(base: FilterSpecification | null, ids: Iterable<string>): FilterSpecification | null {
  const hidden = [...new Set(ids)].sort();
  if (!hidden.length) return base;
  const keep: FilterSpecification = ['!', ['in', ['get', '@id'], ['literal', hidden]]];
  // Upstream's ['has', 'building'] is valid in both filter syntaxes; the type union only admits one per 'all'.
  return base ? (['all', base, keep] as FilterSpecification) : keep;
}

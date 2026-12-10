import type { SnapType } from '../constants';
import { describeAssets, displayName, zoneAt } from './assets';
import { CAMPUS_BOUNDS, contains, distanceToPath, lines, metres } from './nitw-geo.js';
import type { Geometry, Position, ResolveResult, SpatialData } from './types';

export const SNAP_RADIUS_M = { building: 25, amenity: 15, road: 25 } as const;

const OUTSIDE: ResolveResult = {
  inside_campus: false,
  zone_code: null,
  osm_anchor: null,
  snap_type: null,
  name: null,
  building_levels: null,
  is_abandoned: false,
};

/** Metres from a point to a feature; zero when the point is inside an area. */
function distanceTo(geometry: Geometry, point: Position): number {
  if (geometry.type === 'Point') return metres(point, geometry.coordinates);
  if (contains(geometry, point)) return 0;
  const rings =
    geometry.type === 'Polygon' ? geometry.coordinates
    : geometry.type === 'MultiPolygon' ? geometry.coordinates.flat()
    : lines(geometry);
  return Math.min(...rings.map((ring) => distanceToPath(point, ring)));
}

export function createSpatialResolver(data: SpatialData) {
  const assets = [...describeAssets(data).values()];
  const buildings = assets.filter((a) => a.assetType === 'BUILDING');
  // Landuse polygons are too broad to snap to; courts, lawns and point amenities are not.
  const amenities = assets.filter((a) => a.assetType === 'AMENITY' && !a.category?.match(/residential|grass|religious/));
  const roads = assets.filter((a) => a.assetType === 'ROAD');

  const isInsideCampus = ([lng, lat]: Position): boolean => {
    const [[west, south], [east, north]] = CAMPUS_BOUNDS;
    if (lng < west || lng > east || lat < south || lat > north) return false;
    return data.boundary.features.some((f) => contains(f.geometry, [lng, lat]));
  };

  const nearest = (candidates: typeof assets, point: Position, within: number) =>
    candidates
      .map((asset) => ({ asset, distance: distanceTo(asset.geometry, point) }))
      .filter((c) => c.distance <= within)
      // Nested footprints tie at zero: the smaller outline is the more specific one.
      .sort((a, b) => a.distance - b.distance || extent(a.asset.geometry) - extent(b.asset.geometry))[0]?.asset;

  function snap(point: Position): { asset?: (typeof assets)[number]; snapType: SnapType } {
    // Entrances are nodes of a building outline, so outline distance covers them too.
    const inside = nearest(buildings, point, 0);
    if (inside) return { asset: inside, snapType: 'INSIDE_BUILDING' };
    const near = nearest(buildings, point, SNAP_RADIUS_M.building);
    if (near) return { asset: near, snapType: 'NEAR_BUILDING' };
    const amenity = nearest(amenities, point, SNAP_RADIUS_M.amenity);
    if (amenity) return { asset: amenity, snapType: 'AMENITY' };
    const road = nearest(roads, point, SNAP_RADIUS_M.road);
    if (road) return { asset: road, snapType: 'ROAD' };
    return { snapType: 'OPEN_ZONE' };
  }

  function resolve(point: Position): ResolveResult {
    if (!isInsideCampus(point)) return OUTSIDE;
    const zone = zoneAt(data, point);
    const { asset, snapType } = snap(point);
    return {
      inside_campus: true,
      zone_code: zone,
      osm_anchor: asset?.osmAnchor ?? null,
      snap_type: snapType,
      name: asset ? displayName(asset) : null,
      building_levels: asset?.assetType === 'BUILDING' ? asset.levels : null,
      is_abandoned: asset?.isAbandoned ?? false,
    };
  }

  return { resolve, isInsideCampus };
}

/** Bounding-box area in square degrees; only used to rank overlapping footprints. */
function extent(geometry: Geometry): number {
  const flat = JSON.stringify(geometry.coordinates).match(/-?[\d.]+/g)?.map(Number) ?? [];
  const xs = flat.filter((_, i) => i % 2 === 0);
  const ys = flat.filter((_, i) => i % 2 === 1);
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
}

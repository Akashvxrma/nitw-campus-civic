import type { PublicIdZoneCode } from '../constants';
import { centroid, contains } from './nitw-geo.js';
import type { AssetType, OsmProperties, Position, SpatialAsset, SpatialData } from './types';

export const CAMP_ZONE = {
  code: 'CAMP',
  name: 'Campus General / Border Sliver',
  short_label: 'Campus',
  display_order: 8,
} as const;

/** CAMP only covers slivers the sector polygons miss; callers check the perimeter first. */
export function zoneAt(data: Pick<SpatialData, 'zones'>, point: Position): PublicIdZoneCode {
  return data.zones.features.find((z) => contains(z.geometry, point))?.properties.code ?? CAMP_ZONE.code;
}

export function unnamedLabel(assetType: AssetType, zone: PublicIdZoneCode, anchor: string): string {
  const kind = assetType === 'BUILDING' ? 'Building' : assetType === 'ROAD' ? 'Road' : 'Place';
  return `Unnamed ${kind} (Zone: ${zone}, Anchor: ${anchor})`;
}

export const displayName = (asset: SpatialAsset): string =>
  asset.overrideName ?? asset.osmName ?? unnamedLabel(asset.assetType, asset.zoneCode, asset.osmAnchor);

const levelsOf = (p: OsmProperties): number | null => {
  const levels = Number.parseInt(p['building:levels'] ?? '', 10);
  return Number.isInteger(levels) && levels > 0 ? levels : null;
};

/** Every mapped feature as one civic asset, keyed by OSM id. Buildings win a duplicate id. */
export function describeAssets(data: SpatialData): Map<string, SpatialAsset & { geometry: SpatialData['buildings']['features'][number]['geometry'] }> {
  const overrides = new Map(data.overrides.map((o) => [o.anchor, o]));
  const places = new Map((data.places ?? []).map((p) => [p.anchor, p]));
  const assets: ReturnType<typeof describeAssets> = new Map();
  const sources = [
    [data.buildings, (p: OsmProperties): AssetType => (p.building ? 'BUILDING' : 'AMENITY')],
    [data.amenities, (): AssetType => 'AMENITY'],
    [data.roads, (): AssetType => 'ROAD'],
  ] as const;

  for (const [collection, typeOf] of sources) {
    for (const { geometry, properties: p } of collection.features) {
      const point = centroid(geometry);
      const anchor = p['@id'];
      if (!point || assets.has(anchor)) continue;
      const override = overrides.get(anchor);
      assets.set(anchor, {
        osmAnchor: anchor,
        assetType: typeOf(p),
        zoneCode: zoneAt(data, point),
        osmName: p.name ?? null,
        overrideName: override?.name ?? null,
        aliases: [p.short_name, p.alt_name, ...(places.get(anchor)?.aliases ?? [])].filter((a): a is string => !!a),
        category: p.building ?? p.leisure ?? p.amenity ?? p.highway ?? p.landuse ?? null,
        levels: levelsOf(p),
        isAbandoned: override?.abandoned ?? (p.abandoned === 'yes' || p.disused === 'yes'),
        centroid: point,
        geometry,
      });
    }
  }
  return assets;
}

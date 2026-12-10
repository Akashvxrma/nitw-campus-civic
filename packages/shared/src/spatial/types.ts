import type { PublicIdZoneCode, SnapType, ZoneCode } from '../constants';

export type Position = [number, number];
export type Geometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | { type: 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] };
export type Feature<P> = { type: 'Feature'; geometry: Geometry; properties: P };
export type FeatureCollection<P> = { type: 'FeatureCollection'; features: Feature<P>[] };

export type OsmProperties = { '@id': string; [tag: string]: string | undefined };
export type OsmCollection = FeatureCollection<OsmProperties>;

export type ZoneProperties = { code: ZoneCode; name: string; short_label: string; display_order: number };
export type ZoneCollection = FeatureCollection<ZoneProperties>;

export type AssetOverride = {
  anchor: string;
  name?: string;
  tags?: Record<string, string>;
  abandoned?: boolean;
  notice?: string;
  reason: string;
};

export type SpatialData = {
  boundary: OsmCollection;
  zones: ZoneCollection;
  buildings: OsmCollection;
  roads: OsmCollection;
  amenities: OsmCollection;
  overrides: AssetOverride[];
  places?: { anchor: string; aliases?: string[] }[];
};

export type AssetType = 'BUILDING' | 'ROAD' | 'AMENITY';

export type SpatialAsset = {
  osmAnchor: string;
  assetType: AssetType;
  zoneCode: PublicIdZoneCode;
  osmName: string | null;
  overrideName: string | null;
  aliases: string[];
  category: string | null;
  levels: number | null;
  isAbandoned: boolean;
  centroid: Position;
};

export type ResolveResult = {
  inside_campus: boolean;
  zone_code: PublicIdZoneCode | null;
  osm_anchor: string | null;
  snap_type: SnapType | null;
  name: string | null;
  building_levels: number | null;
  is_abandoned: boolean;
};

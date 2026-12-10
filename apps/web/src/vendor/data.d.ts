import type { OsmCollection, Position } from '@nitw/shared/spatial';

export type TagFix = { anchor: string; tags?: Record<string, string | null> };
export type Room = { anchor: string; floor: number; kind?: string; room?: string; name?: string };
export type CampusFiles = {
  categories: Record<string, { label: string; color: string }>;
  places: { anchor: string; aliases?: string[]; popular?: number }[];
  paths: OsmCollection;
  features: OsmCollection;
  rooms: Room[];
  construction: unknown[];
  tags: TagFix[];
  buildings: OsmCollection;
  roads: OsmCollection;
  amenities: OsmCollection;
  entrances: OsmCollection;
};
export type CampusData = Pick<CampusFiles, 'categories' | 'paths' | 'features' | 'rooms' | 'buildings' | 'roads' | 'amenities'> & {
  /** Anchor to routable doorway coordinates. */
  entrances: Map<string, Position[]>;
};
export declare function deriveData(files: CampusFiles): CampusData;

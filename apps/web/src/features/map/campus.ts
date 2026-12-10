import overridesJson from '@nitw/shared/data/asset_display_overrides.json';
import zonesJson from '@nitw/shared/data/zones.json';
import {
  centroid,
  unnamedLabel,
  zoneAt,
  type AssetOverride,
  type Position,
  type ZoneCollection,
} from '@nitw/shared/spatial';
import { deriveData, type CampusData, type CampusFiles, type TagFix } from '../../vendor/data.js';
import { buildIndex, type SearchEntry } from '../../vendor/search.js';

export const ZONES = zonesJson as unknown as ZoneCollection;
const OVERRIDES = overridesJson as AssetOverride[];
const MAIN_GATE = 'node/4638382427';

const FILES: Record<keyof CampusFiles, string> = {
  categories: 'categories.json',
  places: 'curated/places.json',
  paths: 'curated/paths.json',
  features: 'curated/features.json',
  rooms: 'curated/rooms.json',
  construction: 'curated/construction.json',
  tags: 'curated/tags.json',
  buildings: 'raw/buildings.json',
  roads: 'raw/roads.json',
  amenities: 'raw/amenities.json',
  entrances: 'raw/entrances.json',
};

export type Campus = { data: CampusData; index: SearchEntry[]; mainGate: Position | null };

/** Civic display overrides join upstream tag fixes, so every vendor function sees both. */
export function mergeTags(upstream: TagFix[]): TagFix[] {
  const byAnchor = new Map(upstream.map((t) => [t.anchor, t]));
  for (const o of OVERRIDES) {
    const tags = { ...byAnchor.get(o.anchor)?.tags, ...o.tags, ...(o.name ? { name: o.name } : {}) };
    byAnchor.set(o.anchor, { anchor: o.anchor, tags });
  }
  return [...byAnchor.values()];
}

export function buildCampus(files: CampusFiles): Campus {
  const data = deriveData({ ...files, tags: mergeTags(files.tags) });
  const gate = files.amenities.features.concat(files.entrances.features).find((f) => f.properties['@id'] === MAIN_GATE);
  return { data, index: buildIndex(data), mainGate: gate ? centroid(gate.geometry) : null };
}

export async function loadCampus(): Promise<Campus> {
  const entries = await Promise.all(
    Object.entries(FILES).map(async ([key, path]) => {
      const response = await fetch(`/nitw/data/${path}`);
      if (!response.ok) throw new Error(`Campus map file ${path} failed to load (${response.status})`);
      return [key, await response.json()] as const;
    }),
  );
  return buildCampus(Object.fromEntries(entries) as unknown as CampusFiles);
}

/** Display facts for one mapped building or area, or null when the id is unknown. */
export function describeBuilding(campus: Campus, anchor: string) {
  const feature = campus.data.buildings.features.find((f) => f.properties['@id'] === anchor);
  const point = feature && centroid(feature.geometry);
  if (!feature || !point) return null;
  const zone = zoneAt({ zones: ZONES }, point);
  const levels = Number.parseInt(feature.properties['building:levels'] ?? '', 10);
  return {
    anchor,
    name: feature.properties.name ?? unnamedLabel('BUILDING', zone, anchor),
    zone,
    levels: levels > 0 ? levels : null,
    centroid: point,
    geometry: feature.geometry,
    gates: campus.data.entrances.get(anchor),
    rooms: campus.data.rooms.filter((r) => r.anchor === anchor),
    notice: OVERRIDES.find((o) => o.anchor === anchor)?.notice ?? null,
  };
}

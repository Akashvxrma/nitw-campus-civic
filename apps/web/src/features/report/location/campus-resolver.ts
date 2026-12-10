// The server's resolver, run on the same files in the browser so it works offline. Data comes from /nitw/.
import overrides from '@nitw/shared/data/asset_display_overrides.json';
import zones from '@nitw/shared/data/zones.json';
import {
  centroid, createPatrolFence, createSpatialResolver, describeAssets, displayName,
  type AssetOverride, type OsmCollection, type Position, type SpatialData, type ZoneCollection,
} from '@nitw/shared/spatial';

async function file(name: string): Promise<OsmCollection> {
  const res = await fetch(`/nitw/data/raw/${name}.json`);
  if (!res.ok) throw new Error(`Campus map file ${name} failed to load (${res.status})`);
  return (await res.json()) as OsmCollection;
}

export async function loadReportCampus() {
  const [boundary, buildings, roads, amenities] = await Promise.all(['boarder', 'buildings', 'roads', 'amenities'].map(file));
  const data: SpatialData = {
    boundary: boundary!, buildings: buildings!, roads: roads!, amenities: amenities!,
    zones: zones as unknown as ZoneCollection,
    overrides: overrides as AssetOverride[],
  };
  const assets = describeAssets(data);
  const named = [...assets.values()]
    .filter((a) => a.assetType === 'BUILDING' && (a.overrideName ?? a.osmName))
    .map((a) => ({ anchor: a.osmAnchor, name: displayName(a) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    resolve: createSpatialResolver(data).resolve,
    /** FR-19: where the patrol camera may run. */
    fence: createPatrolFence(data),
    named,
    pointOf: (anchor: string): Position | null => {
      const asset = assets.get(anchor);
      return asset ? centroid(asset.geometry) : null;
    },
  };
}

export type ReportCampus = Awaited<ReturnType<typeof loadReportCampus>>;

import type { D1Database } from '@cloudflare/workers-types';
import { campusData } from '@nitw/shared/campus';
import { CAMP_ZONE, centroid, describeAssets, type Geometry, type Position } from '@nitw/shared/spatial';
import { listOverrides } from '../admin-spatial/repository';
import { upsertSpatial } from './seed-repository';

function bboxOf(geometry: Geometry): [number, number, number, number] {
  const flat = (geometry.coordinates as unknown[]).flat(Infinity) as number[];
  const lngs = flat.filter((_, i) => i % 2 === 0);
  const lats = flat.filter((_, i) => i % 2 === 1);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

function zoneRows(now: Date) {
  const perimeter = campusData.boundary.features[0];
  if (!perimeter) throw new Error('boarder.json has no campus polygon');
  const sectors = campusData.zones.features.map((z) => ({ ...z.properties, geometry: z.geometry }));
  return [...sectors, { ...CAMP_ZONE, geometry: perimeter.geometry }].map((z) => {
    const [lng, lat] = centroid(z.geometry) as Position;
    return {
      zoneCode: z.code,
      name: z.name,
      shortLabel: z.short_label,
      geojsonPolygon: z.geometry,
      centroidLat: lat,
      centroidLng: lng,
      bbox: bboxOf(z.geometry),
      displayOrder: z.display_order,
      updatedAt: now,
    };
  });
}

/** Idempotent: rows are keyed by zone code and OSM id, and re-running only rewrites changes. */
export async function seedSpatial(db: D1Database, sourceSha: string, now = new Date()) {
  const zones = zoneRows(now);
  const assets = [...describeAssets(campusData).values()].map((a) => ({
    osmAnchor: a.osmAnchor,
    assetType: a.assetType,
    zoneCode: a.zoneCode,
    osmName: a.osmName,
    overrideName: a.overrideName,
    aliases: a.aliases,
    buildingCategory: a.category,
    levels: a.levels,
    isAbandoned: a.isAbandoned,
    centroidLng: a.centroid[0],
    centroidLat: a.centroid[1],
    lastSyncedSha: sourceSha,
  }));
  // Local names saved from /admin/spatial win over the bundled ones, so a re-seed keeps them.
  const local = new Map((await listOverrides(db)).map((o) => [o.osmAnchor, o]));
  const merged = assets.map((a) => {
    const mine = local.get(a.osmAnchor);
    return mine ? { ...a, overrideName: mine.name ?? a.overrideName, aliases: [...new Set([...(a.aliases ?? []), ...mine.aliases])] } : a;
  });
  await upsertSpatial(db, zones, merged);
  return { zones: zones.length, assets: assets.length };
}

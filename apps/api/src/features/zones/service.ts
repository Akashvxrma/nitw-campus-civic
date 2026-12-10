// FR-22: zone and building accountability profiles with their "Know your zone" ladder.
import { isClosed, NotFoundError, type BlockCard, type BlockProfile, type ProfileIssue, type PublicIdZoneCode, type ZoneProfile } from '@nitw/shared';
import { campusData } from '@nitw/shared/campus';
import type { D1Database } from '@cloudflare/workers-types';
import { eq } from 'drizzle-orm';
import { findLadder, toPublicContact } from '../../shared/db/contacts';
import { findProfileRows, findMetricRows, type ProfileRow } from '../../shared/db/metric-rows';
import { issues } from '../../shared/db/schema';
import { scorecard } from '../../shared/metrics';
import { locationNameOf } from '../issues/service';
import { zoneScores } from '../pulse/service';
import { findAsset, findBuildings, findZone } from './repository';

const ACTIVE_MAX = 100;
const SOLVED_MAX = 20;
/** FR-22 edge case: decommissioned buildings are the Estate Office's, whatever sector they stand in. */
const ESTATE_ZONE: PublicIdZoneCode = 'UTIL';

const toIssue = (r: ProfileRow): ProfileIssue => ({
  publicId: r.publicId, title: r.title, category: r.category, severity: r.severity, status: r.status, floorLevel: r.floorLevel,
  locationName: locationNameOf(r.asset), observationCount: r.observationCount, createdAt: r.createdAt.getTime(), resolvedAt: r.resolvedAt?.getTime() ?? null,
});

function split(rows: ProfileRow[]) {
  return {
    scorecard: scorecard(rows),
    active: rows.filter((r) => !isClosed(r.status)).sort((a, b) => b.observationCount - a.observationCount).slice(0, ACTIVE_MAX).map(toIssue),
    solved: rows.filter((r) => isClosed(r.status)).sort((a, b) => (b.resolvedAt?.getTime() ?? 0) - (a.resolvedAt?.getTime() ?? 0)).slice(0, SOLVED_MAX).map(toIssue),
  };
}

export async function getZones(db: D1Database) {
  return { zones: await zoneScores(db, await findMetricRows(db), Date.now()) };
}

export async function getZoneProfile(db: D1Database, zoneCode: PublicIdZoneCode): Promise<ZoneProfile> {
  const zone = await findZone(db, zoneCode);
  if (!zone) throw new NotFoundError('Zone not found');
  const [rows, buildings, ladder] = await Promise.all([findProfileRows(db, eq(issues.zoneCode, zoneCode)), findBuildings(db, zoneCode), findLadder(db, zoneCode, '')]);
  const blocks: BlockCard[] = buildings
    .flatMap((b) => {
      const here = rows.filter((r) => r.osmAnchor === b.osmAnchor);
      const name = b.overrideName ?? b.osmName;
      // Unnamed polygons appear only once something is filed on them.
      if (!name && !here.length) return [];
      const open = here.filter((r) => !isClosed(r.status)).length;
      return [{ osmAnchor: b.osmAnchor, name: name ?? locationNameOf(here[0]!.asset)!, open, total: here.length, isAbandoned: b.isAbandoned }];
    })
    .sort((a, b) => b.open - a.open || b.total - a.total || a.name.localeCompare(b.name));
  return { zoneCode, name: zone.name, ...split(rows), blocks, contacts: ladder.map(toPublicContact) };
}

export async function getBlockProfile(db: D1Database, osmAnchor: string): Promise<BlockProfile> {
  const asset = await findAsset(db, osmAnchor);
  if (!asset || asset.assetType !== 'BUILDING') throw new NotFoundError('Building not found');
  const zoneCode = asset.zoneCode as PublicIdZoneCode;
  const [rows, ladder] = await Promise.all([
    findProfileRows(db, eq(issues.osmAnchor, osmAnchor)),
    findLadder(db, asset.isAbandoned ? ESTATE_ZONE : zoneCode, ''),
  ]);
  return {
    osmAnchor, zoneCode, name: locationNameOf(asset)!, levels: asset.levels, aliases: asset.aliases ?? [], isAbandoned: asset.isAbandoned,
    notice: campusData.overrides.find((o) => o.anchor === osmAnchor)?.notice ?? null,
    ...split(rows), contacts: ladder.map(toPublicContact),
  };
}

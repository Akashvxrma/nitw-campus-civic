// FR-20: campus pulse. Aggregates only; no row leaves this service.
import { CAMP_ZONE } from '@nitw/shared/spatial';
import type { PublicIdZoneCode, Pulse, PulseQuery, ZoneScore } from '@nitw/shared';
import type { D1Database } from '@cloudflare/workers-types';
import { findMetricRows, type MetricRow } from '../../shared/db/metric-rows';
import { scorecard, weeklySeries } from '../../shared/metrics';
import { listZones } from '../spatial/repository';

/** The seven sectors always; the border sliver only once something is filed there. Best SLA first, unmeasured last. */
export async function zoneScores(db: D1Database, rows: MetricRow[], now: number): Promise<ZoneScore[]> {
  const zones = await listZones(db);
  return zones
    .map((z) => ({ zoneCode: z.code as PublicIdZoneCode, name: z.name, ...scorecard(rows.filter((r) => r.zoneCode === z.code), now) }))
    .filter((z) => z.zoneCode !== CAMP_ZONE.code || z.total > 0)
    .sort((a, b) => (b.slaMetPct ?? -1) - (a.slaMetPct ?? -1) || b.open - a.open);
}

export async function getPulse(db: D1Database, { zone, category }: PulseQuery, now = Date.now()): Promise<Pulse> {
  const all = await findMetricRows(db);
  const inCategory = category ? all.filter((r) => r.category === category) : all;
  const selected = zone ? inCategory.filter((r) => r.zoneCode === zone) : inCategory;
  return { generatedAt: now, kpis: scorecard(selected, now), weekly: weeklySeries(selected, now), zones: await zoneScores(db, inCategory, now) };
}

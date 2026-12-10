// FR-21: thematic audits and the open CSV. Exactly CSV_COLUMNS leave the database: no people, no free text.
import { CSV_COLUMNS, CSV_PAGE, isClosed, type PublicIdZoneCode, type ReportTopic, type TopicReport } from '@nitw/shared';
import type { D1Database } from '@cloudflare/workers-types';
import { csvLine } from '../../shared/csv';
import { logger } from '../../shared/logger';
import { slaOf } from '../../shared/sla-view';
import { locationNameOf } from '../issues/service';
import { findExportPage, findTopicRows, type Cursor } from './repository';

export async function getTopicReport(db: D1Database, topic: ReportTopic): Promise<TopicReport> {
  const rows = await findTopicRows(db, topic);
  const zones = new Map<string, TopicReport['byZone'][number]>();
  const blocks = new Map<string, TopicReport['byBlock'][number]>();
  for (const row of rows) {
    const open = isClosed(row.status) ? 0 : 1;
    const zone = zones.get(row.zoneCode) ?? { zoneCode: row.zoneCode as PublicIdZoneCode, total: 0, open: 0 };
    zones.set(row.zoneCode, { ...zone, total: zone.total + 1, open: zone.open + open });
    if (!row.osmAnchor || row.asset?.assetType !== 'BUILDING') continue;
    const block = blocks.get(row.osmAnchor) ?? { osmAnchor: row.osmAnchor, name: locationNameOf(row.asset) ?? row.osmAnchor, total: 0, open: 0 };
    blocks.set(row.osmAnchor, { ...block, total: block.total + 1, open: block.open + open });
  }
  const open = rows.filter((r) => !isClosed(r.status)).length;
  const ranked = <T extends { total: number; open: number }>(items: Iterable<T>) => [...items].sort((a, b) => b.open - a.open || b.total - a.total);
  return { topic, total: rows.length, open, resolved: rows.length - open, byZone: ranked(zones.values()), byBlock: ranked(blocks.values()).slice(0, 10) };
}

type ExportRow = Awaited<ReturnType<typeof findExportPage>>[number];
const iso = (date: Date | null) => date?.toISOString() ?? null;

const line = (r: ExportRow, now: number) =>
  csvLine([
    // A road or outdoor anchor is not a building, so the column stays empty for it.
    r.publicId, r.category, r.zoneCode, r.asset?.assetType === 'BUILDING' ? locationNameOf(r.asset) : null, r.floorLevel, r.status, r.severity, r.observationCount,
    r.verifiedCount, r.disputedCount, iso(r.createdAt), iso(r.acknowledgedAt), iso(r.resolvedAt), slaOf(r, now)?.elapsedHours ?? null,
  ]);

/** One keyset page per pull, so memory and per-query time stay flat however large the topic grows. */
export function exportCsv(db: D1Database, topic: ReportTopic, pageSize = CSV_PAGE): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const now = Date.now();
  let cursor: Cursor | null = null;
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(csvLine(CSV_COLUMNS)));
    },
    async pull(controller) {
      try {
        const rows = await findExportPage(db, topic, cursor, pageSize);
        if (rows.length) controller.enqueue(encoder.encode(rows.map((r) => line(r, now)).join('')));
        const last = rows.at(-1);
        if (!last || rows.length < pageSize) return controller.close();
        cursor = { createdAt: last.createdAt, id: last.id };
      } catch (error) {
        logger.error('csv export failed', { topic, error: String(error) });
        controller.error(error);
      }
    },
  });
}

// FR-20/FR-22 scorecards. Pure: pulse, zone and block profiles all read the same numbers.
import { isClosed, MIN_SAMPLE, PULSE_WEEKS, type Scorecard, type WeekPoint } from '@nitw/shared';
import type { MetricRow } from './db/metric-rows';

const HOUR_MS = 3600_000;
const IST_MS = 5.5 * HOUR_MS;
const DAY_MS = 24 * HOUR_MS;

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return Math.round(value * 10) / 10;
}

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

export function scorecard(rows: MetricRow[], now = Date.now()): Scorecard {
  const open = rows.filter((r) => !isClosed(r.status));
  const closed = rows.filter((r) => isClosed(r.status) && r.resolvedAt);
  const everResolved = rows.filter((r) => r.resolvedAt);
  const overdue = open.filter((r) => r.slaDueAt && r.slaDueAt.getTime() < now && !(r.slaPausedUntil && r.slaPausedUntil.getTime() > now)).length;
  const enough = closed.length >= MIN_SAMPLE;
  const hours = (pick: (r: MetricRow) => Date | null) =>
    closed.flatMap((r) => (pick(r) ? [(pick(r)!.getTime() - r.createdAt.getTime()) / HOUR_MS] : []));
  const timed = closed.filter((r) => r.slaDueAt);
  return {
    total: rows.length,
    open: open.length,
    resolved: closed.length,
    overdue,
    overduePct: percent(overdue, open.length),
    closedSample: closed.length,
    medianAckHours: enough ? median(hours((r) => r.acknowledgedAt)) : null,
    medianResolveHours: enough ? median(hours((r) => r.resolvedAt)) : null,
    slaMetPct: enough ? percent(timed.filter((r) => r.resolvedAt! <= r.slaDueAt!).length, timed.length) : null,
    verifiedPct: percent(closed.filter((r) => r.verifiedAt).length, closed.length),
    reopenPct: percent(everResolved.filter((r) => r.reopenCount > 0).length, everResolved.length),
  };
}

/** The Monday (campus time, IST) of the week holding this instant, as YYYY-MM-DD. */
export function weekStart(ms: number): string {
  const local = new Date(ms + IST_MS);
  return new Date(local.getTime() - ((local.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

export function weeklySeries(rows: MetricRow[], now = Date.now()): WeekPoint[] {
  const weeks = new Map<string, WeekPoint>();
  for (let back = PULSE_WEEKS - 1; back >= 0; back--) {
    const key = weekStart(now - back * 7 * DAY_MS);
    weeks.set(key, { weekStart: key, opened: 0, resolved: 0 });
  }
  for (const row of rows) {
    const opened = weeks.get(weekStart(row.createdAt.getTime()));
    if (opened) opened.opened += 1;
    const resolved = row.resolvedAt && weeks.get(weekStart(row.resolvedAt.getTime()));
    if (resolved) resolved.resolved += 1;
  }
  return [...weeks.values()];
}

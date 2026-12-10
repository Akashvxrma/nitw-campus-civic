// Turns the rows of one intent into a chart, a templated sentence and the issues behind it. Pure.
import { CATEGORY_LABELS, PULSE_WEEKS, type Category, type ChartSeries, type ExploreAnswer, type QueryIntent } from '@nitw/shared';
import { median, weeklySeries } from '../../shared/metrics';
import type { ExploreRow } from './repository';

type Answer = Extract<ExploreAnswer, { kind: 'answer' }>;
type Body = Pick<Answer, 'summary' | 'chart'> & { cite: ExploreRow[] };

export const DEFAULT_DAYS: Record<QueryIntent['intent'], number | undefined> = {
  slowest_zones: 30, sla_compliance: 90, weekly_trend: PULSE_WEEKS * 7, chronic_reopens: 365, open_by_zone_category: undefined,
};
const CITED = 8;

/** A category inside a sentence: lower case, except the brand spelling. */
const inSentence = (category: Category) => CATEGORY_LABELS[category].toLowerCase().replace('wi-fi', 'Wi-Fi');
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const zoneLabel = (row: ExploreRow) => row.zoneName ?? row.zoneCode;
const hoursToFix = (row: ExploreRow) => (row.resolvedAt!.getTime() - row.createdAt.getTime()) / 3600_000;

function groupBy(rows: ExploreRow[], key: (row: ExploreRow) => string) {
  const groups = new Map<string, ExploreRow[]>();
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return [...groups.entries()];
}

const chart = (title: string, series: ChartSeries[], data: Answer['chart']['data']) => ({ title, series, data });

function build(query: QueryIntent, rows: ExploreRow[], period: string, now: number): Body {
  const what = query.category ? `${inSentence(query.category)} issue` : 'issue';
  switch (query.intent) {
    case 'slowest_zones': {
      const zones = groupBy(rows, zoneLabel)
        .map(([label, list]) => ({ label, list, hours: median(list.map(hoursToFix))! }))
        .sort((a, b) => b.hours - a.hours);
      const worst = zones[0]!;
      return {
        summary: `${worst.label} was slowest ${period}: a median of ${worst.hours} hours to resolve, from ${plural(worst.list.length, what)}.`,
        chart: chart('Median hours to resolve', [{ key: 'hours', label: 'Hours' }], zones.map(({ label, hours }) => ({ label, hours }))),
        cite: [...worst.list].sort((a, b) => hoursToFix(b) - hoursToFix(a)),
      };
    }
    case 'sla_compliance': {
      const timed = rows.filter((r) => r.slaDueAt);
      const met = (list: ExploreRow[]) => Math.round((list.filter((r) => r.resolvedAt! <= r.slaDueAt!).length / list.length) * 100);
      const zones = groupBy(timed, zoneLabel).map(([label, list]) => ({ label, met: met(list) })).sort((a, b) => a.met - b.met);
      return {
        summary: timed.length
          ? `${met(timed)}% of ${plural(timed.length, `resolved ${what}`)} ${period} met the repair deadline. Lowest: ${zones[0]!.label} at ${zones[0]!.met}%.`
          : `No resolved ${what}s ${period} had a deadline to measure.`,
        chart: chart('Resolved within deadline (%)', [{ key: 'met', label: '% on time' }], zones),
        cite: timed.filter((r) => r.resolvedAt! > r.slaDueAt!),
      };
    }
    case 'weekly_trend': {
      const weeks = weeklySeries(rows, now).slice(-Math.ceil((query.days ?? PULSE_WEEKS * 7) / 7));
      const total = (key: 'opened' | 'resolved') => weeks.reduce((sum, w) => sum + w[key], 0);
      return {
        summary: `Over ${plural(weeks.length, 'week')}, ${total('opened')} ${what}s were opened and ${total('resolved')} resolved.`,
        chart: chart('Opened and resolved per week', [{ key: 'opened', label: 'Opened' }, { key: 'resolved', label: 'Resolved' }],
          weeks.map((w) => ({ label: w.weekStart, opened: w.opened, resolved: w.resolved }))),
        cite: rows,
      };
    }
    case 'open_by_zone_category':
    case 'chronic_reopens': {
      const reopened = query.intent === 'chronic_reopens';
      const byCategory = !reopened && !!query.zoneCode && !query.category;
      const groups = groupBy(rows, byCategory ? (r) => CATEGORY_LABELS[r.category] : zoneLabel)
        .map(([label, list]) => ({ label, count: list.length }))
        .sort((a, b) => b.count - a.count);
      const kind = reopened ? `reopened ${what}` : `open ${what}`;
      return {
        summary: `${plural(rows.length, kind)} ${period}. Most: ${groups[0]!.label} (${groups[0]!.count}).`,
        chart: chart(reopened ? 'Reopened issues by zone' : `Open issues by ${byCategory ? 'category' : 'zone'}`, [{ key: 'count', label: 'Issues' }], groups),
        cite: reopened ? [...rows].sort((a, b) => b.reopenCount - a.reopenCount) : rows,
      };
    }
  }
}

export function composeAnswer(query: QueryIntent, rows: ExploreRow[], disclaimer: string, now = Date.now()): Answer {
  const days = query.days ?? DEFAULT_DAYS[query.intent];
  const where = query.zoneCode && rows[0] ? ` in ${zoneLabel(rows[0])}` : '';
  const period = `${days ? `in the last ${plural(days, 'day')}` : 'right now'}${where}`;
  const body: Body = rows.length
    ? build(query, rows, period, now)
    : { summary: `No matching records ${days ? `in the last ${plural(days, 'day')}` : 'right now'}.`, chart: chart('No data', [], []), cite: [] };
  return {
    kind: 'answer',
    query,
    summary: body.summary,
    chart: body.chart,
    issues: body.cite.slice(0, CITED).map((r) => ({ publicId: r.publicId, zoneCode: r.zoneCode as Answer['issues'][number]['zoneCode'], status: r.status, place: r.overrideName ?? r.osmName ?? zoneLabel(r) })),
    disclaimer,
  };
}

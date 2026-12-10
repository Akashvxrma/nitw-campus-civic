export type ReportSearch = { anchor?: string; floor?: number; room?: string };

/** Query values come from printed stickers and hand-typed URLs: keep only well-formed ones. */
export function parseReportSearch(search: Record<string, unknown>): ReportSearch {
  const anchor = typeof search.anchor === 'string' && /^(node|way|relation)\/\d+$/.test(search.anchor) ? search.anchor : undefined;
  const floor = search.floor === '' || search.floor === undefined ? NaN : Number(search.floor);
  const room = typeof search.room === 'string' || typeof search.room === 'number' ? String(search.room).slice(0, 60) : undefined;
  return { anchor, floor: Number.isInteger(floor) && floor >= 0 ? floor : undefined, room };
}

// The deterministic adapter: a fixed, labelled vision answer for local development, and keyword intent
// parsing that also backs up Gemini when it is slow or down.
import type { Category, QueryIntent, ZoneCode } from '@nitw/shared';
import type { AiProvider } from './provider';

export const STUB_MODEL = 'stub-v1';

type Rule<T> = [RegExp, T];

// First match wins, so the specific phrases come before the general ones.
const INTENTS: Rule<QueryIntent['intent']>[] = [
  [/slow|longest|fastest|quick|how long|resolution time/, 'slowest_zones'],
  [/\bsla\b|deadline|on time|compliance|overdue/, 'sla_compliance'],
  [/trend|weekly|per week|over time|week by week/, 'weekly_trend'],
  [/re-?open|chronic|recurr|again and again|keeps? (breaking|coming back)/, 'chronic_reopens'],
  [/\bopen\b|pending|unresolved|backlog|how many|(issues?|problems?|complaints?) (near|in|at|around)/, 'open_by_zone_category'],
];
const CATEGORY_WORDS: Rule<Category>[] = [
  [/drain|water.?logg|flood/, 'DRAINAGE_WATERLOGGING'],
  [/washroom|toilet|bathroom|sanitation/, 'WASHROOM_SANITATION'],
  [/water|\btaps?\b|drinking/, 'WATER_SUPPLY'],
  [/light|electric|\bfans?\b|power|switch/, 'ELECTRICAL_LIGHTING'],
  [/wi-?fi|network|internet/, 'WIFI_NETWORK'],
  [/\bmess\b|food/, 'MESS_HYGIENE'],
  [/road|pothole|pathway|footpath/, 'ROAD_PATHWAY'],
  [/garbage|waste|trash|dustbin/, 'GARBAGE_WASTE'],
  [/projector|classroom|\blabs?\b/, 'CLASSROOM_LAB_AV'],
  [/safety|hazard/, 'SAFETY_HAZARD'],
  [/\btrees?\b|garden|lawn/, 'TREE_GROUNDS'],
];
const ZONE_WORDS: Rule<ZoneCode>[] = [
  [/ladies|girls|women|international hostel/, 'LHOST'],
  [/mega|ramaapa|high.?rise/, 'MHOST'],
  [/old hostel/, 'OHOSP'],
  [/academic|department/, 'ACAD'],
  [/central|admin|commons|library/, 'CENT'],
  [/sports|stadium/, 'SPRT'],
  [/\bgates?\b|quarters|perimeter/, 'UTIL'],
];
const DAY_WORDS: Rule<number>[] = [
  [/today/, 1],
  [/(this|past|last) week/, 7],
  [/(this|past|last) month/, 30],
  [/semester/, 180],
  [/(this|past|last) year/, 365],
];

const match = <T>(text: string, rules: Rule<T>[]) => rules.find(([pattern]) => pattern.test(text))?.[1];

export function keywordIntent(question: string): QueryIntent | null {
  const text = question.toLowerCase();
  const intent = match(text, INTENTS);
  if (!intent) return null;
  const spelled = /\b(\d{1,3}) days?\b/.exec(text)?.[1];
  const days = spelled ? Math.min(365, Math.max(1, Number(spelled))) : match(text, DAY_WORDS);
  const category = match(text, CATEGORY_WORDS);
  const zoneCode = match(text, ZONE_WORDS);
  return { intent, ...(category && { category }), ...(zoneCode && { zoneCode }), ...(days && { days }) };
}

export const stubProvider: AiProvider = {
  model: STUB_MODEL,
  analyzeImages: async () => ({
    category: 'ROAD_PATHWAY',
    severity: 'medium',
    confidence: 0.62,
    title: 'Damaged surface (demo suggestion)',
    boxes: [{ frame: 0, box_2d: [300, 250, 700, 750] }],
  }),
  parseIntent: async (question) => keywordIntent(question),
};

// Part 6 read models: pulse analytics, thematic reports, zone and block profiles, and the directory.
import { z } from 'zod';
import type { Category, IssueStatus, PublicIdZoneCode, Severity } from './constants';
import { PUBLIC_ID_ZONE_CODES } from './constants';
import { categorySchema } from './schemas';
import type { LadderContact } from './triage-schemas';

/** FR-20: below this many closed issues a median is noise, so none is shown. */
export const MIN_SAMPLE = 5;
export const PULSE_WEEKS = 12;
export const CSV_PAGE = 500;

export const CSV_COLUMNS = [
  'public_id', 'category', 'zone_code', 'building_name', 'floor', 'status', 'severity', 'observation_count',
  'verified_count', 'disputed_count', 'created_at', 'acknowledged_at', 'resolved_at', 'sla_hours_elapsed',
] as const;

type Topic = { title: string; summary: string; categories: readonly Category[]; zones?: readonly PublicIdZoneCode[] };

export const REPORT_TOPICS = {
  'monsoon-drains': { title: 'Monsoon drains', summary: 'Blocked drains and waterlogging.', categories: ['DRAINAGE_WATERLOGGING'] },
  'drinking-water': { title: 'Drinking water', summary: 'Supply, coolers and taps.', categories: ['WATER_SUPPLY'] },
  'wifi-dead-zones': { title: 'Wi-Fi dead zones', summary: 'Coverage gaps and outages.', categories: ['WIFI_NETWORK'] },
  'dark-spots': { title: 'Dark spots', summary: 'Failed lights and power points.', categories: ['ELECTRICAL_LIGHTING'] },
  'hostel-sanitation': {
    title: 'Hostel sanitation', summary: 'Washrooms and garbage in the hostel zones.',
    categories: ['WASHROOM_SANITATION', 'GARBAGE_WASTE'], zones: ['MHOST', 'OHOSP', 'LHOST'],
  },
} satisfies Record<string, Topic>;

export type ReportTopic = keyof typeof REPORT_TOPICS;
export const REPORT_TOPIC_IDS = Object.keys(REPORT_TOPICS) as [ReportTopic, ...ReportTopic[]];
export const topicOf = (id: ReportTopic): Topic => REPORT_TOPICS[id];

export const topicParamSchema = z.object({ topic: z.enum(REPORT_TOPIC_IDS) });
export const pulseQuerySchema = z.object({ zone: z.enum(PUBLIC_ID_ZONE_CODES).optional(), category: categorySchema.optional() });
export const zoneParamSchema = z.object({ zoneId: z.enum(PUBLIC_ID_ZONE_CODES) });

/** OSM ids contain a slash, so URLs carry `way-123` instead of `way/123`. */
export const blockParamSchema = z.object({ anchorId: z.string().regex(/^(node|way|relation)-\d{1,15}$/, 'Invalid building id') });
export const anchorSlug = (osmAnchor: string) => osmAnchor.replace('/', '-');
export const slugAnchor = (slug: string) => slug.replace('-', '/');

export type PulseQuery = z.infer<typeof pulseQuerySchema>;

/** Percentages are 0 to 100. Null means there is nothing to measure, or too little for a median. */
export type Scorecard = {
  total: number;
  open: number;
  resolved: number;
  overdue: number;
  overduePct: number | null;
  closedSample: number;
  medianAckHours: number | null;
  medianResolveHours: number | null;
  slaMetPct: number | null;
  verifiedPct: number | null;
  reopenPct: number | null;
};

export type ZoneScore = Scorecard & { zoneCode: PublicIdZoneCode; name: string };
export type WeekPoint = { weekStart: string; opened: number; resolved: number };
export type Pulse = { generatedAt: number; kpis: Scorecard; weekly: WeekPoint[]; zones: ZoneScore[] };

export type ProfileIssue = {
  publicId: string;
  title: string;
  category: Category;
  severity: Severity;
  status: IssueStatus;
  floorLevel: number | null;
  locationName: string | null;
  observationCount: number;
  createdAt: number;
  resolvedAt: number | null;
};

export type TopicReport = {
  topic: ReportTopic;
  total: number;
  open: number;
  resolved: number;
  byZone: { zoneCode: PublicIdZoneCode; total: number; open: number }[];
  byBlock: { osmAnchor: string; name: string; total: number; open: number }[];
};

export type BlockCard = { osmAnchor: string; name: string; open: number; total: number; isAbandoned: boolean };
export type ZoneProfile = {
  zoneCode: PublicIdZoneCode;
  name: string;
  scorecard: Scorecard;
  active: ProfileIssue[];
  solved: ProfileIssue[];
  blocks: BlockCard[];
  contacts: LadderContact[];
};

export type BlockProfile = {
  osmAnchor: string;
  name: string;
  zoneCode: PublicIdZoneCode;
  levels: number | null;
  aliases: string[];
  isAbandoned: boolean;
  notice: string | null;
  scorecard: Scorecard;
  active: ProfileIssue[];
  solved: ProfileIssue[];
  /** For an abandoned building these are the Estate Office (UTIL) rungs. */
  contacts: LadderContact[];
};

export const DEPARTMENTS = ['CAMPUS_SERVICES', 'HOSTELS', 'ESTATE', 'CISC', 'DISPENSARY', 'SECURITY', 'HELPLINES'] as const;
export type Department = (typeof DEPARTMENTS)[number];

export type DirectoryEntry = LadderContact & {
  id: string;
  department: Department;
  zoneCode: PublicIdZoneCode | null;
  category: Category | null;
  slaAckHours: number;
  slaResolveHours: number;
  verifiedAt: number | null;
};
export type Directory = { entries: DirectoryEntry[] };

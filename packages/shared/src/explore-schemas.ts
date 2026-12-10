// FR-18: a question becomes one of these intents or nothing. No model ever writes a query or a statistic.
import { z } from 'zod';
import { ZONE_CODES, type IssueStatus, type PublicIdZoneCode } from './constants';
import { categorySchema } from './schemas';

export const EXPLORE_INTENTS = ['slowest_zones', 'open_by_zone_category', 'sla_compliance', 'weekly_trend', 'chronic_reopens'] as const;
export const QUESTION_MAX = 300;

export const exploreQuestionSchema = z.strictObject({ question: z.string().trim().min(3).max(QUESTION_MAX) });

export const queryIntentSchema = z.strictObject({
  intent: z.enum(EXPLORE_INTENTS),
  zoneCode: z.enum(ZONE_CODES).optional(),
  category: categorySchema.optional(),
  days: z.number().int().min(1).max(365).optional(),
});
export type QueryIntent = z.infer<typeof queryIntentSchema>;

export const EXAMPLE_PROMPTS = [
  'Which zone had the slowest water supply repairs this month?',
  'Show open lighting issues near the ladies hostels',
  'How well are we meeting repair deadlines?',
  'Weekly trend of Wi-Fi complaints',
  'Which problems keep getting reopened?',
];

export const EXPLORE_DISCLAIMER = 'AI summary generated from verified NITW issue records — verify details on linked zones.';

export type ChartSeries = { key: string; label: string };
export type ExploreAnswer =
  | {
      kind: 'answer';
      query: QueryIntent;
      summary: string;
      chart: { title: string; series: ChartSeries[]; data: ({ label: string } & Record<string, number | string>)[] };
      issues: { publicId: string; zoneCode: PublicIdZoneCode; status: IssueStatus; place: string }[];
      disclaimer: string;
    }
  | { kind: 'clarify'; message: string; examples: string[] };

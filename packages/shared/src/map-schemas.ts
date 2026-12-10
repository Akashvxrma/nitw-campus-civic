import { z } from 'zod';
import { PUBLIC_ID_ZONE_CODES, type Category, type IssueStatus, type PublicIdZoneCode, type Severity } from './constants';
import { categorySchema, issueStatusSchema, severitySchema } from './schemas';

export const lngLatSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export const resolveRequestSchema = z.strictObject({ point: lngLatSchema });

export const mapQuerySchema = z.object({
  zone: z.enum(PUBLIC_ID_ZONE_CODES).optional(),
  category: categorySchema.optional(),
  status: issueStatusSchema.optional(),
  severity: severitySchema.optional(),
  q: z.string().trim().max(80).optional(),
});

export type ResolveRequest = z.infer<typeof resolveRequestSchema>;
export type MapQuery = z.infer<typeof mapQuerySchema>;

export type MapIssueProperties = {
  public_id: string;
  title: string;
  category: Category;
  status: IssueStatus;
  severity: Severity;
  zone_code: PublicIdZoneCode;
  osm_anchor: string | null;
  location_name: string | null;
  floor_level: number | null;
  room_label: string | null;
  observation_count: number;
  updated_at: number;
};

export type MapIssues = {
  type: 'FeatureCollection';
  features: { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: MapIssueProperties }[];
  /** Campus-wide, ignoring the filters. "Active" means neither Resolved nor Archived. */
  counts: { total: number; active: number; active_by_zone: Partial<Record<PublicIdZoneCode, number>> };
};

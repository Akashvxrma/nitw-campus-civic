// FR-17: opt-in vision assist. The suggestion only pre-fills a draft; nothing is ever published from it.
import { z } from 'zod';
import { TITLE_MAX } from './issue-schemas';
import { categorySchema, severitySchema } from './schemas';
import { storageKeySchema } from './upload-schemas';

export const AI_SCAN_LIMIT = { limit: 10, windowS: 24 * 3600 } as const; // NFR-04
export const AI_TIMEOUT_MS = 6000;
export const AI_MAX_FRAMES = 6;
export const AI_CLIP_MAX_SECONDS = 15;
export const AI_CLIP_FPS = 1.5;
export const AI_CONFIDENCE = { high: 0.75, review: 0.5 } as const;

export const analyzeMediaSchema = z.strictObject({
  storageKeys: z.array(storageKeySchema).min(1).max(AI_MAX_FRAMES),
});

const unit = z.number().min(0).max(1000);
/** `box_2d` is [ymin, xmin, ymax, xmax] on a 0 to 1000 scale. */
export const aiBoxSchema = z.object({
  frame: z.number().int().min(0).max(AI_MAX_FRAMES - 1).default(0),
  box_2d: z.tuple([unit, unit, unit, unit]),
});

/** Whatever the model returns must fit this, or it is discarded. */
export const aiSuggestionSchema = z.object({
  category: categorySchema,
  severity: severitySchema,
  confidence: z.number().min(0).max(1),
  title: z.string().trim().max(TITLE_MAX).default(''),
  boxes: z.array(aiBoxSchema).max(8).default([]),
});

export type AiBox = z.infer<typeof aiBoxSchema>;
export type AiSuggestion = z.infer<typeof aiSuggestionSchema>;
export type AnalyzeResult =
  | { status: 'suggestion'; analysisId: string; model: string; level: 'high' | 'review'; suggestion: AiSuggestion }
  | { status: 'manual'; reason: 'timeout' | 'failed' | 'low_confidence' };

export const confidenceLevel = (confidence: number): 'high' | 'review' | null =>
  confidence >= AI_CONFIDENCE.high ? 'high' : confidence >= AI_CONFIDENCE.review ? 'review' : null;

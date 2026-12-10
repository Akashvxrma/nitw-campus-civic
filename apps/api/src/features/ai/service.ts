// FR-17: check the frames, spend one of today's scans, ask the model, keep only a well-formed answer.
import { aiSuggestionSchema, AI_SCAN_LIMIT, confidenceLevel, type AnalyzeResult, type AuthUser } from '@nitw/shared';
import { aiProvider } from '../../shared/ai/provider';
import type { Config } from '../../shared/config';
import { scopedPseudonym, uploadOwnerTag } from '../../shared/escrow';
import { logger } from '../../shared/logger';
import { consume } from '../../shared/rate-limit';
import { loadFrames } from './frames';
import * as repo from './repository';

export async function analyzeMedia(config: Config, user: AuthUser, storageKeys: string[]): Promise<AnalyzeResult> {
  const provider = aiProvider(config, 'vision');
  const { frames, media } = await loadFrames(config, user.id, storageKeys);
  await consume(config.DB, `ai:${await scopedPseudonym('quota', user.id, config.ESCROW_ENCRYPTION_KEY)}`, AI_SCAN_LIMIT);

  let suggestion;
  try {
    suggestion = aiSuggestionSchema.parse(await provider.analyzeImages(frames));
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    logger.error('ai analysis failed', { model: provider.model, reason: timedOut ? 'timeout' : String(error).slice(0, 200) });
    return { status: 'manual', reason: timedOut ? 'timeout' : 'failed' };
  }

  const analysisId = crypto.randomUUID();
  await repo.insertAnalysis(config.DB, {
    id: analysisId,
    issueId: media?.issueId ?? null,
    evidenceMediaId: media?.id ?? null,
    // Only a draft analysis needs an owner (to be claimed at submit); it names no one without the key.
    ownerTag: media ? null : await uploadOwnerTag(user.id, analysisId, config.ESCROW_ENCRYPTION_KEY),
    modelName: provider.model,
    suggestedCategory: suggestion.category,
    suggestedSeverity: suggestion.severity,
    confidence: suggestion.confidence,
    bboxesJson: suggestion.boxes,
  });

  const level = confidenceLevel(suggestion.confidence);
  if (!level) return { status: 'manual', reason: 'low_confidence' };
  return { status: 'suggestion', analysisId, model: provider.model, level, suggestion };
}

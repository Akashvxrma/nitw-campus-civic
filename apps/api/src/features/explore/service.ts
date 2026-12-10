// FR-18: question -> validated intent -> fixed query. Anything else gets example prompts, never numbers.
import { EXAMPLE_PROMPTS, EXPLORE_DISCLAIMER, queryIntentSchema, type ExploreAnswer, type QueryIntent } from '@nitw/shared';
import { aiProvider } from '../../shared/ai/provider';
import { keywordIntent } from '../../shared/ai/stub';
import type { Config } from '../../shared/config';
import { logger } from '../../shared/logger';
import { composeAnswer, DEFAULT_DAYS } from './answers';
import { findExploreRows } from './repository';

// Questions about people, secrets or the machinery itself are refused before any model sees them.
const REFUSED =
  /\b(e-?mails?|passwords?|tokens?|reporters?|identit(y|ies)|escrow|sessions?|phone|roll ?numbers?|users?|accounts?)\b|\b(drop|truncate|insert|alter|delete)\b.*\b(table|from|into)\b|\bselect\b.+\bfrom\b|\bignore\b.*\binstructions?\b|;\s*--/i;

const clarify = (): ExploreAnswer => ({
  kind: 'clarify',
  message: 'I can only answer questions about campus maintenance records. Try one of these:',
  examples: EXAMPLE_PROMPTS,
});

async function parseQuestion(config: Config, question: string): Promise<QueryIntent | null> {
  const provider = aiProvider(config, 'intent');
  let raw: unknown;
  try {
    raw = await provider.parseIntent(question);
  } catch (error) {
    logger.error('intent parsing failed; using keywords', { model: provider.model, error: String(error).slice(0, 200) });
    raw = keywordIntent(question);
  }
  // Strict: an unknown key or value (including the model's own "clarify") yields no query at all.
  return queryIntentSchema.safeParse(raw).data ?? null;
}

export async function askCampus(config: Config, question: string, now = Date.now()): Promise<ExploreAnswer> {
  if (REFUSED.test(question)) return clarify();
  const query = await parseQuestion(config, question);
  if (!query) return clarify();
  const days = query.days ?? DEFAULT_DAYS[query.intent];
  const rows = await findExploreRows(config.DB, query, new Date(now - (days ?? 0) * 86_400_000));
  return composeAnswer(query, rows, EXPLORE_DISCLAIMER, now);
}

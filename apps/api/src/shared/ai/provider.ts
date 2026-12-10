// Which model adapter serves a request. Both adapters return untrusted JSON: callers validate it with Zod.
import { UnavailableError } from '@nitw/shared';
import type { Config } from '../config';
import { createGemini } from './gemini';
import { stubProvider } from './stub';

export type Frame = { mimeType: string; data: Uint8Array };

export type AiProvider = {
  model: string;
  analyzeImages(frames: Frame[]): Promise<unknown>;
  parseIntent(question: string): Promise<unknown>;
};

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

/**
 * `vision` fails closed outside development: a stub there would present invented findings as analysis.
 * `intent` may use the stub anywhere, because it only picks which fixed query to run over real records.
 */
export function aiProvider(config: Config, use: 'vision' | 'intent'): AiProvider {
  const selected = config.AI_PROVIDER ?? (config.GEMINI_API_KEY ? 'gemini' : 'stub');
  if (selected === 'gemini' && config.GEMINI_API_KEY) {
    return createGemini(config.GEMINI_API_KEY, config.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL, config.GEMINI_API_BASE);
  }
  const development = config.ENVIRONMENT === 'development';
  if (!development && (selected === 'gemini' || use === 'vision')) throw new UnavailableError('AI assist is not configured');
  return stubProvider;
}

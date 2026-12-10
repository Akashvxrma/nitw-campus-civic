import type { D1Database } from '@cloudflare/workers-types';
import { AppError } from '@nitw/shared';
import { pingDatabase } from './repository';

export async function checkReadiness(db: D1Database): Promise<void> {
  try {
    await pingDatabase(db);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    // The client gets a generic message; the reason reaches logs only, via the stack.
    const error = new AppError('Database unavailable', 'NOT_READY', 503);
    error.stack = `${error.stack}\nCaused by: ${reason}`;
    throw error;
  }
}

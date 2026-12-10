// Cron entry point (every 15 minutes, see wrangler.jsonc).
import type { ScheduledController } from '@cloudflare/workers-types';
import { loadConfig, type Bindings } from '../../shared/config';
import { logger } from '../../shared/logger';
import { deliverPending } from '../notifications/delivery';
import { runSlaSweep } from './sweep';

/** The run that sends Daily Digests: 02:30 UTC is 08:00 IST. */
export const isDigestRun = (scheduledTime: number) => {
  const at = new Date(scheduledTime);
  return at.getUTCHours() === 2 && at.getUTCMinutes() === 30;
};

export async function scheduled(controller: ScheduledController, env: Bindings): Promise<void> {
  try {
    const config = loadConfig(env);
    await runSlaSweep(config);
    if (isDigestRun(controller.scheduledTime)) await deliverPending(config, 'DAILY_DIGEST');
  } catch (error) {
    logger.error('scheduled run failed', { cron: controller.cron, error: String(error) });
    throw error;
  }
}

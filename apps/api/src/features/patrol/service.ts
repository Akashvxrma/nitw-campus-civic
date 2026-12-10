// FR-19, server side: only staff patrol, only outdoors, and one patrol files at most 30 issues.
import { ForbiddenError, ValidationError, type AuthUser, type UserRole } from '@nitw/shared';
import { campusData } from '@nitw/shared/campus';
import { createPatrolFence, PATROL, PATROL_PAUSE_MESSAGES, type Position } from '@nitw/shared/spatial';
import type { Config } from '../../shared/config';
import { scopedPseudonym } from '../../shared/escrow';
import { consume } from '../../shared/rate-limit';
import { resolvePoint } from '../spatial/service';

export const PATROL_ROLES: UserRole[] = ['RESOLVER', 'MODERATOR_ADMIN'];
const DAY_S = 24 * 3600;
/** Patrols replace the citizen quota (10/day) with their own: 30 a patrol, two full patrols a day. */
const DAILY_PATROL_LIMIT = { limit: PATROL.maxCandidates * 2, windowS: DAY_S };

const fence = createPatrolFence(campusData);

export function validatePatrolPoint(point: Position) {
  const blocked = fence(point);
  if (blocked) throw new ValidationError(PATROL_PAUSE_MESSAGES[blocked], [{ path: 'point', message: blocked }]);
  const spot = resolvePoint(point);
  return { allowed: true as const, zoneCode: spot.zone_code!, snapType: spot.snap_type! };
}

export function assertPatrolSubmission(user: AuthUser, point: Position) {
  if (!PATROL_ROLES.includes(user.role)) throw new ForbiddenError('Patrol mode is for maintenance staff');
  validatePatrolPoint(point);
}

export async function consumePatrolQuota(config: Config, userId: string, patrolId: string) {
  const who = await scopedPseudonym('quota', userId, config.ESCROW_ENCRYPTION_KEY);
  await consume(config.DB, `patrol:${who}:${patrolId}`, { limit: PATROL.maxCandidates, windowS: DAY_S });
  await consume(config.DB, `patrol-day:${who}`, DAILY_PATROL_LIMIT);
}

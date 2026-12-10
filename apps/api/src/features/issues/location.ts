// The client's idea of the location is ignored: zone, anchor and floor range are resolved here.
import { ValidationError, type CreateIssueInput } from '@nitw/shared';
import { resolvePoint } from '../spatial/service';

export function resolveReportLocation({ point, floorLevel, roomLabel, landmarkNote, category }: CreateIssueInput) {
  const spot = resolvePoint(point);
  if (!spot.inside_campus || !spot.zone_code || !spot.snap_type) {
    throw new ValidationError('That location is outside the NITW campus boundary', [{ path: 'point', message: 'Outside campus' }]);
  }
  const inBuilding = spot.snap_type === 'INSIDE_BUILDING' || spot.snap_type === 'NEAR_BUILDING';
  if (floorLevel !== null && (!inBuilding || floorLevel >= (spot.building_levels ?? 0))) {
    throw new ValidationError('That floor does not exist here', [{ path: 'floorLevel', message: 'Unknown floor' }]);
  }
  if (inBuilding && spot.name?.startsWith('Unnamed ') && !landmarkNote) {
    throw new ValidationError('Add a landmark for this unnamed building', [{ path: 'landmarkNote', message: 'Required' }]);
  }
  // No landmark column exists; it shares the free-text location label.
  const label = [roomLabel, landmarkNote && `Near ${landmarkNote}`].filter(Boolean).join(' · ');
  // FR-22: a hazard at a decommissioned building goes to the Estate Office zone.
  const zoneCode = spot.is_abandoned && category === 'SAFETY_HAZARD' ? ('UTIL' as const) : spot.zone_code;
  return { zoneCode, osmAnchor: spot.osm_anchor, snapType: spot.snap_type, floorLevel, roomLabel: label || null };
}

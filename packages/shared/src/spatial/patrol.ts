// FR-19: the indoor privacy fence and walk/cycle cadence, run unchanged in the browser and the Worker.
import { contains, metres } from './nitw-geo.js';
import { createSpatialResolver } from './resolver';
import type { Geometry, Position, SpatialData } from './types';

export const PATROL = {
  minSpeedKmh: 1.5,
  spacingM: 15,
  dedupeM: 20,
  maxCandidates: 30,
  bufferMs: 60_000,
  /** Fail closed: a worse fix, or none for this long, cannot show that the camera is outdoors. */
  maxAccuracyM: 30,
  staleFixMs: 20_000,
} as const;

export type PatrolBlock = 'inside_building' | 'outside_campus' | 'weak_gps';

export const PATROL_PAUSE_MESSAGES: Record<PatrolBlock, string> = {
  inside_building: 'Patrol paused inside residential/academic buildings',
  outside_campus: 'Patrol paused outside the NITW campus',
  weak_gps: 'Patrol paused: GPS is too weak to confirm you are outdoors',
};

/** Outer rings only: a hostel courtyard is as private as the rooms around it. */
function footprints(geometry: Geometry): Geometry[] {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polygons.map(([outer]) => ({ type: 'Polygon', coordinates: [outer!] }));
}

export function createPatrolFence(data: SpatialData) {
  const buildings = data.buildings.features.flatMap((f) => footprints(f.geometry));
  const { isInsideCampus } = createSpatialResolver(data);
  /** null means the camera may run here. */
  return (point: Position, accuracyM = 0): PatrolBlock | null => {
    if (accuracyM > PATROL.maxAccuracyM) return 'weak_gps';
    if (!isInsideCampus(point)) return 'outside_campus';
    return buildings.some((b) => contains(b, point)) ? 'inside_building' : null;
  };
}

export type Fix = { point: Position; at: number; accuracyM: number; speedMps?: number | null };

export function speedKmh(previous: Fix | null, next: Fix): number {
  if (typeof next.speedMps === 'number' && next.speedMps >= 0) return next.speedMps * 3.6;
  if (!previous || next.at <= previous.at) return 0;
  return (metres(previous.point, next.point) / ((next.at - previous.at) / 1000)) * 3.6;
}

/** Automatic sampling: only while walking or cycling, and not again until 15 m further on. */
export const dueForSample = (lastSample: Position | null, fix: Fix, kmh: number) =>
  kmh >= PATROL.minSpeedKmh && (!lastSample || metres(lastSample, fix.point) >= PATROL.spacingM);

export function candidateBlock(existing: Position[], point: Position): 'full' | 'duplicate' | null {
  if (existing.length >= PATROL.maxCandidates) return 'full';
  return existing.some((p) => metres(p, point) < PATROL.dedupeM) ? 'duplicate' : null;
}

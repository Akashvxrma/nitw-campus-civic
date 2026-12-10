import { SEVERITIES, type MapIssues } from '@nitw/shared';
import type { Room } from '../../../vendor/data.js';

type Issue = MapIssues['features'][number];
export type Floor = { floor: number | null; issues: Issue[]; rooms: Room[] };

const priority = (a: Issue, b: Issue) =>
  SEVERITIES.indexOf(b.properties.severity) - SEVERITIES.indexOf(a.properties.severity) ||
  b.properties.observation_count - a.properties.observation_count;

/** A building section, roof first: Levels-1 down to Ground, then anything without a floor. */
export function buildFloors(levels: number | null, issues: Issue[], rooms: Room[]): Floor[] {
  const numbers = new Set<number>(Array.from({ length: levels ?? 1 }, (_, i) => i));
  for (const i of issues) if (i.properties.floor_level !== null) numbers.add(i.properties.floor_level);
  for (const r of rooms) numbers.add(r.floor);
  const at = (floor: number | null): Floor => ({
    floor,
    issues: issues.filter((i) => i.properties.floor_level === floor).sort(priority),
    rooms: rooms.filter((r) => r.floor === floor),
  });
  const section = [...numbers].sort((a, b) => b - a).map(at);
  const unplaced = at(null);
  return unplaced.issues.length ? [...section, unplaced] : section;
}

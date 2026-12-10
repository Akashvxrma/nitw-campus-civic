// "Meet me here": a link that opens the map with a meeting point as the destination.
import { CAMPUS_BOUNDS } from './geo.js';

export const MEET_LABEL = 'Meeting point';
const [[WEST, SOUTH], [EAST, NORTH]] = CAMPUS_BOUNDS;

export const meetParam = coord => coord.map(v => v.toFixed(6)).join(',');
export const meetLink = (origin, coord) => `${origin}/?meet=${meetParam(coord)}`;

// Links come from anywhere, so a point off campus is not a meeting point.
export function parseMeet(value) {
  if (typeof value !== 'string' || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(value)) return null;
  const [lng, lat] = value.split(',').map(Number);
  return lng >= WEST && lng <= EAST && lat >= SOUTH && lat <= NORTH ? [lng, lat] : null;
}

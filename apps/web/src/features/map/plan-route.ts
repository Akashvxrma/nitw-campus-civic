import { routingPoint, type Position } from '@nitw/shared/spatial';
import type { Graph } from '../../vendor/graph.js';
import type { findRoute } from '../../vendor/route.js';
import type { Campus } from './campus';
import type { Destination } from './state';

/** Routes to the doorway nearest the start; a building with no mapped door falls back to its centre. */
export function planRoute(
  campus: Campus,
  graph: Graph,
  from: Position,
  destination: Destination,
  profile: 'walk' | 'cycle',
  find: typeof findRoute,
) {
  const building = campus.data.buildings.features.find((f) => f.properties['@id'] === destination.anchor);
  const gates = destination.anchor ? campus.data.entrances.get(destination.anchor) : undefined;
  const target = (building && routingPoint(building.geometry, gates, from)) ?? destination.point;
  const found = find(graph, from, target, profile);
  return found && { ...found, from, target };
}

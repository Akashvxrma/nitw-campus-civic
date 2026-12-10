import type { Position } from '@nitw/shared/spatial';
import type { Graph } from './graph.js';

export declare function findRoute(
  graph: Graph,
  from: Position,
  to: Position,
  profile?: 'walk' | 'cycle',
): { coordinates: Position[]; distance: number; minutes: number } | null;

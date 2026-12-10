import type { OsmCollection, Position } from '@nitw/shared/spatial';

export type Graph = { adj: Map<string, unknown>; coords: Map<string, Position> };
export declare function buildGraph(collections: OsmCollection[], opts?: { profile?: 'walk' | 'cycle' }): Graph;

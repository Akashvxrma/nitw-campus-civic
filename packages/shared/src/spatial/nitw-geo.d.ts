import type { Geometry, Position } from './types';

export declare const CAMPUS_BOUNDS: [Position, Position];
export declare const CAMPUS_CENTRE: Position;
export declare function metres(a: Position, b: Position): number;
export declare function centroid(geometry: Geometry): Position | null;
export declare function lines(geometry: Geometry): Position[][];
export declare function validEntrances(geometry: Geometry, entrances: Position[] | undefined): Position[];
export declare function routingPoint(
  geometry: Geometry,
  entrances: Position[] | undefined,
  towards?: Position | null,
): Position | null;
export declare function contains(geometry: Geometry, point: Position): boolean;
export declare function distanceToPath(point: Position, path: Position[]): number;
export declare function nearestOnSegment(p: Position, a: Position, b: Position): Position;

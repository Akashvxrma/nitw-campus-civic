import type { Position } from '@nitw/shared/spatial';
import type { CampusData } from './data.js';

export type SearchEntry = {
  name: string;
  kind: 'building' | 'amenity' | 'feature' | 'room';
  coordinates: Position;
  anchor?: string;
  floor?: number;
  within?: string | null;
};
export declare function buildIndex(data: CampusData): SearchEntry[];
export declare function search(index: SearchEntry[], query: string, limit?: number): SearchEntry[];

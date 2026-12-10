import type { MapQuery } from '@nitw/shared';
import type { Position } from '@nitw/shared/spatial';

export type ViewMode = 'markers' | 'heatmap' | 'zones';
export type Selection =
  | { kind: 'building'; anchor: string }
  | { kind: 'issue'; publicId: string }
  | { kind: 'place'; name: string; point: Position }
  | null;

export type Destination = {
  label: string;
  point: Position;
  anchor?: string | null;
  floor?: number | null;
  room?: string | null;
};

export type Filters = MapQuery;
export const activeFilterCount = (filters: Filters) => Object.values(filters).filter(Boolean).length;

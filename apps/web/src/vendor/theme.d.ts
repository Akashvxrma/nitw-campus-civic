import type { Map as MapLibreMap } from 'maplibre-gl';

export type Palette = Record<
  'ground' | 'campus' | 'site' | 'wall' | 'building' | 'buildingUnnamed' | 'buildingEdge' | 'label' | 'labelDim' | 'labelHalo' | 'accent' | 'accentInk',
  string
>;
export declare const PALETTES: Record<'dark' | 'light', Palette>;
export declare function applyTheme(map: MapLibreMap, name: 'dark' | 'light'): Palette;

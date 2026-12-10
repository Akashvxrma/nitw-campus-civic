import type { Map as MapLibreMap } from 'maplibre-gl';
import type { CampusData } from './data.js';

export declare function initConstruction(map: MapLibreMap, data: CampusData, buildings: CampusData['buildings']): void;

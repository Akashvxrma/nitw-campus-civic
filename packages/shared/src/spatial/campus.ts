// The real campus: vendored OSM data plus the two civic overlays. Not part of the main
// barrel, so only code that needs geometry pays for it.
import amenities from '../../../../vendor/nitw.map/data/raw/amenities.json';
import boundary from '../../../../vendor/nitw.map/data/raw/boarder.json';
import buildings from '../../../../vendor/nitw.map/data/raw/buildings.json';
import roads from '../../../../vendor/nitw.map/data/raw/roads.json';
import places from '../../../../vendor/nitw.map/data/curated/places.json';
import overrides from '../../data/asset_display_overrides.json';
import zones from '../../data/zones.json';
import type { OsmCollection, SpatialData, ZoneCollection } from './types';

// JSON imports widen "Feature" to string; spatial.test.ts checks the real shapes.
export const campusData: SpatialData = {
  boundary: boundary as unknown as OsmCollection,
  buildings: buildings as unknown as OsmCollection,
  roads: roads as unknown as OsmCollection,
  amenities: amenities as unknown as OsmCollection,
  zones: zones as unknown as ZoneCollection,
  places,
  overrides: overrides as SpatialData['overrides'],
};

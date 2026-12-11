import { LEVEL_M } from '@nitw/shared';
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { applyTheme } from '../../../vendor/theme.js';
import { ZONES } from '../campus';
import { ROUTE_COLOUR, ZONE_COLOURS } from '../labels';
import type { ViewMode } from '../state';
import { FLOOR_LAYER } from './issueLayers';

const zoneColour = ['match', ['get', 'code'], ...Object.entries(ZONE_COLOURS).flat(), '#888888'] as unknown as ExpressionSpecification;
const empty = { type: 'FeatureCollection' as const, features: [] };

export function addCivicLayers(map: MapLibreMap): void {
  map.addSource('zones', { type: 'geojson', data: ZONES });
  map.addLayer({ id: 'zone-fill', type: 'fill', source: 'zones', paint: { 'fill-color': zoneColour, 'fill-opacity': 0 } }, 'road-case');
  map.addLayer(
    { id: 'zone-line', type: 'line', source: 'zones', paint: { 'line-color': zoneColour, 'line-width': 1.2, 'line-opacity': 0.55, 'line-dasharray': [3, 2] } },
    'building-labels',
  );
  map.addLayer(
    { id: 'zone-selected', type: 'line', source: 'zones', filter: ['==', ['get', 'code'], ''], paint: { 'line-color': zoneColour, 'line-width': 3.5 } },
    'building-labels',
  );
  // A dark casing keeps the pale route readable on the light basemap.
  map.addLayer(
    { id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0B3A52', 'line-width': 9, 'line-opacity': 0.85 } },
    'route',
  );
  // Amenity dots stay quiet so they are never mistaken for report pins.
  map.setPaintProperty('amenities-circle', 'circle-radius', 3);
  map.setPaintProperty('amenities-circle', 'circle-opacity', 0.55);
  map.addSource('route-ends', { type: 'geojson', data: empty });
  map.addLayer({
    id: 'route-ends',
    type: 'circle',
    source: 'route-ends',
    paint: { 'circle-radius': 7, 'circle-color': ['match', ['get', 'end'], 'from', '#FFFFFF', ROUTE_COLOUR], 'circle-stroke-color': '#0B3A52', 'circle-stroke-width': 3 },
  });
  // Upstream fades extrusions in from z16.5; the civic view stands them up from z15.
  map.setLayerZoomRange('buildings-3d', 15, 24);
  // The map starts flat; the 3D button stands the buildings up.
  map.setLayoutProperty('buildings-3d', 'visibility', 'none');
  map.setPaintProperty('buildings-3d', 'fill-extrusion-height', ['*', ['to-number', ['coalesce', ['get', 'building:levels'], 1], 1], LEVEL_M]);
}

export function paintTheme(map: MapLibreMap, theme: 'dark' | 'light'): void {
  const palette = applyTheme(map, theme);
  // Upstream repaints these from its category module, which this app does not load.
  const fill: ExpressionSpecification = ['case', ['has', 'name'], palette.building, palette.buildingUnnamed];
  map.setPaintProperty('buildings-fill', 'fill-color', fill);
  map.setPaintProperty('buildings-3d', 'fill-extrusion-color', fill);
  for (const layer of ['route', 'route-walk', 'route-approach']) map.setPaintProperty(layer, 'line-color', ROUTE_COLOUR);
  // Matches the three.js sun in threeDLayer (low, from the south-west) so extrusions and landmarks shade alike.
  map.setLight({ anchor: 'map', position: [1.3, 215, 40], color: theme === 'dark' ? '#DCE6EE' : '#FFF3DE', intensity: theme === 'dark' ? 0.32 : 0.45 });
}

export function setThreeD(map: MapLibreMap, threeD: boolean): void {
  map.setLayoutProperty('buildings-3d', 'visibility', threeD ? 'visible' : 'none');
  // FR-01: floor-tagged reports stand at floor * LEVEL_M; translucent walls let them show through.
  map.setLayoutProperty(FLOOR_LAYER, 'visibility', threeD ? 'visible' : 'none');
  map.setPaintProperty('buildings-3d', 'fill-extrusion-opacity', threeD ? 0.45 : 0.9);
  // Extrusions only exist from z15, so tilting a wider view would show nothing.
  map.easeTo({ pitch: threeD ? 55 : 0, bearing: threeD ? -18 : 0, zoom: threeD ? Math.max(map.getZoom(), 15.8) : map.getZoom() });
}

export function setZoneState(map: MapLibreMap, mode: ViewMode, selected: string | undefined): void {
  const base = mode === 'zones' ? 0.28 : 0;
  map.setPaintProperty('zone-fill', 'fill-opacity', ['case', ['==', ['get', 'code'], selected ?? ''], base + 0.18, base]);
  map.setFilter('zone-selected', ['==', ['get', 'code'], selected ?? '']);
}

type Line = { leg: 'walk' | 'ride' | 'approach'; coordinates: [number, number][] };

export function setRouteData(map: MapLibreMap, lines: Line[], ends: { from: [number, number]; to: [number, number] } | null): void {
  (map.getSource('route') as GeoJSONSource).setData({
    type: 'FeatureCollection',
    features: lines.map(({ leg, coordinates }) => ({ type: 'Feature', properties: { leg }, geometry: { type: 'LineString', coordinates } })),
  });
  (map.getSource('route-ends') as GeoJSONSource).setData({
    type: 'FeatureCollection',
    features: ends
      ? (['from', 'to'] as const).map((end) => ({ type: 'Feature', properties: { end }, geometry: { type: 'Point', coordinates: ends[end] } }))
      : [],
  });
}

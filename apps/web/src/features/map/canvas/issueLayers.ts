import type { MapIssues } from '@nitw/shared';
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { SEVERITY_COLOURS } from '../labels';
import type { ViewMode } from '../state';
import { floorBlocks } from './floorBlocks';
import type { groupIssues } from './groupIssues';

/** From this zoom, clusters give way to one badge per building. */
const BUILDING_ZOOM = 17;
const FONT = ['Barlow Semi Condensed Medium'];
const empty = { type: 'FeatureCollection' as const, features: [] };
const bySeverity: ExpressionSpecification = ['match', ['get', 'severity'], 'high', SEVERITY_COLOURS.high, 'medium', SEVERITY_COLOURS.medium, SEVERITY_COLOURS.low];
const tally = (severity: string): [string, ExpressionSpecification] => ['+', ['case', ['==', ['get', 'severity'], severity], 1, 0]];
const ring: ExpressionSpecification = ['case', ['>', ['get', 'high'], 0], SEVERITY_COLOURS.high, ['>', ['get', 'medium'], 0], SEVERITY_COLOURS.medium, SEVERITY_COLOURS.low];

export const CLICKABLE = ['issue-clusters', 'issue-points', 'group-circles', 'issue-floors-3d'];
/** Shown only in 3D, where the buildings turn translucent so the raised blocks read through them. */
export const FLOOR_LAYER = 'issue-floors-3d';

export function addIssueLayers(map: MapLibreMap): void {
  map.addSource('issues', {
    type: 'geojson',
    data: empty,
    cluster: true,
    clusterRadius: 44,
    clusterMaxZoom: BUILDING_ZOOM - 1,
    clusterProperties: { high: tally('high'), medium: tally('medium') },
  });
  map.addSource('issue-groups', { type: 'geojson', data: empty });
  map.addSource('issue-floors', { type: 'geojson', data: empty });
  // Drawn before buildings-3d: the blocks sit inside the extrusions, so they must claim depth first and let
  // the translucent walls blend over them; drawn after, the walls' depth would hide them entirely.
  map.addLayer(
    {
      id: FLOOR_LAYER, type: 'fill-extrusion', source: 'issue-floors', minzoom: 15, layout: { visibility: 'none' },
      paint: { 'fill-extrusion-color': bySeverity, 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.95 },
    },
    'buildings-3d',
  );
  map.addLayer(
    { id: 'issue-heat', type: 'heatmap', source: 'issue-groups', layout: { visibility: 'none' }, paint: { 'heatmap-weight': ['get', 'count'], 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 14, 24, 18, 70], 'heatmap-opacity': 0.75 } },
    'building-labels',
  );
  map.addLayer({
    id: 'issue-clusters', type: 'circle', source: 'issues', maxzoom: BUILDING_ZOOM, filter: ['has', 'point_count'],
    paint: { 'circle-color': '#14181B', 'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 50, 26], 'circle-stroke-color': ring, 'circle-stroke-width': 4 },
  });
  map.addLayer({
    id: 'issue-cluster-count', type: 'symbol', source: 'issues', maxzoom: BUILDING_ZOOM, filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 14, 'text-allow-overlap': true },
    paint: { 'text-color': '#FFFFFF' },
  });
  map.addLayer({
    id: 'issue-points', type: 'circle', source: 'issues', maxzoom: BUILDING_ZOOM, filter: ['!', ['has', 'point_count']],
    paint: { 'circle-color': bySeverity, 'circle-radius': 9, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 },
  });
  map.addLayer({
    id: 'group-circles', type: 'circle', source: 'issue-groups', minzoom: BUILDING_ZOOM,
    paint: { 'circle-color': bySeverity, 'circle-radius': ['case', ['>', ['get', 'count'], 1], 16, 10], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 },
  });
  map.addLayer({
    id: 'group-count', type: 'symbol', source: 'issue-groups', minzoom: BUILDING_ZOOM, filter: ['>', ['get', 'count'], 1],
    layout: { 'text-field': ['to-string', ['get', 'count']], 'text-font': FONT, 'text-size': 15, 'text-allow-overlap': true },
    paint: { 'text-color': '#0B0E10' },
  });
}

export function setIssueData(map: MapLibreMap, issues: MapIssues['features'], groups: ReturnType<typeof groupIssues>): void {
  (map.getSource('issues') as GeoJSONSource).setData({
    type: 'FeatureCollection',
    features: issues.map((f) => ({ type: 'Feature', geometry: f.geometry, properties: { public_id: f.properties.public_id, severity: f.properties.severity, anchor: f.properties.osm_anchor ?? '' } })),
  });
  (map.getSource('issue-groups') as GeoJSONSource).setData(groups);
  (map.getSource('issue-floors') as GeoJSONSource).setData(floorBlocks(issues));
}

export function setIssueMode(map: MapLibreMap, mode: ViewMode): void {
  const heat = mode === 'heatmap';
  map.setLayoutProperty('issue-heat', 'visibility', heat ? 'visible' : 'none');
  for (const layer of ['issue-clusters', 'issue-cluster-count', 'issue-points', 'group-circles', 'group-count']) {
    map.setLayoutProperty(layer, 'visibility', heat ? 'none' : 'visible');
  }
}

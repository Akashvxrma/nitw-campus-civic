// Surveyed features on the map: points as amenity dots, areas as a light wash in their category colour.
// Stalls come and go with their dates, so the caller refreshes this every minute.
import { paletteFor, featureColour } from './theme.js';
import { isStall, shownFeatures, stallNumbers } from './stalls.js';

export const FEATURE_LAYERS = ['feature-circle', 'feature-fill', 'feature-stall-3d'];
const SOURCE = 'curated-features';
const AREA = ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]];
const POINT = ['==', ['geometry-type'], 'Point'];
// A fest stall is a small grey box one storey high, like the buildings around it, not a coloured wash.
const STALL = ['==', ['get', 'stall'], true];
const FLAT = ['all', AREA, ['!', STALL]];
export const STALL_LIT = '#C77DDB';
export const STALL_COLOUR = palette => ['case', ['==', ['get', 'hasEvent'], true], STALL_LIT, palette.building];

export function initFeatures(map, data, at = new Date()) {
  let now = at;
  let ids = null;
  // The stalls that have a live event lit up; the rest stay grey like the buildings.
  const hosting = () => {
    const ids = new Set(), names = new Set();
    for (const event of data.events ?? []) {
      if (event.status !== 'live') continue;
      ids.add(event.anchor);
      for (const n of stallNumbers(event.room)) names.add(`stall ${n}`);
    }
    return { ids, names };
  };
  const collection = () => {
    const lit = hosting();
    const features = shownFeatures(data.features, now).map(f => ({ type: 'Feature', geometry: f.geometry,
      properties: { ...f.properties, stall: isStall(f.properties),
        hasEvent: isStall(f.properties) && (lit.ids.has(f.properties.id) || lit.names.has((f.properties.name ?? '').toLowerCase())),
        label: (isStall(f.properties) ? (f.properties.name ?? '').replace(/^stall\s*/i, '') : f.properties.name) ?? '', colour: data.categories[f.properties.category]?.color ?? null } }));
    ids = features.map(f => `${f.properties.id}${f.properties.hasEvent ? '*' : ''}`).join();
    return { type: 'FeatureCollection', features };
  };
  map.addSource(SOURCE, { type: 'geojson', data: collection() });

  const palette = paletteFor('dark');
  const amenity = name => map.getPaintProperty('amenities-circle', name);
  const below = 'building-labels';
  map.addLayer({ id: 'feature-fill', type: 'fill', source: SOURCE, filter: FLAT,
    paint: { 'fill-color': featureColour(palette), 'fill-opacity': 0.22 } }, below);
  map.addLayer({ id: 'feature-edge', type: 'line', source: SOURCE, filter: FLAT,
    paint: { 'line-color': featureColour(palette), 'line-opacity': 0.9,
      'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.8, 18, 1.6] } }, below);
  map.addLayer({ id: 'feature-stall-3d', type: 'fill-extrusion', source: SOURCE, filter: ['all', AREA, STALL],
    paint: { 'fill-extrusion-color': STALL_COLOUR(palette), 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.9,
      'fill-extrusion-vertical-gradient': true,
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 16.5, 0, 17.5, 3.2] } }, below);
  map.addLayer({ id: 'feature-circle', type: 'circle', source: SOURCE, filter: POINT,
    paint: { 'circle-color': amenity('circle-color'), 'circle-radius': amenity('circle-radius'),
      'circle-stroke-color': amenity('circle-stroke-color'), 'circle-stroke-width': amenity('circle-stroke-width') } }, below);
  const text = { 'text-field': ['get', 'label'], 'text-font': ['Barlow Semi Condensed Regular'],
    'text-max-width': 9, 'text-letter-spacing': 0.02, 'text-optional': true, 'text-padding': 3 };
  map.addLayer({ id: 'feature-point-labels', type: 'symbol', source: SOURCE, filter: POINT, minzoom: 16,
    layout: { ...text, 'text-size': ['interpolate', ['linear'], ['zoom'], 16, 10, 19, 12.5],
      'text-offset': [0, 1.1], 'text-anchor': 'top' },
    paint: { 'text-color': palette.labelDim, 'text-halo-color': palette.labelHalo, 'text-halo-width': 1.2 } }, below);
  map.addLayer({ id: 'feature-area-labels', type: 'symbol', source: SOURCE, filter: AREA, minzoom: 16,
    layout: { ...text, 'text-font': ['Barlow Semi Condensed Medium'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 16, 10.5, 19, 13], 'text-anchor': 'center' },
    paint: { 'text-color': palette.label, 'text-halo-color': palette.labelHalo, 'text-halo-width': 1.3 } }, below);

  return {
    // Returns whether the drawn set changed.
    refresh(at = new Date()) {
      now = at;
      const before = ids;
      const next = collection();
      if (ids === before) return false;
      map.getSource(SOURCE).setData(next);
      return true;
    },
    // The survey preview swaps the data; redraw whatever it holds now.
    redraw() { map.getSource(SOURCE).setData(collection()); }
  };
}

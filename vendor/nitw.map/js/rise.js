// Opening intro: light bursts out along the roads from Admin while the map turns
// and the buildings grow. Plays once per session; any input skips it.
//
// Never change a data-driven paint value per frame: MapLibre rebuilds the tiles
// and the animation stalls. Only constant paint values and feature-state move.
import { paletteFor } from './theme.js';
import { CAMPUS_BOUNDS } from './geo.js';

const KEY = 'nitw-map:rise';
const RINGS = 18, BLAST = 1100, TRACE = 1300, GROW = 120, EACH = 650, TILT = 2200, SPIN = 4500, WAIT = 400;
const out = t => 1 - (1 - t) ** 3;
const smooth = t => t * t * (3 - 2 * t);
const smoother = t => t ** 3 * (t * (6 * t - 15) + 10);
const arrive = d => BLAST * d ** 1.6;
const clamp = t => Math.max(0, Math.min(1, t));
const mid = f => { const c = f.geometry.coordinates.flat(Infinity);
  const xs = c.filter((_, i) => i % 2 === 0), ys = c.filter((_, i) => i % 2);
  return [xs.reduce((a, b) => a + b) / xs.length, ys.reduce((a, b) => a + b) / ys.length]; };

let rising = false, bearing = 0;

// Whatever should arrive on a finished map (the event posters) waits for this: the end of the
// rise, its skip, or no rise at all.
let settle;
const risen = new Promise(resolve => { settle = resolve; });
export const afterRise = () => risen;

export function prepareRise(map) {
  const forced = new URLSearchParams(location.search).has('rise');
  let played = false;
  try { played = sessionStorage.getItem(KEY) === 'played'; } catch {}
  if (!forced && (played || matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  try { sessionStorage.setItem(KEY, 'played'); } catch {}
  rising = true;
  bearing = map.getBearing();
  map.getCanvas().style.opacity = 0;
  map.setBearing(bearing + 180);
}

const show = map => Object.assign(map.getCanvas().style, { transition: 'opacity .45s ease', opacity: 1 });

// Replays on demand, from the same flat, turned-round campus a fresh load opens on.
export function replayRise(map) {
  if (rising) return;
  rising = true;
  bearing = 0;
  const view = map.cameraForBounds(CAMPUS_BOUNDS, { padding: { top: 90, bottom: 130, left: 24, right: 24 } });
  Object.assign(map.getCanvas().style, { transition: 'none', opacity: 0 });
  map.jumpTo({ ...view, pitch: 0, bearing: 180 });
  campusRise(map);
}

export function campusRise(map, options) {
  if (!rising) return settle();
  run(map, options).catch(error => { console.error(error); rising = false; map.setBearing(bearing); show(map); settle(); });
}

async function run(map, { fromUrl = false } = {}) {
  if (fromUrl) { rising = false; map.setBearing(bearing); show(map); settle(); return; }

  const original = map.getPaintProperty('buildings-3d', 'fill-extrusion-height');
  const full = Array.isArray(original) ? original.at(-1) : original;
  const c = map.getCenter(), z0 = map.getZoom(), b0 = bearing;

  const opacity = map.getPaintProperty('buildings-3d', 'fill-extrusion-opacity') ?? 1;
  // MapLibre eases paint changes over 300ms by default; the swap has to be instant.
  map.setPaintProperty('buildings-3d', 'fill-extrusion-opacity-transition', { duration: 0, delay: 0 });
  map.setPaintProperty('buildings-3d', 'fill-extrusion-opacity', 0);
  map.setLayerZoomRange('buildings-3d', 0, 24);
  map.setPaintProperty('buildings-3d', 'fill-extrusion-height', full);

  const [buildings, amenities, roads] = await Promise.all([
    map.getSource('buildings').getData(),
    map.getSource('amenities').getData(),
    fetch('data/raw/roads.json').then(r => r.json()).catch(() => null)
  ]);
  const admin = buildings.features.find(f => f.properties.name === 'Administrative Building');
  const [ox, oy] = admin ? mid(admin) : [c.lng, c.lat];
  const k = Math.cos(oy * Math.PI / 180);
  const dist = ([x, y]) => Math.hypot((x - ox) * k, y - oy);
  const raw = buildings.features.map(f => dist(mid(f))), edge = Math.max(...raw);
  const away = p => clamp(dist(p) / edge);
  const far = raw.map(d => d / edge), last = far.map(() => 0);
  const theme = document.documentElement.dataset.theme;
  const glow = paletteFor(theme).accent, core = theme === 'light' ? glow : '#FFE7A8';

  // feature-state needs numeric ids.
  const marks = [['buildings', buildings], ['amenities', amenities]].map(([source, data]) => {
    data.features.forEach((f, id) => f.id = id);
    map.getSource(source).setData(data);
    const ds = data.features.map(f => away(mid(f)));
    ds.forEach((_, id) => map.setFeatureState({ source, id }, { seen: 0 }));
    return { source, ds, was: ds.map(() => 0) };
  });
  const seen = ['coalesce', ['feature-state', 'seen'], 1];
  const fade = (layer, prop) => { if (!map.getLayer(layer)) return;
    const v = map.getPaintProperty(layer, prop) ?? 1;
    if (typeof v === 'number') map.setPaintProperty(layer, prop, ['*', v, seen]); };
  for (const layer of ['building-labels', 'green-labels', 'parking-labels', 'amenity-labels'])
    fade(layer, 'text-opacity');
  fade('amenities-circle', 'circle-opacity');
  fade('amenities-circle', 'circle-stroke-opacity');
  const reveal = (id, d, t, mark) => { const v = smooth(clamp((t - arrive(d) - 150) / 350));
    if (v !== mark.was[id]) { mark.was[id] = v; map.setFeatureState({ source: mark.source, id }, { seen: v }); } };

  map.addSource('rise-buildings', { type: 'geojson', data: buildings, generateId: true });
  map.addLayer({ id: 'rise-buildings', type: 'fill-extrusion', source: 'rise-buildings',
    ...(map.getFilter('buildings-3d') && { filter: map.getFilter('buildings-3d') }),
    paint: { 'fill-extrusion-color': map.getPaintProperty('buildings-3d', 'fill-extrusion-color'),
      'fill-extrusion-opacity': opacity,
      'fill-extrusion-vertical-gradient': map.getPaintProperty('buildings-3d', 'fill-extrusion-vertical-gradient') ?? true,
      'fill-extrusion-base': map.getPaintProperty('buildings-3d', 'fill-extrusion-base') ?? 0,
      'fill-extrusion-height': ['*', full, ['coalesce', ['feature-state', 'up'], 0]] } },
  'buildings-3d');
  far.forEach((_, id) => map.setFeatureState({ source: 'rise-buildings', id }, { up: 0 }));

  if (roads) {
    const lines = roads.features.flatMap(f => f.geometry.type === 'LineString' ? [f.geometry.coordinates]
      : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : []);
    const pieces = lines.flatMap(line => line.slice(1).map((b, i) => ({ type: 'Feature',
      properties: { ring: Math.min(RINGS - 1, Math.floor(away([(line[i][0] + b[0]) / 2, (line[i][1] + b[1]) / 2]) * RINGS)) },
      geometry: { type: 'LineString', coordinates: [line[i], b] } })));
    map.addSource('rise-roads', { type: 'geojson', data: { type: 'FeatureCollection', features: pieces } });
    for (let k = 0; k < RINGS; k++) for (const [part, width, blur] of [['halo', 4, 6], ['core', 1, 0.5]])
      map.addLayer({ id: `rise-roads-${k}-${part}`, type: 'line', source: 'rise-roads',
        filter: ['==', ['get', 'ring'], k], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': part === 'core' ? core : glow, 'line-opacity': 0,
          'line-opacity-transition': { duration: 0, delay: 0 }, 'line-blur': blur,
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 1.2 * width, 16, 3 * width, 19, 9 * width] } },
      'buildings-fill');
  }
  const ring = (k, t) => { const u = t - arrive((k + 0.5) / RINGS);
    const lit = u < 0 ? 0 : u < 140 ? smooth(u / 140) : 1 - 0.5 * smooth(clamp((u - 140) / 400));
    return lit * (1 - smooth(clamp((t - TRACE) / 800))); };

  let start = null, done = false, swapped = false, frame = 0;
  const shown = Array(RINGS).fill(0);
  const swap = () => { if (swapped) return; swapped = true;
    map.setPaintProperty('buildings-3d', 'fill-extrusion-opacity', opacity);
    for (let k = 0; k < RINGS; k++) for (const part of ['halo', 'core'])
      if (map.getLayer(`rise-roads-${k}-${part}`)) map.removeLayer(`rise-roads-${k}-${part}`);
    if (map.getSource('rise-roads')) map.removeSource('rise-roads');
    // One frame of overlap, or the campus blinks empty.
    requestAnimationFrame(() => { map.removeLayer('rise-buildings'); map.removeSource('rise-buildings'); }); };
  const finish = () => { if (done) return; done = true; rising = false; cancelAnimationFrame(frame); swap();
    for (const mark of marks) mark.ds.forEach((_, id) => map.setFeatureState({ source: mark.source, id }, { seen: 1 }));
    for (const [type, fn] of skips) map.off(type, fn);
    window.removeEventListener('keydown', skip);
    window.removeEventListener('click', skip, true);
    settle(); };
  const skip = () => { map.stop(); show(map); finish(); };
  let own = false;
  const giveWay = () => { if (!own) finish(); };
  const skips = [...['mousedown', 'touchstart', 'wheel'].map(type => [type, skip]), ['movestart', giveWay]];
  for (const [type, fn] of skips) map.on(type, fn);
  window.addEventListener('keydown', skip);
  window.addEventListener('click', skip, true);

  const step = now => { start ??= now; const t = now - start;
    const wave = t - WAIT;
    for (let k = 0; k < RINGS; k++) {
      const lit = Math.round(ring(k, wave) * 50) / 50;
      if (lit === shown[k] || !map.getLayer(`rise-roads-${k}-core`)) continue;
      shown[k] = lit;
      map.setPaintProperty(`rise-roads-${k}-halo`, 'line-opacity', lit * 0.45);
      map.setPaintProperty(`rise-roads-${k}-core`, 'line-opacity', lit);
    }
    if (!swapped) far.forEach((d, id) => { const up = out(clamp((wave - GROW - arrive(d)) / EACH));
      if (up !== last[id]) { last[id] = up; map.setFeatureState({ source: 'rise-buildings', id }, { up }); } });
    for (const mark of marks) mark.ds.forEach((d, id) => reveal(id, d, wave, mark));
    if (wave >= GROW + BLAST + EACH) swap();
    // easeTo would take the short way round.
    const tilt = smooth(clamp(t / TILT));
    own = true;
    map.jumpTo({ center: [c.lng + 0.0004 * tilt, c.lat - 0.0004 * tilt], zoom: z0 + 0.6 * tilt,
      pitch: 55 * tilt, bearing: b0 + 180 * (1 - smoother(clamp(t / SPIN))) });
    own = false;
    if (t < Math.max(SPIN, TILT, WAIT + GROW + BLAST + EACH)) frame = requestAnimationFrame(step); else finish(); };
  const startup = document.getElementById('startup');
  const leaving = () => !startup || startup.hidden || startup.classList.contains('leaving');
  const go = () => { if (done) return; show(map); frame = requestAnimationFrame(step); };
  if (leaving()) go();
  else {
    const watch = new MutationObserver(() => { if (leaving()) { watch.disconnect(); go(); } });
    watch.observe(startup, { attributes: true, attributeFilter: ['hidden', 'class'] });
  }
}

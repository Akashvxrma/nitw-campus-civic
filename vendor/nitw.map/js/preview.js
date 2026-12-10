// ?preview=survey: the review page frames the real map and posts a survey's changes into it. The map merges
// them into its data in memory, marks every changed thing, and keeps quiet: nothing is stored or remembered.
import { applyChanges, checkChanges } from './survey-changes.js';
import { deriveData } from './data.js';
import { showConstruction } from './construction.js';
import { markLabel } from './survey-words.js';
import { contains } from './geo.js';

const params = new URLSearchParams(location.search);
export const preview = params.get('preview') === 'survey';

// Only the review page may send changes. A local review server runs on another port of this machine.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const port = /^\d{2,5}$/.test(params.get('admin-port') ?? '') ? params.get('admin-port') : '8790';
export const ADMIN_ORIGIN = local ? `${location.protocol}//${location.hostname}:${port}` : 'https://map-api.sdcnitw.in';

if (preview) {
  // Read-only: no theme, tour or events cache saved, and the address bar stays as it is.
  for (const name of ['setItem', 'removeItem', 'clear']) Storage.prototype[name] = () => {};
  history.replaceState = history.pushState = () => {};
}

const FILE_KEY = { 'places.json': 'places', 'rooms.json': 'rooms', 'paths.json': 'paths', 'features.json': 'features',
  'construction.json': 'construction', 'tags.json': 'tags' };
const GEO = new Set(['paths.json', 'features.json']);

function bounds(geometry) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = c => {
    if (typeof c[0] === 'number') {
      box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]);
      box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]);
    } else c.forEach(walk);
  };
  walk(geometry.coordinates);
  return box;
}
const join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const centre = box => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
const validPoint = c => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite);

function banner() {
  const style = document.createElement('style');
  style.textContent = `.preview-banner { position:fixed; z-index:50; top:calc(10px + env(safe-area-inset-top)); left:50%;
    transform:translateX(-50%); padding:6px 14px; border-radius:999px; font:600 13px/1.3 'Barlow SC', system-ui, sans-serif;
    color:var(--text); background:var(--glass); border:1.5px solid var(--mark-b); pointer-events:none; white-space:nowrap; }
  .preview-pick { position:fixed; z-index:51; top:calc(48px + env(safe-area-inset-top)); left:50%; transform:translateX(-50%);
    display:flex; align-items:center; gap:10px; max-width:calc(100% - 24px); padding:6px 6px 6px 14px; border-radius:999px;
    font:600 13px/1.3 'Barlow SC', system-ui, sans-serif; color:var(--text); background:var(--glass);
    border:1.5px solid var(--mark-b); }
  .preview-pick[hidden] { display:none; }
  .preview-pick button { font:inherit; color:inherit; background:none; border:1px solid currentColor; border-radius:999px;
    padding:2px 10px; cursor:pointer; }`;
  const note = Object.assign(document.createElement('div'), { className: 'preview-banner', textContent: 'Preview: not live yet' });
  note.setAttribute('role', 'status');
  document.head.append(style);
  document.body.append(note);
}

export function startPreview({ map, data, files, categories, ui, features = null }) {
  banner();
  const token = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  const mark = token('--mark-b', '#FF4FA3');
  const empty = { type: 'FeatureCollection', features: [] };
  map.addSource('preview', { type: 'geojson', data: empty });
  map.addLayer({ id: 'preview-area', type: 'line', source: 'preview',
    filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
    paint: { 'line-color': mark, 'line-width': 3.5 } });
  map.addLayer({ id: 'preview-line', type: 'line', source: 'preview', filter: ['==', ['geometry-type'], 'LineString'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': mark, 'line-width': 7, 'line-opacity': 0.55 } });
  map.addLayer({ id: 'preview-point', type: 'circle', source: 'preview', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 7, 'circle-color': mark, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'preview-label', type: 'symbol', source: 'preview', filter: ['==', ['geometry-type'], 'Point'],
    layout: { 'text-field': ['get', 'label'], 'text-font': ['Barlow Semi Condensed Regular'], 'text-size': 12,
      'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-optional': true },
    paint: { 'text-color': mark, 'text-halo-color': token('--halo', '#0B0C0D'), 'text-halo-width': 1.5 } });

  let marks = [];
  let shown = [];
  const building = anchor => categories.merged.features.find(f => f.properties['@id'] === anchor);

  function markOf(change, index) {
    const p = GEO.has(change.file) ? change.record.properties : change.record;
    const host = p.anchor ? building(p.anchor) : null;
    const label = markLabel(change.file, change.record);
    const shapes = [];
    if (host) shapes.push({ type: 'Feature', geometry: host.geometry, properties: { index } });
    if (GEO.has(change.file) && change.record.geometry) {
      shapes.push({ type: 'Feature', geometry: change.record.geometry, properties: { index, label } });
    } else if (change.file === 'construction.json' && change.record.geometry) {
      shapes.push({ type: 'Feature', geometry: change.record.geometry, properties: { index } });
    }
    if (change.file === 'rooms.json') {
      const at = validPoint(p.at) ? p.at : host ? centre(bounds(host.geometry)) : null;
      if (at) shapes.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { index, label } });
    }
    const box = shapes.map(s => bounds(s.geometry)).reduce(join, [Infinity, Infinity, -Infinity, -Infinity]);
    return { shapes, box: Number.isFinite(box[0]) ? box : null, host, room: change.file === 'rooms.json' ? change.record : null };
  }

  function fit(box, maxZoom) {
    if (!box || !Number.isFinite(box[0])) return;
    // The review page may have just changed the frame's size; fit to the size it is now.
    map.resize();
    const wide = box[2] - box[0] > 1e-5 || box[3] - box[1] > 1e-5;
    if (wide) map.fitBounds([[box[0], box[1]], [box[2], box[3]]], { padding: 70, maxZoom, duration: 700 });
    else map.easeTo({ center: [box[0], box[1]], zoom: maxZoom, duration: 700 });
  }

  function show(changes) {
    const curated = Object.fromEntries(Object.entries(FILE_KEY).map(([file, key]) => [file, structuredClone(files[key])]));
    applyChanges(curated, changes);
    const merged = { ...files };
    for (const [file, key] of Object.entries(FILE_KEY)) merged[key] = curated[file];
    Object.assign(data, deriveData(merged));
    ui.closeSheets();
    categories.refresh();
    showConstruction(map, data, categories.merged);
    map.getSource('paths').setData(data.paths);
    features?.redraw();
    shown = changes;
    marks = changes.map(markOf);
    map.getSource('preview').setData({ type: 'FeatureCollection', features: marks.flatMap(m => m.shapes) });
    fit(marks.map(m => m.box).filter(Boolean).reduce(join, [Infinity, Infinity, -Infinity, -Infinity]), 18);
    document.documentElement.dataset.preview = String(changes.length);
  }

  function focus(index) {
    const target = marks[index];
    if (!target) return;
    // A narrow frame shows the panel as a sheet over the very thing being reviewed.
    if (target.host && innerWidth >= 900) ui.showDetail(target.host, target.room);
    else { ui.closeSheets(); fit(target.box, 19); }
  }

  // Moving a point: the review page asks for a pick, the next tap on the map is sent back. A room has to stay
  // inside its building. The tap is caught before the map sees it, so it opens nothing.
  const hint = Object.assign(document.createElement('div'), { className: 'preview-pick', hidden: true });
  const hintText = document.createElement('span');
  const cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel' });
  hint.setAttribute('role', 'status');
  hint.append(hintText, cancel);
  document.body.append(hint);
  let picking = null;
  let pressed = null;

  function endPick(message) {
    if (!picking) return;
    const { index } = picking;
    picking = null;
    hint.hidden = true;
    window.parent.postMessage({ ...message, index }, ADMIN_ORIGIN);
  }

  function startPick(index) {
    const change = shown[index];
    if (!change) return;
    const room = change.file === 'rooms.json';
    if (!room && !(change.file === 'features.json' && change.record.geometry?.type === 'Point')) return;
    endPick({ type: 'survey-preview-pick-cancelled' });
    picking = { index, host: room ? building(change.record.anchor) : null };
    hintText.textContent = 'Tap the new spot';
    hint.hidden = false;
    ui.closeSheets();
    fit(marks[index]?.box, 19);
  }

  cancel.addEventListener('click', () => endPick({ type: 'survey-preview-pick-cancelled' }));
  addEventListener('keydown', event => {
    if (event.key === 'Escape') endPick({ type: 'survey-preview-pick-cancelled' });
  });
  const container = map.getContainer();
  container.addEventListener('mousedown', event => { pressed = [event.clientX, event.clientY]; }, true);
  container.addEventListener('click', event => {
    if (!picking || !map.getCanvasContainer().contains(event.target)) return;
    event.stopPropagation();
    // A drag pans the map; only a tap picks.
    if (pressed && Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) > 5) return;
    const box = map.getCanvas().getBoundingClientRect();
    const { lng, lat } = map.unproject([event.clientX - box.left, event.clientY - box.top]);
    const at = [Number(lng.toFixed(7)), Number(lat.toFixed(7))];
    if (picking.host && !contains(picking.host.geometry, at)) {
      hintText.textContent = `That's outside ${picking.host.properties.name ?? 'the building'}, tap inside it`;
      return;
    }
    endPick({ type: 'survey-preview-picked', at });
  }, true);

  addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== ADMIN_ORIGIN) return;
    const message = event.data;
    if (message?.type === 'survey-preview') {
      const changes = checkChanges(message.changes);
      if (changes) { endPick({ type: 'survey-preview-pick-cancelled' }); show(changes); }
    } else if (message?.type === 'survey-preview-focus' && Number.isInteger(message.index)) {
      focus(message.index);
    } else if (message?.type === 'survey-preview-pick' && Number.isInteger(message.index)) {
      startPick(message.index);
    } else if (message?.type === 'survey-preview-pick-cancel') {
      endPick({ type: 'survey-preview-pick-cancelled' });
    }
  });
  window.parent.postMessage({ type: 'survey-preview-ready' }, ADMIN_ORIGIN);
}

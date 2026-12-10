import { preview, startPreview } from './preview.js';
import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { deriveData, loadFiles } from './data.js';
import { initCategories } from './categories.js';
import { initConstruction } from './construction.js';
import { initFeatures } from './features.js';
import { initNavigation } from './navigation.js';
import { initUI } from './ui.js';
import { applyTheme } from './theme.js';
import { initEvents, loadEvents, fromService, eventPoint } from './events.js';
import { initEventSheet } from './event-sheet.js';
import { initSheetFeel } from './sheet-feel.js';
import { initCampus } from './campus.js';
import { initMess, loadMess } from './mess.js';
import { initNow } from './now.js';
import { initEventRoutes } from './event-route.js';
import { CAMPUS_BOUNDS } from './geo.js';
import { prepareRise, campusRise, replayRise, afterRise } from './rise.js';

const BOUNDS = CAMPUS_BOUNDS;

export const map = new maplibregl.Map({
  container: 'map',
  style: 'style.json',
  bounds: BOUNDS,
  fitBoundsOptions: { padding: { top: 90, bottom: 130, left: 24, right: 24 } },
  maxPitch: 60,
  attributionControl: false
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');
map.addControl({
  onAdd() {
    const box = document.createElement('div');
    box.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    box.innerHTML = `<button id="map-locate" type="button" aria-pressed="false" title="Show my location" aria-label="Show my location">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="9" cy="9" r="4.6"/><circle class="locate-dot" cx="9" cy="9" r="1.7"/><path d="M9 1.5v2.8M9 13.7v2.8M1.5 9h2.8M13.7 9h2.8" stroke-linecap="round"/></svg>
      <svg class="locate-compass" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.8 12.6 9H5.4z" fill="#FF6B5B"/><path d="M5.4 9h7.2L9 16.2z" fill="currentColor"/></svg>
    </button>`;
    return box;
  },
  onRemove() {}
}, 'bottom-left');
window.map = map;
if (!preview) prepareRise(map);

const tilt = document.querySelector('#tilt-control input');
const tiltControl = document.getElementById('tilt-control');
const tiltToggle = document.getElementById('tilt-toggle');
const tiltGesture = document.getElementById('tilt-gesture');
let tiltIdleTimer = null;
const revealTiltRail = (autoHide = true) => {
  clearTimeout(tiltIdleTimer);
  tiltControl.classList.add('adjusting');
  if (autoHide) tiltIdleTimer = setTimeout(() => tiltControl.classList.remove('adjusting'), 1400);
};
tilt?.addEventListener('input', () => {
  map.setPitch(Number(tilt.value));
  revealTiltRail();
});
let tiltSwipe = null;
tiltGesture?.addEventListener('selectstart', event => event.preventDefault());
tiltGesture?.addEventListener('contextmenu', event => event.preventDefault());
tiltGesture?.addEventListener('pointerdown', event => {
  event.preventDefault();
  tiltSwipe = { y: event.clientY, pitch: map.getPitch(), id: event.pointerId };
  tiltGesture.setPointerCapture(event.pointerId);
  revealTiltRail(false);
});
tiltGesture?.addEventListener('pointermove', event => {
  if (!tiltSwipe || event.pointerId !== tiltSwipe.id) return;
  event.preventDefault();
  const range = tiltGesture.getBoundingClientRect().height;
  const pitch = Math.max(0, Math.min(60,
    tiltSwipe.pitch + (tiltSwipe.y - event.clientY) * 60 / range));
  tilt.value = String(Math.round(pitch));
  map.setPitch(pitch);
});
const finishTiltSwipe = event => {
  if (!tiltSwipe || event.pointerId !== tiltSwipe.id) return;
  tiltSwipe = null;
  revealTiltRail();
};
tiltGesture?.addEventListener('pointerup', finishTiltSwipe);
tiltGesture?.addEventListener('pointercancel', finishTiltSwipe);
map.on('pitch', () => { if (tilt) tilt.value = String(Math.round(map.getPitch())); });
tiltToggle?.addEventListener('click', () => {
  const opening = !tiltControl.classList.contains('open');
  if (!opening && !tiltControl.classList.contains('adjusting')) {
    revealTiltRail();
    return;
  }
  tiltControl.classList.toggle('open', opening);
  tiltControl.classList.toggle('adjusting', opening);
  tiltToggle.setAttribute('aria-expanded', String(opening));
  tiltToggle.setAttribute('aria-label', opening ? 'Close 3D map tilt' : 'Open 3D map tilt');
  clearTimeout(tiltIdleTimer);
  if (opening) revealTiltRail();
  map.setPitch(opening ? 60 : 0);
});

// Subscribe before fetching: the one-shot load event may fire while data loads.
const mapReady = new Promise(resolve => map.once('load', resolve));
const files = await loadFiles();
export const data = deriveData(files);
await mapReady;

map.getSource('paths').setData(data.paths);

// System preference wins until someone picks a side, then that choice sticks.
const KEY = 'nitw-theme';
const system = window.matchMedia?.('(prefers-color-scheme: light)');
const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let theme = stored() ?? (system?.matches ? 'light' : 'dark');

const categories = initCategories(map, data);
export const mergedBuildings = categories.merged;
initConstruction(map, data, mergedBuildings);
const featureLayer = initFeatures(map, data);

let ui;
let eventsPinned = false;
export const navigation = initNavigation(map, data,
  { open: id => ui.openSheet(id), close: () => ui.closeSheets() });
data.events = [];
// Opening an event means the posters are wanted, so the opening hide no longer applies.
const eventLayer = initEvents(map, data, event => { eventsPinned = true; ui.showEvent(event); });
ui = initUI(map, data, navigation, categories, eventLayer);
initSheetFeel({ closeSheets: () => ui.closeSheets() });
map.on('movestart', () => document.dispatchEvent(new Event('map-moved')));
const campus = initCampus({ closeSheets: () => ui.closeSheets() });
initMess({ onShow: mess => {
  campus.close();
  const spot = data.features.features.find(f => f.properties.id === mess.anchor)?.geometry;
  const node = data.amenities.features.find(f => f.properties['@id'] === mess.anchor)?.geometry;
  const point = (spot ?? node)?.type === 'Point' ? (spot ?? node).coordinates : eventPoint({ anchor: mess.anchor }, data);
  if (point) map.flyTo({ center: point, zoom: 18, duration: 900 });
} });
const eventRoutes = await initEventRoutes(map);
document.addEventListener('event-shown', e => {
  if (!eventRoutes.has(e.detail)) return;
  // An event with a route belongs on the map: from Campus it takes you there, and the page rests half-way below the route.
  if (campus.isOpen()) campus.close();
  document.getElementById('event-sheet').classList.add('peek');
  setTimeout(() => eventRoutes.show(e.detail), 450);
});
// The route shows with the events when the map opens, then only for the event's own page or the Categories button.
let routePinned = false;
document.addEventListener('event-hidden', () => { if (!routePinned) eventRoutes.hide(); });
const routeButton = document.getElementById('cat-route');
if (eventRoutes.first()) {
  routeButton.hidden = false;
  routeButton.addEventListener('click', () => {
    routePinned = !routePinned;
    routeButton.setAttribute('aria-pressed', String(routePinned));
    if (routePinned) { ui.closeSheets(); eventRoutes.show(eventRoutes.first()); } else eventRoutes.hide();
  });
}
// Menus are not needed to draw the map, so they arrive when they arrive; a building opened before then simply has none.
loadMess().then(list => { data.messes = list; });
const eventSheet = initEventSheet({ data, eventLayer, navigation, ui });
initNow({
  events: () => eventLayer.panelEvents, messes: () => data.messes ?? [],
  showEvent: event => ui.showEvent(event),
  showMess: () => campus.open('mess-pane')
});

const eventToggle = document.getElementById('events-toggle');
const setPosters = on => {
  eventLayer.setVisible(on);
  eventToggle.setAttribute('aria-pressed', String(on));
};
const syncEventToggle = () => {
  eventToggle.hidden = !eventLayer.events.length;
  eventToggle.querySelector('.event-count').textContent = String(eventLayer.events.length);
  eventToggle.setAttribute('aria-label', `Events, ${eventLayer.events.length} on the map`);
};
syncEventToggle();
// Events arrive after the map is up, from the review service or the last copy it sent.
let served = [];
const applyEvents = (at = new Date()) => {
  data.events = fromService(served, at);
  const changed = eventLayer.refresh(at);
  featureLayer.redraw();
  eventSheet.refresh(at);
  // An open event that has ended, or whose stall has closed, leaves with it.
  const open = ui.eventShown();
  if (open && !eventLayer.panelEvents.some(event => event.id === open)) ui.closeSheets();
  return changed;
};
window.__applyEvents = applyEvents;
const linkedEvent = new URLSearchParams(location.search).get('event');
// Events wait for the opening rise, so their arrival plays on a map that can be seen.
// The survey preview inside the review page shows the map without events.
if (!preview) Promise.all([loadEvents(), afterRise()]).then(([list]) => {
  served = list;
  data.events = fromService(served);
  eventLayer.refresh();
  featureLayer.redraw();
  // A fresh draw, so the posters arrive and the building names step aside as on first load. Only four greet
  // the visitor; the calendar button shows them all.
  eventLayer.setVisible(eventLayer.visible(), { limit: 4 });
  syncEventToggle();
  // The posters greet the visitor, then the map is just a map until the calendar button brings them back.
  const marathon = eventLayer.panelEvents.find(event => eventRoutes.has(event));
  if (marathon) eventRoutes.show(marathon, { fit: false });
  if (list.length) setTimeout(() => {
    if (!eventsPinned) setPosters(false);
    if (!routePinned && ui.eventShown() !== marathon?.id) eventRoutes.hide();
  }, 8000);
  const linked = linkedEvent && eventLayer.panelEvents.find(event => event.id === linkedEvent);
  if (linked) ui.showEvent(linked);
});
// Events start and end, and stalls come and go, while the page sits open.
if (!preview) {
  setInterval(() => { featureLayer.refresh(); if (applyEvents()) syncEventToggle(); }, 60000);
  setInterval(() => loadEvents().then(list => { served = list; if (applyEvents()) syncEventToggle(); }), 5 * 60000);
}
eventToggle.addEventListener('click', () => { eventsPinned = true; setPosters(!eventLayer.visible()); });

// Resume tracking only for someone who has already allowed it. Asking a first
// visitor for their location before they have touched anything is intrusive,
// and browsers increasingly block prompts that no click asked for.
if (!preview) navigator.permissions?.query({ name: 'geolocation' })
  .then(status => { if (status.state === 'granted') navigation.startLocation(); })
  .catch(() => {});

export function setTheme(name, remember = true) {
  theme = name;
  document.documentElement.dataset.theme = name;
  applyTheme(map, name);
  categories.setTheme(name);
  if (remember) { try { localStorage.setItem(KEY, name); } catch { /* private mode */ } }
  document.getElementById('dock-theme')?.setAttribute('aria-pressed', String(name === 'light'));
}

setTheme(theme, false);
system?.addEventListener?.('change', e => { if (!stored()) setTheme(e.matches ? 'light' : 'dark', false); });
const themeButton = document.getElementById('dock-theme');
let held = null, replayed = false;
themeButton?.addEventListener('pointerdown', () => {
  replayed = false;
  held = setTimeout(() => { replayed = true; navigator.vibrate?.(15); }, 600);
});
for (const type of ['pointerleave', 'pointercancel']) themeButton?.addEventListener(type, () => clearTimeout(held));
// Start on release, so the press itself doesn't count as skipping the intro.
themeButton?.addEventListener('pointerup', () => { clearTimeout(held); if (replayed) replayRise(map); });
themeButton?.addEventListener('contextmenu', event => event.preventDefault());
themeButton?.addEventListener('click', () => {
  if (replayed) { replayed = false; return; }
  setTheme(theme === 'dark' ? 'light' : 'dark');
});

// Once the opening rise is over, the map can be pulled out only a fifth beyond the whole campus in view.
afterRise().then(() => {
  const fit = map.cameraForBounds(BOUNDS, { padding: { top: 90, bottom: 130, left: 24, right: 24 } });
  if (fit) map.setMinZoom(fit.zoom + Math.log2(.8));
});

window.navigation = navigation;
window.ui = ui;
window.eventLayer = eventLayer;
window.data = data;

const named = data.buildings.features.filter(f => f.properties?.name).length;
const doors = [...(data.entrances?.values() ?? [])].reduce((n, list) => n + list.length, 0);
document.getElementById('about-coverage').textContent =
  `The map covers ${named} named buildings and ${doors} mapped entrances.`;


if (preview) startPreview({ map, data, files, categories, ui, features: featureLayer });
else campusRise(map, { fromUrl: navigation.fromUrl });

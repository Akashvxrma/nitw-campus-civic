import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { WALLS, floorPlan, cabinLabel } from '../js/cabins.js';
import { call, forget, fresh, onSignIn, session, signInButton } from './auth.js';
import { identity as identityOf } from '../js/survey-changes.js';

// The page lives at /survey/; the map's style, data and fonts are one level up.
const ROOT = new URL('../', location.href).href;
const site = url => /^[a-z]+:/i.test(url) ? url : ROOT + url;
const KEY = 'nitw-survey';
const PHOTO_KEY = 'nitw-survey-photo-drafts';
const CATEGORIES = ['blocks','mess','food','academic','labs','library','admin','sports',
                    'medical','quarters','guest','services','parking','utility'];
const blank = () => ({ places:[], paths:[], features:[], rooms:[], construction:[] });
const ROOM_KINDS = { cabin:'Cabin', cluster:'Cluster', classroom:'Classroom', seminar:'Seminar hall', lab:'Lab',
                     office:'Office', washroom:'Washroom', other:'Other' };
// The usual cluster: two cabins on each side wall and one facing the door.
const USUAL_CLUSTER = ['left', 'left', 'front', 'right', 'right'];
const WALL_LABEL = { left:'Left', front:'Front', right:'Right', back:'Back' };
const SINGULAR = { places:'place', paths:'path', features:'feature', rooms:'room', construction:'works' };
const DRAWS = { path:true, feature:true };
const ANCHORS = { place:true, room:true, construction:true };

const $ = id => document.getElementById(id);
const randomId = () => [...crypto.getRandomValues(new Uint8Array(5))].map(b => b.toString(16).padStart(2, '0')).join('');

// Sending for review. A sent draft stays on the phone and is remembered by its exact content,
// so editing it afterwards makes it unsent again.
const SENT_KEY = 'nitw-survey-sent';
const MAX_CHANGES = 200;
const fingerprint = (bucket, row) => `${bucket}:${JSON.stringify(row)}`;
const readSent = () => {
  try { const rows = JSON.parse(localStorage.getItem(SENT_KEY)); return new Set(Array.isArray(rows) ? rows : []); }
  catch { return new Set(); }
};
let sent = readSent();
const writeSent = () => { try { localStorage.setItem(SENT_KEY, JSON.stringify([...sent])); } catch {} };
const isSent = (bucket, row) => sent.has(fingerprint(bucket, row));
const read = () => { try { return { ...blank(), ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; }
                     catch { return blank(); } };
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); }
                     catch { alert('Storage blocked — export now.'); } };
const validCoord = value => Array.isArray(value) && value.length === 2
  && value.every(Number.isFinite) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
const readPhotoDrafts = () => {
  try {
    const rows = JSON.parse(localStorage.getItem(PHOTO_KEY)) || [];
    return Array.isArray(rows) ? rows.filter(row => typeof row?.source === 'string' && validCoord(row.at)) : [];
  } catch { return []; }
};
const writePhotoDrafts = rows => localStorage.setItem(PHOTO_KEY, JSON.stringify(rows));

let saved = read();
let photoDrafts = readPhotoDrafts();
let committed = { places:[], paths:[], features:[], rooms:[], construction:[] };
let network = [];
let segments = [];
let snapped = 0;
let mode = 'place';
let geom = 'point';
let draft = [];
let anchor = null;
let entrances = [];
let markingEntrance = false;
let markingSpot = false;
let spot = null;
let editing = null;
let photoPreviewVisible = false;
const photoPreviewUrls = new Map();
let photoDraftMarkers = [];
let photoPreviewMarkers = [];

function setMode(next, keepEdit = false) {
  if (!keepEdit) editing = null;
  mode = next;
  for (const button of document.querySelectorAll('[data-mode]'))
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  const extra = $('more-menu').querySelector(`[data-mode="${mode}"]`);
  $('more').textContent = `${extra ? extra.textContent : 'More'} ▾`;
  $('more').setAttribute('aria-pressed', String(Boolean(extra)));
  showMore(false);
  draft = []; anchor = null;
  map.getSource('picked')?.setData(empty);
  showForm(false);
  for (const [id, value] of [['f-place','place'],['f-place-extra','place'],['f-path','path'],['f-feature','feature'],
                             ['f-room','room'],['f-works','construction']])
    $(id).hidden = mode !== value;
  showStallDates();
  showDetails(false);
  refresh();
}

// A fest stall shows on the map from its first day to its last, campus time.
function showStallDates() {
  const stall = mode === 'feature' && $('amenity').value.trim() === 'stall';
  $('stall-dates').hidden = !stall;
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  if (stall && !$('stall-since').value) $('stall-since').value = today;
  if (stall && !$('stall-until').value) $('stall-until').value = $('stall-since').value;
}
$('amenity').addEventListener('input', showStallDates);

function selectBuildingAnchor(id) {
  const hit = map.querySourceFeatures('buildings', {})
    .find(feature => feature.properties['@id'] === id);
  if (!hit) return false;
  anchor = { id:hit.properties['@id'], name:hit.properties.name || '(unnamed)' };
  map.getSource('picked').setData({ type:'FeatureCollection', features:[{
    type:'Feature', geometry:hit.geometry, properties:{} }] });
  return true;
}

function applyPhotoDraft(photo) {
  setMode('room');
  const point = map.project(photo.at);
  const hit = map.queryRenderedFeatures(point, { layers:['buildings-fill'] })
    .find(feature => feature.properties.building);
  map.easeTo({ center:photo.at, zoom:Math.max(map.getZoom(), 18), duration:500 });
  if (!hit) return fail(`${photo.source}: GPS point is outside a mapped building — tap the host building and place it manually`);
  anchor = { id:hit.properties['@id'], name:hit.properties.name || '(unnamed)' };
  map.getSource('picked').setData({ type:'FeatureCollection', features:[{
    type:'Feature', geometry:hit.geometry, properties:{} }] });
  spot = photo.at;
  choose('kind', 'seminar'); showKind();
  $('name').value = '';
  $('room').value = '';
  $('spot').textContent = 'placed · tap to move';
  showForm(true, photo.at);
  refresh();
}

function renderPhotoDrafts() {
  const list = $('photo-drafts');
  list.replaceChildren();
  for (const photo of photoDrafts) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `Review ${photo.source}`;
    const detail = document.createElement('small');
    detail.textContent = `${photo.at[0].toFixed(6)}, ${photo.at[1].toFixed(6)}`
      + (photo.capturedAt ? ` · ${photo.capturedAt.replace('T', ' ')}` : '');
    button.append(detail);
    button.addEventListener('click', () => applyPhotoDraft(photo));
    list.append(button);
  }
}

function drawPhotoDrafts() {
  map.getSource('photo-drafts')?.setData({ type:'FeatureCollection', features:photoDrafts.map(photo => ({
    type:'Feature', geometry:{ type:'Point', coordinates:photo.at }, properties:{ source:photo.source }
  })) });
  for (const marker of photoDraftMarkers) marker.remove();
  photoDraftMarkers = photoDrafts.map((photo, index) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'photo-draft-handle';
    element.dataset.index = index;
    element.title = `Drag to correct ${photo.source}`;
    element.setAttribute('aria-label', `Drag to correct ${photo.source}`);
    const marker = new maplibregl.Marker({ element, anchor:'center', draggable:true })
      .setLngLat(photo.at).addTo(map);
    marker.on('dragend', () => movePhotoDraft(photo, marker.getLngLat()));
    return marker;
  });
}

function movePhotoDraft(photo, lngLat) {
  photo.at = [lngLat.lng, lngLat.lat];
  writePhotoDrafts(photoDrafts);
  drawPhotoDrafts();
  drawPhotoPreviews();
  renderPhotoDrafts();
  $('status').textContent = `${photo.source} location updated`;
}

function drawPhotoPreviews() {
  for (const marker of photoPreviewMarkers) marker.remove();
  photoPreviewMarkers = [];
  if (!photoPreviewVisible) return;
  for (const photo of photoDrafts) {
    const url = photoPreviewUrls.get(photo.source);
    if (!url) continue;
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'photo-preview-marker';
    element.setAttribute('aria-label', `Enlarge ${photo.source}`);
    const image = document.createElement('img');
    image.src = url; image.alt = photo.source;
    element.append(image);
    let dragged = false;
    element.addEventListener('click', event => {
      event.stopPropagation();
      if (dragged) { dragged = false; return; }
      $('photo-lightbox-image').src = url;
      $('photo-lightbox').showModal();
    });
    const marker = new maplibregl.Marker({ element, anchor:'bottom', draggable:true })
      .setLngLat(photo.at).addTo(map);
    marker.on('dragstart', () => { dragged = true; });
    marker.on('dragend', () => movePhotoDraft(photo, marker.getLngLat()));
    photoPreviewMarkers.push(marker);
  }
}

function setPhotoPreviewVisibility(visible) {
  photoPreviewVisible = visible;
  $('photo-previews-toggle').setAttribute('aria-pressed', String(visible));
  $('photo-previews-toggle').textContent = visible ? 'Hide photo previews' : 'Show photo previews';
  drawPhotoPreviews();
}

function draftLabel(bucket, row) {
  if (bucket === 'rooms') return [row.room, row.name].filter(Boolean).join(' · ') || row.kind || 'room';
  if (bucket === 'places') return row.short_name || row.category || 'place';
  if (bucket === 'construction') return row.id || 'works';
  return row.properties?.name || row.properties?.amenity || row.properties?.highway || bucket.slice(0, -1);
}

function renderSavedDrafts() {
  const list = $('saved-drafts');
  list.replaceChildren();
  for (const [bucket, rows] of Object.entries(saved)) {
    rows.forEach((row, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.bucket = bucket;
      button.dataset.index = String(index);
      button.textContent = `Edit ${draftLabel(bucket, row)}`;
      const detail = document.createElement('small');
      detail.textContent = bucket.slice(0, -1) + (isSent(bucket, row) ? ' · sent' : '');
      button.classList.toggle('sent', isSent(bucket, row));
      button.append(detail);
      button.addEventListener('click', () => editDraft(bucket, index));
      list.append(button);
    });
  }
}

function editDraft(bucket, index) {
  const row = saved[bucket]?.[index];
  if (!row) return;
  const target = bucket === 'places' ? 'place' : bucket === 'rooms' ? 'room'
    : bucket === 'construction' ? 'construction' : bucket === 'paths' ? 'path' : 'feature';
  setMode(target, true);
  editing = { bucket, index };
  $('save').textContent = 'Save changes';
  if (target === 'place' || target === 'room' || target === 'construction') {
    if (!selectBuildingAnchor(row.anchor)) return fail('the host building is no longer mapped');
  }
  if (target === 'place') {
    choose('category', row.category || CATEGORIES[0]);
    $('levels').value = row.levels ?? '';
    $('short').value = row.short_name ?? '';
    entrances = [...(row.entrances ?? [])];
  } else if (target === 'room') {
    $('floor').value = row.floor ?? 0;
    $('room').value = row.room ?? '';
    clearCluster();
    if (row.kind === 'cluster') {
      $('cluster-name').value = row.name ?? '';
      for (const cabin of row.cabins ?? []) addCabin(cabin);
    }
    choose('kind', row.kind ?? 'other'); showKind();
    $('teacher').value = row.teacher ?? '';
    $('name').value = row.kind === 'cluster' ? '' : row.name ?? '';
    $('note').value = row.note ?? '';
    spot = row.at ?? null;
    $('spot').textContent = spot ? 'placed · tap to move' : 'Tap the room on the map';
  } else if (target === 'construction') {
    $('since').value = row.since ?? '';
    $('until').value = row.until ?? '';
    $('note').value = row.note ?? '';
  } else if (target === 'path') {
    draft = [...(row.geometry?.coordinates ?? [])];
    $('highway').value = row.properties?.highway ?? 'footway';
    $('access').value = row.properties?.access ?? 'open';
    $('note').value = row.properties?.note ?? '';
  } else {
    geom = row.geometry?.type === 'Polygon' ? 'area' : 'point';
    draft = geom === 'area' ? [...(row.geometry.coordinates[0] ?? []).slice(0, -1)] : [row.geometry.coordinates];
    $('geom-point').setAttribute('aria-pressed', String(geom === 'point'));
    $('geom-area').setAttribute('aria-pressed', String(geom === 'area'));
    $('amenity').value = row.properties?.amenity ?? '';
    $('capacity').value = row.properties?.capacity ?? '';
    $('covered').checked = Boolean(row.properties?.covered);
    $('stall-since').value = row.properties?.since ?? '';
    $('stall-until').value = row.properties?.until ?? '';
    showStallDates();
    $('name').value = row.properties?.name ?? '';
    $('note').value = row.properties?.note ?? '';
  }
  if (target === 'place' || target === 'room' || target === 'construction') showForm(true);
  if ($('tools').open) $('tools').close();
  if (['short','name','note'].some(id => $(id).value) || entrances.length) showDetails(true);
  refresh();
}

renderChips('category', CATEGORIES.map(c => [c, c]));
fetch(site('data/categories.json')).then(r => r.json()).then(info => renderChips('category',
  CATEGORIES.map(c => [c, info[c]?.label ?? c, info[c]?.color]))).catch(() => {});
renderChips('kind', Object.entries(ROOM_KINDS));
$('kind').addEventListener('click', () => showKind());
$('add-cabin').addEventListener('click', () => { addCabin({ wall:'back' }); drawPlan(); });
$('cabins').addEventListener('input', drawPlan);
$('more-details').addEventListener('click', () => showDetails($('extras').hidden));
showDetails(false); showKind();
$('since').value = new Date().toISOString().slice(0, 10);

// MapLibre fetches a style's relative URLs from the page, so point them at the site root.
async function loadStyle() {
  const style = await (await fetch(site('style.json'))).json();
  style.glyphs = site(style.glyphs);
  for (const source of Object.values(style.sources)) {
    if (typeof source.data === 'string') source.data = site(source.data);
    if (typeof source.url === 'string') source.url = site(source.url);
    if (Array.isArray(source.tiles)) source.tiles = source.tiles.map(site);
  }
  return style;
}

const map = new maplibregl.Map({
  container: 'map',
  style: await loadStyle(),
  bounds: [[79.5263, 17.9780], [79.5376, 17.9888]],
  fitBoundsOptions: { padding: 24 }
});
map.addControl(new maplibregl.GeolocateControl({
  positionOptions: { enableHighAccuracy: true }, trackUserLocation: true, showAccuracyCircle: true
}), 'top-left');
window.map = map;

const empty = { type:'FeatureCollection', features:[] };
const SNAP_M = 10;
const STITCH_M = 12;   // must match STITCH_M in js/graph.js

const metres = (a, b) => {
  const R = 6371000, r = Math.PI / 180;
  const h = Math.sin((b[1]-a[1])*r/2)**2
    + Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((b[0]-a[0])*r/2)**2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

function onSegment(p, a, b) {
  const scale = Math.cos(a[1] * Math.PI / 180);
  const px = (p[0] - a[0]) * scale, py = p[1] - a[1];
  const bx = (b[0] - a[0]) * scale, by = b[1] - a[1];
  const len = bx * bx + by * by;
  const u = len === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len));
  return [+(a[0] + (b[0] - a[0]) * u).toFixed(7),
          +(a[1] + (b[1] - a[1]) * u).toFixed(7)];
}

// How far the point is from the network as a line, which is what the router
// bridges. Distance to the nearest node is not the same thing at all.
function offNetwork(coord) {
  let best = Infinity;
  for (const [a, b] of segments) best = Math.min(best, metres(coord, onSegment(coord, a, b)));
  return best;
}

function snap(coord) {
  let best = null, bestD = SNAP_M;
  for (const c of network) {
    const d = metres(coord, c);
    if (d < bestD) { bestD = d; best = c; }
  }
  if (best) { snapped++; return [...best]; }
  // no node close by, but the road itself may be right here
  let onLine = null, lineD = SNAP_M;
  for (const [a, b] of segments) {
    const point = onSegment(coord, a, b);
    const d = metres(coord, point);
    if (d < lineD) { lineD = d; onLine = point; }
  }
  if (onLine) { snapped++; return onLine; }
  return coord;
}

Promise.all([
  fetch(site('data/raw/roads.json')).then(r => r.json()),
  fetch(site('data/curated/paths.json')).then(r => r.json())
]).then(([roads, paths]) => {
  for (const fc of [roads, paths]) {
    for (const f of fc.features) {
      const g = f.geometry;
      const lines = g.type === 'LineString' ? [g.coordinates]
        : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const line of lines) {
        for (const c of line) network.push(c);
        for (let i = 1; i < line.length; i++) segments.push([line[i - 1], line[i]]);
      }
    }
  }
});

map.on('load', () => {
  for (const id of ['draft','picked','done','photo-drafts']) map.addSource(id, { type:'geojson', data:empty });
  map.addLayer({ id:'done-fill', type:'fill', source:'done',
                 filter:['==',['geometry-type'],'Polygon'],
                 paint:{ 'fill-color':'#F2C14E','fill-opacity':.18 } });
  map.addLayer({ id:'done-line', type:'line', source:'done',
                 filter:['==',['geometry-type'],'LineString'],
                 paint:{ 'line-color':'#F2C14E','line-width':3,'line-opacity':.8 } });
  map.addLayer({ id:'done-pt', type:'circle', source:'done',
                 filter:['==',['geometry-type'],'Point'],
                 paint:{ 'circle-radius':5,'circle-color':'#F2C14E',
                         'circle-stroke-color':'#0B0C0D','circle-stroke-width':2 } });
  map.addLayer({ id:'done-label', type:'symbol', source:'done',
                 layout:{ 'text-field':['get','label'],
                          'text-font':['Barlow Semi Condensed Regular'],
                          'text-size':12, 'text-anchor':'left',
                          'text-offset':[0.7,0], 'text-optional':true },
                 paint:{ 'text-color':'#F2C14E','text-halo-color':'#0B0C0D',
                         'text-halo-width':1.5 } });
  map.addLayer({ id:'photo-draft-pt', type:'circle', source:'photo-drafts',
                 paint:{ 'circle-radius':7, 'circle-color':'#C06A4A',
                         'circle-stroke-color':'#FFFFFF', 'circle-stroke-width':2 } });
  map.addLayer({ id:'picked-fill', type:'fill', source:'picked',
                 paint:{ 'fill-color':'#4BA093', 'fill-opacity':.35 } });
  map.addLayer({ id:'draft-fill', type:'fill', source:'draft',
                 filter:['==',['geometry-type'],'Polygon'],
                 paint:{ 'fill-color':'#4BA093','fill-opacity':.3 } });
  map.addLayer({ id:'draft-line', type:'line', source:'draft',
                 paint:{ 'line-color':'#4BA093','line-width':3 } });
  map.addLayer({ id:'draft-pt', type:'circle', source:'draft',
                 filter:['==',['geometry-type'],'Point'],
                 paint:{ 'circle-radius':6,'circle-color':'#4BA093',
                         'circle-stroke-color':'#0B0C0D','circle-stroke-width':2 } });
  refresh();
  drawPhotoDrafts();
  renderPhotoDrafts();
});

map.on('click', e => {
  if (markingEntrance) {
    entrances.push([+e.lngLat.lng.toFixed(7), +e.lngLat.lat.toFixed(7)]);
    markingEntrance = false;
    $('entrance').setAttribute('aria-pressed', 'false');
    $('entrance').textContent = entrances.length === 1
      ? '1 gate · add another'
      : `${entrances.length} gates · add another`;
    return;
  }
  if (markingSpot) {
    const where = [+e.lngLat.lng.toFixed(7), +e.lngLat.lat.toFixed(7)];
    const inside = map.queryRenderedFeatures(e.point, { layers:['buildings-fill'] })
      .some(f => f.properties['@id'] === anchor?.id);
    markingSpot = false;
    $('spot').setAttribute('aria-pressed', 'false');
    if (!inside) { $('spot').textContent = 'Tap the room on the map'; return fail('that is outside the building'); }
    spot = where;
    $('spot').textContent = 'placed · tap to move';
    refresh();
    return;
  }
  if (ANCHORS[mode]) return pickBuilding(e);
  let coord = [+e.lngLat.lng.toFixed(7), +e.lngLat.lat.toFixed(7)];
  if (mode === 'path') coord = snap(coord);
  const accumulate = mode === 'path' || (mode === 'feature' && geom === 'area');
  draft = accumulate ? [...draft, coord] : [coord];
  refresh();
});

function pickBuilding(e) {
  const hits = map.queryRenderedFeatures(e.point, { layers:['buildings-fill'] });
  const hit = hits.find(f => f.properties.building);
  if (!hit) { anchor = null; return fail('no building there'); }
  anchor = { id: hit.properties['@id'], name: hit.properties.name || '(unnamed)' };
  map.getSource('picked').setData({ type:'FeatureCollection', features:[{
    type:'Feature', geometry: hit.geometry, properties:{} }] });
  $('name').value = mode === 'place' ? '' : $('name').value;
  showForm(true, [e.lngLat.lng, e.lngLat.lat]);
  refresh();
}

function draftGeometry() {
  if (mode === 'path') return draft.length >= 2 ? { type:'LineString', coordinates:draft } : null;
  if (mode === 'feature' && geom === 'area')
    return draft.length >= 3 ? { type:'Polygon', coordinates:[[...draft, draft[0]]] } : null;
  return draft.length ? { type:'Point', coordinates:draft[0] } : null;
}

function buildingCentre(anchor) {
  const hit = map.querySourceFeatures('buildings', {})
    .find(f => f.properties['@id'] === anchor);
  if (!hit) return null;
  const pts = [];
  const walk = c => (typeof c[0] === 'number' ? pts.push(c) : c.forEach(walk));
  walk(hit.geometry.coordinates);
  return pts.length
    ? [pts.reduce((s, c) => s + c[0], 0) / pts.length,
       pts.reduce((s, c) => s + c[1], 0) / pts.length]
    : null;
}

const listOf = blob => Array.isArray(blob) ? blob : (blob?.features ?? []);

// Anything already exported into data/curated is just as surveyed as what is
// still in this browser, so both are drawn.
Promise.all(['places','paths','features','rooms','construction'].map(name =>
  fetch(site(`data/curated/${name}.json`)).then(r => r.ok ? r.json() : null).catch(() => null)
)).then(blobs => {
  const names = ['places','paths','features','rooms','construction'];
  blobs.forEach((b, i) => { if (b) committed[names[i]] = listOf(b); });
  drawSaved();
});

const nearby = (a, b) => validCoord(a) && validCoord(b)
  && Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]) * 111320 < 30;
const overrides = (bucket, local, published) => {
  if (bucket === 'places') return local.anchor === published.anchor;
  if (bucket === 'construction') return local.id && local.id === published.id;
  if (bucket === 'rooms') {
    if (local.anchor !== published.anchor || local.floor !== published.floor) return false;
    if (local.room || published.room) return Boolean(local.room && published.room && local.room === published.room);
    return local.kind === published.kind && (local.name === published.name || nearby(local.at, published.at));
  }
  return JSON.stringify(local.geometry ?? local) === JSON.stringify(published.geometry ?? published);
};
const both = bucket => {
  const mine = saved[bucket] ?? [];
  return [...mine, ...committed[bucket].filter(published =>
    !mine.some(local => overrides(bucket, local, published)))];
};

// Everything already saved, so you can see what is covered and what is not.
function drawSaved() {
  if (!map.getSource('done')) return;
  const feats = [];
  const point = (at, label) => at && feats.push({
    type:'Feature', geometry:{ type:'Point', coordinates:at }, properties:{ label } });

  for (const r of both('rooms')) {
    const label = [r.room, r.name].filter(Boolean).join(' ') || r.kind;
    point(r.at ?? buildingCentre(r.anchor), `${label} · L${r.floor ?? 0}`);
  }
  for (const p of both('places')) {
    for (const g of p.entrances ?? []) point(g, 'gate');
    if (!p.entrances?.length) point(buildingCentre(p.anchor), p.category ?? 'place');
  }
  for (const c of both('construction')) point(buildingCentre(c.anchor), 'works');
  for (const f of [...both('paths'), ...both('features')]) {
    if (!f.geometry) continue;
    feats.push({ ...f, properties: {
      label: f.properties?.name ?? f.properties?.highway ?? f.properties?.amenity ?? '' } });
  }
  map.getSource('done').setData({ type:'FeatureCollection', features:feats });
}

function refresh() {
  showSendState();
  if (!map.getSource('draft')) return;
  const feats = [];
  if (draft.length) {
    if (mode === 'path' && draft.length >= 2)
      feats.push({ type:'Feature', geometry:{ type:'LineString', coordinates:draft }, properties:{} });
    if (mode === 'feature' && geom === 'area') {
      if (draft.length >= 2) feats.push({ type:'Feature', geometry:{ type:'LineString', coordinates:draft }, properties:{} });
      const poly = draftGeometry();
      if (poly && poly.type === 'Polygon') feats.push({ type:'Feature', geometry:poly, properties:{} });
    }
    draft.forEach(c => feats.push({ type:'Feature', geometry:{ type:'Point', coordinates:c }, properties:{} }));
  }
  map.getSource('draft').setData({ type:'FeatureCollection', features:feats });
  drawSaved();
  renderSavedDrafts();

  const ready = ANCHORS[mode] ? !!anchor : !!draftGeometry();
  $('finish').disabled = !ready;
  $('undo').disabled = !draft.length;
  $('draw-controls').hidden = !DRAWS[mode] || !$('form').hidden;
  $('locate').hidden = !DRAWS[mode] || !$('form').hidden;
  $('geom-modes').hidden = mode !== 'feature';

  $('counts').textContent = Object.entries(saved).filter(([, v]) => v.length)
    .map(([k, v]) => `${v.length} ${v.length === 1 ? SINGULAR[k] : k}`).join(' · ') || 'Nothing saved yet';

  if (ANCHORS[mode]) {
    if (anchor) $('status').replaceChildren(Object.assign(document.createElement('b'), { textContent: anchor.name }));
    else $('status').textContent = 'Tap a building to add it';
  } else if (mode === 'path') {
    $('status').replaceChildren(Object.assign(document.createElement('b'), { textContent: draft.length }),
      ` point${draft.length === 1 ? '' : 's'}` + (snapped ? ` · ${snapped} joined to the network` : ''));

  const ends = $('ends');
  if (mode === 'path' && draft.length >= 2 && segments.length) {
    const a = offNetwork(draft[0]), b = offNetwork(draft[draft.length - 1]);
    const loose = [a > STITCH_M ? 'start' : null, b > STITCH_M ? 'end' : null].filter(Boolean);
    ends.hidden = false;
    ends.className = loose.length ? 'ends bad' : 'ends good';
    ends.textContent = loose.length
      ? `${loose.join(' and ')} ${loose.length > 1 ? 'are' : 'is'} too far from any way `
        + `(${Math.round(Math.max(a, b))}m). The router bridges ${STITCH_M}m, so this will draw but not route.`
      : `both ends within ${Math.round(Math.max(a, b))}m of a way — this will route`;
  } else {
    ends.hidden = true;
  }
  } else {
    $('status').textContent = ready ? 'Ready: tap Finish' : (geom === 'area' ? 'Tap 3 or more corners' : 'Tap the map');
  }
}

// One tap instead of a dropdown: each choice is a radio-style button.
function renderChips(id, options) {
  const current = chosen(id);
  $(id).replaceChildren(...options.map(([value, label, colour]) => {
    const chip = document.createElement('button');
    chip.type = 'button'; chip.className = 'chip'; chip.dataset.value = value;
    chip.setAttribute('role', 'radio');
    if (colour) chip.append(Object.assign(document.createElement('span'), { className:'swatch', style:`background:${colour}` }));
    chip.append(label);
    chip.addEventListener('click', () => choose(id, value));
    return chip;
  }));
  choose(id, current ?? options[0][0]);
}
function choose(id, value) {
  for (const chip of $(id).children) chip.setAttribute('aria-checked', String(chip.dataset.value === value));
}
function chosen(id) { return $(id).querySelector('[aria-checked="true"]')?.dataset.value ?? null; }

// Place and room keep the rarely used fields folded away; the other modes show them.
function showDetails(open) {
  const folds = mode === 'place' || mode === 'room';
  $('more-details').hidden = !folds;
  $('extras').hidden = folds && !open;
  $('more-details').setAttribute('aria-expanded', String(!$('extras').hidden));
}
function showKind() {
  const kind = chosen('kind');
  $('teacher-field').hidden = kind !== 'cabin';
  $('room-field').hidden = kind === 'cluster';
  $('cluster-field').hidden = $('f-cluster').hidden = kind !== 'cluster';
  if (kind !== 'cluster') return;
  if (!$('floor').value) $('floor').value = '1';
  if (!$('cabins').children.length) USUAL_CLUSTER.forEach(wall => addCabin({ wall }));
  drawPlan();
}

function addCabin({ room = '', teacher = '', wall }) {
  const row = document.createElement('div');
  row.className = 'cabin-row';
  const input = (className, label, value, placeholder) => Object.assign(document.createElement('input'),
    { className, value, placeholder, ariaLabel: label });
  const remove = Object.assign(document.createElement('button'),
    { type:'button', className:'cabin-remove', textContent:'×', ariaLabel:'Remove cabin' });
  remove.addEventListener('click', () => { row.remove(); drawPlan(); });
  const walls = document.createElement('div');
  walls.className = 'cabin-walls';
  for (const w of WALLS) {
    const button = Object.assign(document.createElement('button'), { type:'button', textContent:WALL_LABEL[w] });
    button.dataset.wall = w;
    button.setAttribute('aria-pressed', String(w === wall));
    button.addEventListener('click', () => {
      for (const b of walls.children) b.setAttribute('aria-pressed', String(b === button));
      drawPlan();
    });
    walls.append(button);
  }
  row.append(input('cabin-room', 'Cabin number', room, 'C-11'), input('cabin-teacher', 'Teacher', teacher, 'Teacher'),
             remove, walls);
  $('cabins').append(row);
}

// A blank row is still a cabin on that wall; its number and teacher can come later.
function cabinRows() {
  return [...$('cabins').children].map(row => {
    const cabin = {};
    const room = row.querySelector('.cabin-room').value.trim();
    const teacher = row.querySelector('.cabin-teacher').value.trim();
    if (room) cabin.room = room;
    if (teacher) cabin.teacher = teacher;
    cabin.wall = row.querySelector('[aria-pressed="true"]').dataset.wall;
    return cabin;
  });
}

function drawPlan() {
  const cabins = cabinRows();
  $('cluster-plan').replaceChildren(...(cabins.length ? [floorPlan({ cabins })] : []));
}

function clearCluster() {
  $('cabins').replaceChildren();
  $('cluster-name').value = '';
  $('cluster-plan').replaceChildren();
}

// A cabin number names one door on a floor, whichever cluster it is in.
function numberClash(record) {
  const mine = record.kind === 'cluster' ? record.cabins.map(c => c.room).filter(Boolean)
    : record.room ? [record.room] : [];
  const seen = new Set();
  for (const number of mine) {
    if (seen.has(number)) return `${number} is listed twice in this cluster`;
    seen.add(number);
  }
  // A published record with the same identity is the one being re-surveyed, not a clash.
  const same = other => other.kind === 'cluster' ? record.kind === 'cluster' && other.name === record.name
    : record.kind !== 'cluster' && other.room === record.room;
  const others = [...saved.rooms.filter((_, i) => !(editing?.bucket === 'rooms' && editing.index === i)),
                  ...committed.rooms.filter(other => !same(other))];
  for (const other of others) {
    if (other.anchor !== record.anchor || (other.floor ?? 0) !== record.floor) continue;
    const theirs = other.kind === 'cluster' ? other.cabins.map(c => c.room) : [other.room];
    const hit = mine.find(n => theirs.includes(n));
    if (hit) return `${hit} is already used on this floor${other.kind === 'cluster' ? ` in ${other.name}` : ''}`;
  }
  return null;
}

function showMore(open) {
  $('more-menu').hidden = !open;
  $('more').setAttribute('aria-expanded', String(open));
}

// The form grows out of the bottom bar; keep what was tapped in view above it.
function showForm(open, at = null) {
  $('form').hidden = !open;
  $('sheet').classList.toggle('editing', open);
  if (!open) return;
  showMore(false);
  $('sheet').scrollTop = 0;
  if (!at) return;
  const covered = $('sheet').getBoundingClientRect().top;
  const y = map.project(at).y;
  if (y > covered - 40 || y < 70) map.easeTo({ center: at, offset: [0, -(innerHeight - covered) / 2], duration: 300 });
}

new ResizeObserver(() => document.documentElement.style.setProperty('--sheet', `${$('sheet').offsetHeight}px`))
  .observe($('sheet'));

const fail = m => { $('status').replaceChildren(Object.assign(document.createElement('span'), { className:'bad', textContent:m })); };

$('bar').addEventListener('click', e => {
  const button = e.target.closest('button[data-mode]');
  if (button) setMode(button.dataset.mode);
});
$('more').addEventListener('click', () => showMore($('more-menu').hidden));
document.addEventListener('keydown', e => { if (e.key === 'Escape') showMore(false); });
document.addEventListener('pointerdown', e => { if (!$('bar').contains(e.target)) showMore(false); });

$('tools-open').addEventListener('click', () => { renderSavedDrafts(); $('tools').showModal(); });
$('tools-close').addEventListener('click', () => $('tools').close());
// A tap on the dimmed backdrop lands on the dialog element itself.
$('tools').addEventListener('click', e => { if (e.target === $('tools')) $('tools').close(); });

$('photo-import-open').addEventListener('click', () => $('photo-import').click());
$('photo-import').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    if (payload?.version !== 1 || !Array.isArray(payload.photos)) throw new Error();
    const incoming = payload.photos.filter(photo => typeof photo?.source === 'string' && validCoord(photo.at))
      .map(photo => ({ source:photo.source, at:photo.at, ...(typeof photo.capturedAt === 'string' ? { capturedAt:photo.capturedAt } : {}) }));
    if (!incoming.length) return fail('no usable photo coordinates in that file');
    const known = new Set(photoDrafts.map(photo => `${photo.source}:${photo.at.join(',')}`));
    photoDrafts = [...photoDrafts, ...incoming.filter(photo => !known.has(`${photo.source}:${photo.at.join(',')}`))];
    writePhotoDrafts(photoDrafts); drawPhotoDrafts(); drawPhotoPreviews(); renderPhotoDrafts();
    $('status').textContent = `${incoming.length} photo coordinate${incoming.length === 1 ? '' : 's'} ready for review`;
  } catch { fail('that is not a valid photo-coordinate import file'); }
});

$('photo-preview-open').addEventListener('click', () => $('photo-preview-import').click());
$('photo-preview-import').addEventListener('change', event => {
  const matched = [];
  for (const file of event.target.files ?? []) {
    if (!photoDrafts.some(photo => photo.source === file.name)) continue;
    URL.revokeObjectURL(photoPreviewUrls.get(file.name));
    photoPreviewUrls.set(file.name, URL.createObjectURL(file));
    matched.push(file.name);
  }
  event.target.value = '';
  if (!matched.length) return fail('none of those images match an imported photo filename');
  $('photo-previews-toggle').hidden = false;
  setPhotoPreviewVisibility(true);
  $('status').textContent = `${matched.length} local photo preview${matched.length === 1 ? '' : 's'} added`;
});
$('photo-previews-toggle').addEventListener('click', () => setPhotoPreviewVisibility(!photoPreviewVisible));
$('photo-lightbox-close').addEventListener('click', () => $('photo-lightbox').close());

for (const [id, value] of [['geom-point','point'],['geom-area','area']]) {
  $(id).addEventListener('click', () => {
    geom = value; draft = [];
    $('geom-point').setAttribute('aria-pressed', String(geom === 'point'));
    $('geom-area').setAttribute('aria-pressed', String(geom === 'area'));
    refresh();
  });
}

$('locate').addEventListener('click', () => {
  if (!navigator.geolocation) return fail('no geolocation in this browser');
  $('status').textContent = 'locating…';
  navigator.geolocation.getCurrentPosition(p => {
    const { longitude, latitude, accuracy } = p.coords;
    const coord = [+longitude.toFixed(7), +latitude.toFixed(7)];
    if (mode === 'path' || (mode === 'feature' && geom === 'area')) draft.push(coord);
    else draft = [coord];
    refresh();
    if (accuracy > 20) fail(`±${Math.round(accuracy)}m — too rough, tap instead`);
  }, e => fail(e.code === 1 ? 'permission denied' : 'needs https or localhost'),
     { enableHighAccuracy:true, timeout:10000, maximumAge:0 });
});

$('entrance').addEventListener('click', () => {
  markingEntrance = !markingEntrance;
  $('entrance').setAttribute('aria-pressed', String(markingEntrance));
  if (markingEntrance) $('entrance').textContent = 'Now tap the gate…';
});

$('spot').addEventListener('click', () => {
  if (!anchor) return fail('pick the building first');
  markingSpot = !markingSpot;
  $('spot').setAttribute('aria-pressed', String(markingSpot));
  if (markingSpot) $('spot').textContent = 'Now tap the room…';
});

$('undo').addEventListener('click', () => { draft.pop(); refresh(); });
$('finish').addEventListener('click', () => { showForm(true); refresh(); });
$('cancel').addEventListener('click', () => {
  draft = []; anchor = null;
  editing = null; $('save').textContent = 'Save';
  map.getSource('picked')?.setData(empty);
  clearCluster(); showKind();
  showForm(false); refresh();
});

function record() {
  const name = $('name').value.trim();
  const note = $('note').value.trim();
  if (mode === 'place') {
    const r = { anchor: anchor.id, category: chosen('category') };
    if ($('levels').value) r.levels = Number($('levels').value);
    if ($('short').value.trim()) r.short_name = $('short').value.trim();
    if (entrances.length) r.entrances = entrances;
    if (note) r.note = note;
    return r;
  }
  if (mode === 'room') {
    const r = { anchor: anchor.id, floor: Number($('floor').value || 0), kind: chosen('kind') };
    if (r.kind === 'cluster') {
      r.name = $('cluster-name').value.trim();
      r.cabins = cabinRows();
      if (spot) r.at = spot;
      if (note) r.note = note;
      return r;
    }
    if (spot) r.at = spot;
    if (name) r.name = name;
    if ($('room').value.trim()) r.room = $('room').value.trim();
    if (r.kind === 'cabin' && $('teacher').value.trim()) r.teacher = $('teacher').value.trim();
    if (note) r.note = note;
    return r;
  }
  if (mode === 'construction') {
    const r = { id: `con-${randomId()}`,
                anchor: anchor.id, since: $('since').value };
    if ($('until').value) r.until = $('until').value;
    if (note) r.note = note;
    return r;
  }
  if (mode === 'path') {
    const props = { highway: $('highway').value, access: $('access').value };
    if (note) props.note = note;
    return { type:'Feature', geometry: draftGeometry(), properties: props };
  }
  const props = { id: `${/^[a-z0-9_]{1,40}$/.test($('amenity').value) ? $('amenity').value : 'poi'}-${randomId()}`,
                  category: chosen('category'), surveyed: new Date().toISOString().slice(0,10), osm:'pending' };
  if ($('amenity').value) props.amenity = $('amenity').value;
  if ($('capacity').value) props.capacity = Number($('capacity').value);
  if ($('covered').checked) props.covered = true;
  if (props.amenity === 'stall') {
    props.since = $('stall-since').value;
    props.until = $('stall-until').value;
  }
  if (name) props.name = name;
  if (note) props.note = note;
  return { type:'Feature', geometry: draftGeometry(), properties: props };
}

$('save').addEventListener('click', () => {
  if (ANCHORS[mode] ? !anchor : !draftGeometry()) return;
  const bucket = mode === 'place' ? 'places' : mode === 'room' ? 'rooms'
    : mode === 'construction' ? 'construction' : mode === 'path' ? 'paths' : 'features';
  const next = record();
  if (bucket === 'rooms') {
    if (next.kind === 'cluster' && !next.name) return fail('Give the cluster a name, like Cluster B');
    if (next.kind === 'cluster' && !next.cabins.length) return fail('Add at least one cabin');
    const clash = numberClash(next);
    if (clash) return fail(clash);
  }
  if (editing?.bucket === bucket) saved[bucket][editing.index] = next;
  else saved[bucket].push(next);
  editing = null; $('save').textContent = 'Save';
  write(saved);
  draft = []; anchor = null; snapped = 0;
  entrances = []; markingEntrance = false;
  spot = null; markingSpot = false;
  $('spot').textContent = 'Tap the room on the map';
  $('spot').setAttribute('aria-pressed', 'false');
  $('entrance').setAttribute('aria-pressed', 'false');
  $('entrance').textContent = 'Tap a gate on the map';
  map.getSource('picked')?.setData(empty);
  showForm(false);
  for (const id of ['levels','short','name','note','room','teacher','capacity','until']) $(id).value = '';
  clearCluster(); showKind();
  $('covered').checked = false;
  refresh();
});

$('export').addEventListener('click', () => {
  const which = $('export-file').value;
  const rows = saved[which];
  const payload = (which === 'paths' || which === 'features')
    ? { type:'FeatureCollection', features: rows } : rows;
  $('json').value = JSON.stringify(payload, null, 2);
  $('out').hidden = false;
  $('json').scrollIntoView({ block:'nearest' });
});

$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('json').value); $('copy').textContent = 'Copied'; }
  catch { $('json').select(); $('copy').textContent = 'Select all and copy'; }
  setTimeout(() => $('copy').textContent = 'Copy', 2000);
});

$('clear').addEventListener('click', () => {
  const total = Object.values(saved).reduce((n, v) => n + v.length, 0);
  if (!total) return;
  if (!confirm(`Delete all ${total} surveyed records? Export first if you have not.`)) return;
  saved = blank(); editing = null; $('save').textContent = 'Save';
  sent = new Set(); writeSent();
  write(saved); $('out').hidden = true; refresh();
});

// The same identities the server uses to tell an edit of a published record from a new one.
const identity = (bucket, row) => identityOf(`${bucket}.json`, row);
const opFor = (bucket, row) => {
  const key = identity(bucket, row);
  return key != null && committed[bucket].some(other => identity(bucket, other) === key) ? 'edit' : 'add';
};
const unsent = () => Object.entries(saved)
  .flatMap(([bucket, rows]) => rows.filter(row => !isSent(bucket, row)).map(row => ({ bucket, row })));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function showSendState() {
  const waiting = unsent().length;
  const total = Object.values(saved).reduce((n, rows) => n + rows.length, 0);
  // Drawing a path or feature already fills the bar; the ⋯ menu still sends.
  $('send-open').hidden = !waiting || Boolean(DRAWS[mode]);
  $('send-open').textContent = `Send ${waiting} for review`;
  $('send').disabled = !waiting;
  $('send').textContent = waiting ? `Submit ${waiting} for review` : 'Submit for review';
  $('send-summary').textContent = waiting
    ? `${plural(waiting, 'record')} not sent yet. A reviewer checks them before they go on the map.`
    : total ? 'Everything saved on this phone has been sent.' : 'Save some records on the map first.';
  $('clear-sent').hidden = !Object.entries(saved).some(([bucket, rows]) => rows.some(row => isSent(bucket, row)));
  $('signed-in').textContent = session.email ? `Signed in as ${session.email}` : 'Signed in with Google';
}

function result(kind, text, list = []) {
  const box = $('send-result');
  box.className = kind;
  box.replaceChildren(text);
  if (!list.length) return;
  const ul = document.createElement('ul');
  ul.append(...list.map(line => Object.assign(document.createElement('li'), { textContent: line })));
  box.append(ul);
}

// The tool keeps working after Google's hour-long token runs out; only sending asks again.
function askToSignIn(message) {
  result('bad', message);
  $('send-signin').hidden = false;
  signInButton($('send-signin')).catch(() => result('bad', "Couldn't load Google sign-in. Check your connection."));
}

onSignIn(() => {
  $('send-signin').hidden = true;
  showSendState();
  result('good', 'Signed in again. Press Submit to send.');
});

async function send() {
  if (!fresh()) return askToSignIn('Your Google sign-in has run out. Sign in again, then press Submit.');
  const batch = unsent().slice(0, MAX_CHANGES);
  if (!batch.length) return result('good', 'Nothing new to send.');
  const body = JSON.stringify({ key: randomId() + randomId(), changes: batch.map(({ bucket, row }) =>
    ({ file: `${bucket}.json`, op: opFor(bucket, row), record: row })) });
  $('send').disabled = true;
  result('', 'Sending…');
  let reply;
  try {
    reply = await call('', { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
  } catch {
    showSendState();
    return result('bad', "Couldn't reach the server. Your drafts are safe on this phone, try again in a minute.");
  }
  if (reply.status === 201) {
    for (const { bucket, row } of batch) sent.add(fingerprint(bucket, row));
    writeSent();
    refresh();
    const left = unsent().length;
    result('good', `Sent ${plural(batch.length, 'record')} for review. Thank you! `
      + (left ? `${left} more to go, press Submit again.` : 'They stay on this phone, marked as sent.'));
    $('status').textContent = `Sent ${batch.length} for review`;
    return;
  }
  showSendState();
  if (reply.status === 401) {
    forget();
    return askToSignIn('Your Google sign-in has run out. Sign in again, then press Submit.');
  }
  if (reply.status === 422) return result('bad', 'The server found problems. Fix these drafts, then send again:', reply.errors);
  const said = reply.errors[0];
  result('bad', said ? `${said[0].toUpperCase()}${said.slice(1)}.` : `The server could not take this (${reply.status}). Your drafts are safe, try again later.`);
}

$('send').addEventListener('click', send);
$('send-open').addEventListener('click', () => {
  renderSavedDrafts();
  $('tools').showModal();
  $('tools').scrollTop = 0;
});
$('sign-out').addEventListener('click', () => {
  forget();
  location.reload();
});
$('clear-sent').addEventListener('click', () => {
  for (const bucket of Object.keys(saved)) saved[bucket] = saved[bucket].filter(row => !isSent(bucket, row));
  sent = new Set(); writeSent();
  editing = null; $('save').textContent = 'Save';
  write(saved); refresh();
});
showSendState();

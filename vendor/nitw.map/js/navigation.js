import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { CAMPUS_CENTRE, contains, metres, validEntrances } from './geo.js';
import { buildGraph, campusHour } from './graph.js';
import { parkingLots, planJourney } from './park.js';
import { SPEED_MS, nearestEdge } from './route.js';
import { blend, circle } from './fix.js';
import { MEET_LABEL, meetLink, meetParam, parseMeet } from './meet.js';
import { buildIndex, nearest, popular, search, resultContext, destinationLabel } from './search.js';

const ICONS = {
  walk: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11.5" cy="3.2" r="1.7"/><path d="M11 7 L8.4 9.6 L10.2 12 L9 17"/><path d="M11 7 L13.6 8.6 L15.5 12"/><path d="M8.4 9.6 L5.5 11"/><path d="M10.2 12 L13.4 17"/></svg>',
  cycle: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="4.6" cy="13.6" r="3.4"/><circle cx="15.4" cy="13.6" r="3.4"/><path d="M4.6 13.6 L8.4 6.6 L12 6.6 M8.8 6.6 L15.4 13.6"/><circle cx="13.2" cy="3.4" r="1.3"/></svg>',
  drive: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 12.4 h14.8 v3 h-2.2 a1.7 1.7 0 0 1-3.4 0 h-3.6 a1.7 1.7 0 0 1-3.4 0 H2.6 z"/><path d="M4 12.4 L5.6 7.6 h8.8 L16 12.4"/></svg>'
};
const VERB = { walk: 'Walking', cycle: 'Cycling', drive: 'Driving' };
const GO = { walk: 'Walk', cycle: 'Cycle', drive: 'Drive' };
const NEEDS = [
  ['Washroom', ['toilets']],
  ['Water', ['drinking_water']],
  ['Mess', ['food_court', 'canteen']],
  ['Food', ['cafe', 'fast_food', 'restaurant', 'ice_cream']],
  ['ATM', ['atm', 'bank']],
  ['Cycle parking', ['bicycle_parking']]
];
const $ = id => document.getElementById(id);

// Colours come from CSS custom properties so the pin follows the theme without
// being rebuilt. Start is pale, destination takes the route colour.
const teardrop = label => `
<svg width="46" height="46" viewBox="-23 -46 46 46" aria-hidden="true">
  <ellipse cx="0" cy="-1.5" rx="7.5" ry="2.8" fill="var(--pin-shadow)"/>
  <path d="M0 -2 c -6.8 -10 -12 -14.6 -12 -22 a 12 12 0 1 1 24 0 c 0 7.4 -5.2 12 -12 22 z"
        fill="var(--pin-fill)" stroke="var(--pin-ring)" stroke-width="2"/>
  <circle cx="0" cy="-24" r="8.6" fill="var(--pin-disc)"/>
  <text x="0" y="-20.2" text-anchor="middle" font-family="'Barlow SC',sans-serif"
        font-size="13.5" font-weight="600" fill="var(--pin-text)">${label}</text>
</svg>`;

// Not a teardrop: this is not an end of the journey, just where the vehicle is
// left, so it sits flat on the map instead of pointing at a spot.
const parkDisc = `<svg width="30" height="30" viewBox="-15 -15 30 30" aria-hidden="true">
  <circle cx="0" cy="0" r="10.5" fill="var(--pin-fill)" stroke="var(--pin-ring)" stroke-width="2"/>
  <text x="0" y="4.6" text-anchor="middle" font-family="'Barlow SC',sans-serif"
        font-size="14" font-weight="600" fill="var(--pin-text)">P</text></svg>`;

const dot = `<svg width="44" height="44" viewBox="-22 -22 44 44" aria-hidden="true">
  <path class="me-beam" d="M0 0 L-9 -20 A22 22 0 0 1 9 -20 Z" fill="var(--link)" opacity=".38"/>
  <circle cx="0" cy="0" r="11" fill="#FFFFFF" opacity=".18"/>
  <circle cx="0" cy="0" r="6" fill="#FFFFFF" stroke="#0B0C0D" stroke-width="2.5"/></svg>`;

// A stop on the way: numbered, flat like the parking disc, and draggable.
const stopDisc = n => `<svg width="30" height="30" viewBox="-15 -15 30 30" aria-hidden="true">
  <circle cx="0" cy="0" r="10.5" fill="var(--pin-end)" stroke="var(--pin-ring)" stroke-width="2"/>
  <text x="0" y="4.6" text-anchor="middle" font-family="'Barlow SC',sans-serif"
        font-size="13" font-weight="600" fill="var(--pin-end-ink)">${n}</text></svg>`;

const MAX_STOPS = 3;

export function initNavigation(map, data, sheets) {
  const index = buildIndex(data);
  const graphs = {};
  const state = { from: null, to: null, via: [], route: null, park: null, shortcuts: false,
                  watch: null, position: null, travel: 'walk' };
  let picking = null;
  let active = null;
  let consumed = false;
  let contextMenu = null;
  let contextMarker = null;
  let suppressContextCloseUntil = 0;

  const lots = {};
  let graphHour = null;
  const graphOf = mode => {
    const hour = campusHour();
    if (graphHour !== hour) {
      for (const key of Object.keys(graphs)) delete graphs[key];
      graphHour = hour;
    }
    const id = state.shortcuts ? `${mode}+shortcuts` : mode;
    return graphs[id] ??= buildGraph([data.roads, data.paths],
      { profile: mode, hour, shortcuts: state.shortcuts });
  };
  const lotsOf = mode => (lots[mode] ??=
    parkingLots([data.buildings, data.amenities], mode));

  const plan = (mode, from, to) => planJourney({
    profile: mode, vehicle: graphOf(mode), walk: graphOf('walk'), from, to,
    lots: lotsOf(mode), ways: [data.roads, data.paths]
  });

  // Where the vehicle is left. Not draggable, and not an end of the route.
  function showPark(park) {
    state.park?.remove();
    state.park = null;
    if (!park) return;
    const node = document.createElement('div');
    node.className = 'pin pin-park';
    node.innerHTML = park.verified ? parkDisc : dot;
    node.title = park.verified ? (park.name ?? 'Mapped parking') : 'Vehicle route ends · continue on foot';
    state.park = new maplibregl.Marker({ element: node, anchor: 'center' })
      .setLngLat(park.coord).addTo(map);
  }

  // Built as a whole sentence: "to" only makes sense when there is a place to name.
  const rideText = (mode, park) => park.verified
    ? `${GO[mode]} to ${park.name ?? 'mapped parking'}`
    : `${VERB[mode]} route ends${park.road ? ` at ${park.road}` : ' here'} · continue on foot`;

  const setRoute = features =>
    map.getSource('route').setData({ type: 'FeatureCollection', features });

  function marker(which, coord) {
    const node = document.createElement('div');
    node.className = `pin pin-${which}`;
    node.innerHTML = teardrop(which === 'from' ? 'A' : 'B');
    const m = new maplibregl.Marker({ element: node, draggable: true, anchor: 'bottom' })
      .setLngLat(coord).addTo(map);
    m.on('dragend', () => {
      const p = m.getLngLat();
      state[which] = { coord: [p.lng, p.lat], label: 'Dropped pin', marker: m, gates: doorsAt([p.lng, p.lat]) };
      $(`route-${which}`).value = 'Dropped pin';
      recompute({ fit: false });
    });
    return m;
  }

  // A point inside a building leaves by its doors, never straight through a wall.
  function doorsAt(coord) {
    for (const f of data.buildings.features) {
      if (!contains(f.geometry, coord)) continue;
      const gates = validEntrances(f.geometry, data.entrances.get(f.properties['@id']));
      if (gates.length) return gates;
    }
    return null;
  }

  function stopMarker(entry) {
    const node = document.createElement('div');
    node.className = 'pin pin-via';
    const m = new maplibregl.Marker({ element: node, draggable: true, anchor: 'center' })
      .setLngLat(entry.coord).addTo(map);
    m.on('dragend', () => {
      const p = m.getLngLat();
      Object.assign(entry, { coord: [p.lng, p.lat], label: 'Dropped pin', gates: doorsAt([p.lng, p.lat]) });
      showStops();
      recompute();
    });
    return m;
  }

  function setStop(i, coord, label, hit = null) {
    state.via[i]?.marker.remove();
    const entry = { coord, label, gates: hit?.gates?.length ? hit.gates : doorsAt(coord) };
    entry.marker = stopMarker(entry);
    state.via[i] = entry;
    showStops();
    clearResults();
    recompute();
  }

  function addStop(coord = null, label = 'Dropped pin', hit = null) {
    if (state.via.length >= MAX_STOPS) return;
    state.via.push(null);
    if (coord) return setStop(state.via.length - 1, coord, label, hit);
    showStops();
    $('route-vias').querySelector('.field:last-child input')?.focus();
  }

  function removeStop(i) {
    state.via[i]?.marker.remove();
    state.via.splice(i, 1);
    showStops();
    clearResults();
    recompute();
  }

  function showStops() {
    const box = $('route-vias');
    box.replaceChildren();
    state.via.forEach((stop, i) => {
      const row = document.createElement('label');
      row.className = 'field';
      row.innerHTML = `<span class="dot-via" aria-hidden="true">${i + 1}</span>
        <input placeholder="Choose a stop" autocomplete="off" />
        <button class="icon-btn" type="button">
          <svg width="14" height="14" viewBox="0 0 16 16" stroke="var(--dim)" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3 L13 13M13 3 L3 13"/></svg>
        </button>
        <button class="icon-btn row-grip" type="button" title="Drag to reorder"><svg width="14" height="16" viewBox="0 0 14 16" fill="var(--dim)" aria-hidden="true"><circle cx="4.5" cy="3" r="1.4"/><circle cx="9.5" cy="3" r="1.4"/><circle cx="4.5" cy="8" r="1.4"/><circle cx="9.5" cy="8" r="1.4"/><circle cx="4.5" cy="13" r="1.4"/><circle cx="9.5" cy="13" r="1.4"/></svg></button>`;
      const input = row.querySelector('input');
      input.value = stop?.label ?? '';
      input.setAttribute('aria-label', `Stop ${i + 1}`);
      input.addEventListener('input', () => lookup(i, input));
      input.addEventListener('focus', () => { if (!input.value.trim()) suggest(i); });
      row.querySelector('.row-grip').setAttribute('aria-label', `Move stop ${i + 1}`);
      const remove = row.querySelector('button');
      remove.setAttribute('aria-label', `Remove stop ${i + 1}`);
      remove.addEventListener('click', e => { e.preventDefault(); removeStop(i); });
      box.append(row);
      if (stop) stop.marker.getElement().innerHTML = stopDisc(i + 1);
    });
    $('add-stop').disabled = state.via.length >= MAX_STOPS;
  }

  // Every row can move, as in other map apps: a stop can become the start.
  function reorder(order) {
    const ends = [state.from, ...state.via, state.to];
    const next = order.map(i => ends[i]);
    if (!next[0] || !next.at(-1)) return false;
    const [first, ...rest] = next.map(e => e && (({ marker: _, ...kept }) => kept)(e));
    const last = rest.pop();
    for (const e of ends) e?.marker.remove();
    state.from = { ...first, marker: marker('from', first.coord) };
    state.to = { ...last, marker: marker('to', last.coord) };
    $('route-from').value = first.label;
    $('route-to').value = last.label;
    state.via = rest.map(item => {
      if (!item) return null;
      const entry = { ...item };
      entry.marker = stopMarker(entry);
      return entry;
    });
    showStops();
    clearResults();
    recompute();
    return true;
  }

  const rows = () => [...$('route-fields').querySelectorAll('.field')];

  function move(from, to) {
    const order = rows().map((_, i) => i);
    order.splice(to, 0, ...order.splice(from, 1));
    if (!reorder(order)) $('route-info').textContent = 'The start and the destination need a place first';
    return rows()[to]?.querySelector('.row-grip');
  }

  $('route-fields').addEventListener('keydown', e => {
    const grip = e.target.closest('.row-grip');
    if (!grip || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const all = rows(), at = all.indexOf(grip.closest('.field'));
    const to = at + (e.key === 'ArrowUp' ? -1 : 1);
    if (to >= 0 && to < all.length) move(at, to)?.focus();
  });

  $('route-fields').addEventListener('pointerdown', e => {
    const grip = e.target.closest('.row-grip');
    if (!grip) return;
    e.preventDefault();
    const all = rows(), row = grip.closest('.field'), from = all.indexOf(row);
    const boxes = all.map(r => r.getBoundingClientRect());
    const step = all.length > 1 ? boxes[1].top - boxes[0].top : 0;
    let to = from;
    grip.setPointerCapture(e.pointerId);
    row.classList.add('dragging');
    const follow = ev => {
      const dy = ev.clientY - e.clientY;
      row.style.transform = `translateY(${dy}px)`;
      const mid = boxes[from].top + boxes[from].height / 2 + dy;
      const below = boxes.findIndex(b => mid < b.bottom);
      to = below === -1 ? all.length - 1 : below;
      all.forEach((r, i) => {
        if (i === from) return;
        const shift = from < to && i > from && i <= to ? -step : from > to && i >= to && i < from ? step : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const done = () => {
      grip.removeEventListener('pointermove', follow);
      for (const r of all) r.style.transform = '';
      row.classList.remove('dragging');
      if (to !== from) move(from, to);
    };
    grip.addEventListener('pointermove', follow);
    grip.addEventListener('pointerup', done, { once: true });
    grip.addEventListener('pointercancel', done, { once: true });
  });

  function place(which, coord, label, hit = null) {
    if (!coord) return;
    state[which]?.marker.remove();
    state[which] = {
      coord, label, marker: marker(which, coord),
      gates: hit?.gates?.length ? hit.gates : doorsAt(coord),
      geometry: hit?.geometry ?? null
    };
    $(`route-${which}`).value = label;
    clearResults();
    recompute();
  }

  function recompute({ fit = true } = {}) {
    const card = $('result-card');
    if (!state.from || !state.to) {
      setRoute([]); showPark(null); state.route = null; card.hidden = true;
      $('route-info').textContent = state.from ? 'Now choose a destination' : '';
      syncUrl();
      return;
    }
    const trip = tripFor(state.travel);
    const from = trip?.from ?? state.from.coord, to = trip?.to ?? state.to.coord;
    for (const [which, coord] of [['from', from], ['to', to]]) {
      state[which].coord = coord; state[which].marker.setLngLat(coord);
    }
    trip?.parts?.slice(0, -1).forEach((part, i) => {
      const stop = stops()[i];
      stop.coord = part.to; stop.marker.setLngLat(part.to);
    });
    const approaches = trip?.approaches ?? [];
    state.route = trip && { ...trip, coordinates: trip.legs.flatMap(l => l.route.coordinates) };
    if (!trip) {
      setRoute([]); showPark(null); card.hidden = true;
      syncUrl();
      $('route-info').textContent = 'No route between those points';
      return;
    }
    $('route-info').textContent = '';
    $('result-distance').textContent = `${far(trip.distance)} · ${trip.minutes} min`;
    const count = stops().length;
    $('result-ends').textContent = `${state.from.label} → ${state.to.label}`
      + (count ? ` · ${count} stop${count > 1 ? 's' : ''}` : '');
    $('result-icon').innerHTML = ICONS[state.travel];
    $('result-hint').textContent = trip.approachDistance >= 1
      ? `${VERB[state.travel]} · ${Math.round(trip.approachDistance)} m dotted approach · connection not surveyed`
      : `${VERB[state.travel]} · drag pin A or B to move either end`;
    showLegs(trip);
    showPark(trip.park);
    showEtas(trip);
    card.hidden = !$('route-sheet').hidden || !$('cat-sheet').hidden || !$('detail').hidden;

    // Dotted connectors show approximate approaches separately from mapped ways.
    const features = trip.legs.map(leg => {
      const coords = [...leg.route.coordinates];
      for (const [a, b] of leg.route.approaches ?? []) {
        if (metres(coords[0], b) < 0.5) coords.shift();
        else if (metres(coords.at(-1), b) < 0.5) coords.pop();
      }
      if (coords.length === 1) coords.push(coords[0]);
      return { type: 'Feature', properties: { leg: leg.mode === 'walk' ? 'walk' : 'ride' },
        geometry: { type: 'LineString', coordinates: coords } };
    });
    features.push(...approaches.map(coordinates => ({ type: 'Feature', properties: { leg: 'approach' },
      geometry: { type: 'LineString', coordinates } })));
    setRoute(features);
    if (fit) showWhole(state.route.coordinates);
    syncUrl();
  }

  // The whole route in view, clear of the panels that cover part of the map.
  function showWhole(coordinates) {
    if (!coordinates?.length) return;
    const lons = coordinates.map(c => c[0]), lats = coordinates.map(c => c[1]);
    const phone = matchMedia('(max-width: 899px)').matches;
    const padding = phone
      ? { top: 90, left: 36, right: 36, bottom: Math.round(Math.max(...['route-sheet', 'result-card'].map(id => ($(id).hidden ? 0 : $(id).offsetHeight)), 120) + 50) }
      : { top: 90, left: 440, right: 80, bottom: 120 };
    map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]],
      { padding, duration: 900, maxZoom: 18, pitch: 0, bearing: map.getBearing() });
  }

  function showLegs(trip) {
    const list = $('result-legs');
    list.replaceChildren();
    if (trip.parts) {
      list.hidden = false;
      const names = [...stops().map(s => s.label), state.to.label];
      trip.parts.forEach((part, i) => {
        const li = document.createElement('li');
        li.innerHTML = `<span class="leg-icon">${ICONS[state.travel]}</span>
          <span class="leg-text"></span><span class="leg-figure"></span>`;
        li.querySelector('.leg-text').textContent = i < names.length - 1 ? `Stop ${i + 1}: ${names[i]}` : `Then to ${names[i]}`;
        li.querySelector('.leg-figure').textContent = `${part.minutes} min · ${far(part.distance)}`;
        list.appendChild(li);
      });
      return;
    }
    list.hidden = trip.legs.length < 2;
    if (list.hidden) return;
    const step = (mode, text, route) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="leg-icon">${ICONS[mode]}</span>
        <span class="leg-text"></span><span class="leg-figure"></span>`;
      li.querySelector('.leg-text').textContent = text;
      li.querySelector('.leg-figure').textContent = `${route.minutes} min · ${far(route.distance)}`;
      list.appendChild(li);
    };
    const [ride, stroll] = trip.legs;
    step(ride.mode, rideText(ride.mode, trip.park), ride.route);
    step('walk', `Walk the rest to ${state.to.label}`, stroll.route);
  }

  function clearResults() { $('route-results').replaceChildren(); }

  const anchorPoint = () => state.from?.coord ?? [map.getCenter().lng, map.getCenter().lat];

  function buildNeeds() {
    const panel = $('needs');
    panel.replaceChildren();
    for (const [label, kinds] of NEEDS) {
      const found = index.filter(e => e.amenity && kinds.includes(e.amenity)).length;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.need = label;
      button.disabled = found === 0;
      button.innerHTML = `<span></span><span class="n">${found}</span>`;
      button.firstChild.textContent = label;
      button.title = found ? `${found} mapped` : 'None surveyed yet';
      button.addEventListener('click', () => {
        const [hit] = nearest(index, kinds, anchorPoint());
        if (!hit) return;
        place('to', hit.coordinates, hit.name, hit);
      });
      panel.appendChild(button);
    }
  }

  function syncUrl() {
    const params = new URLSearchParams();
    const encode = end => end.label === 'Dropped pin' || end.label === 'My location'
      ? end.coord.map(v => v.toFixed(6)).join(',') : end.label;
    if (state.from) params.set('from', encode(state.from));
    for (const stop of stops()) params.append('via', encode(stop));
    if (state.to?.label === MEET_LABEL) params.set('meet', meetParam(state.to.coord));
    else if (state.to) params.set('to', encode(state.to));
    if (state.travel !== 'walk') params.set('mode', state.travel);
    const query = params.toString();
    history.replaceState(null, '', query ? `?${query}` : location.pathname);
  }

  function resolveParam(value) {
    if (!value) return null;
    const coords = value.split(',').map(Number);
    if (coords.length === 2 && coords.every(Number.isFinite) && Math.abs(coords[0]) <= 180 && Math.abs(coords[1]) <= 90) {
      return { coord: coords, label: 'Dropped pin' };
    }
    // A link carries the label exactly as it was shown, floor and all, so try
    // that before fuzzy search, which knows nothing of "Ground floor".
    const hit = index.find(entry => destinationLabel(entry) === value) ?? search(index, value, 1)[0];
    return hit ? { coord: hit.coordinates, label: destinationLabel(hit), hit } : null;
  }

  function restoreFromUrl() {
    const params = new URLSearchParams(location.search);
    const mode = params.get('mode');
    if (mode && VERB[mode]) {
      state.travel = mode;
      for (const b of $('travel-modes').children)
        b.setAttribute('aria-pressed', String(b.dataset.travel === mode));
    }
    let restored = false;
    for (const which of ['from', 'to']) {
      const found = resolveParam(params.get(which));
      if (found) { place(which, found.coord, found.label, found.hit); restored = true; }
    }
    const meet = parseMeet(params.get('meet'));
    if (meet) {
      place('to', meet, MEET_LABEL);
      restored = true;
      say('A friend shared this meeting point. Tap the locate button for the way there.');
    }
    for (const value of params.getAll('via').slice(0, MAX_STOPS)) {
      const found = resolveParam(value);
      if (found) addStop(found.coord, found.label, found.hit);
    }
    return restored;
  }

  function showPickHint() {
    $('pick-hint-text').textContent =
      `Tap the map to set the ${picking === 'from' ? 'start' : 'destination'}`;
    $('pick-hint').hidden = false;
  }

  function hidePickHint() {
    $('pick-hint').hidden = true;
    for (const w of ['from', 'to']) $(`pick-${w}`)?.setAttribute('aria-pressed', 'false');
  }

  const far = m => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;

  // The walk from each pin to where the route meets a mapped way is part of the
  // trip. Counted in one place, so the card and the mode row cannot disagree.
  function measured(trip) {
    if (!trip) return null;
    const approaches = trip.legs.flatMap(l => l.route.approaches ?? []);
    const first = trip.legs[0].route.coordinates[0];
    const last = trip.legs.at(-1).route.coordinates.at(-1);
    let added = 0;
    for (const [a, b] of [[trip.from, first], [last, trip.to]]) {
      const gap = metres(a, b);
      if (gap >= 0.5) { approaches.push([a, b]); added += gap; }
    }
    return { ...trip, approaches,
      distance: trip.distance + added,
      minutes: trip.minutes + Math.round(added / SPEED_MS.walk / 60),
      approachDistance: approaches.reduce((sum, [a, b]) => sum + metres(a, b), 0) };
  }

  const stops = () => state.via.filter(Boolean);

  // Each stretch between stops is planned on its own and the totals added up.
  function tripFor(mode) {
    const ends = [state.from, ...stops(), state.to];
    const parts = [];
    for (let i = 1; i < ends.length; i++) {
      const part = measured(plan(mode, ends[i - 1], ends[i]));
      if (!part) return null;
      parts.push(part);
    }
    if (parts.length === 1) return parts[0];
    const sum = key => parts.reduce((total, part) => total + part[key], 0);
    return { parts, legs: parts.flatMap(p => p.legs), park: parts.at(-1).park,
      from: parts[0].from, to: parts.at(-1).to, approaches: parts.flatMap(p => p.approaches),
      distance: sum('distance'), minutes: sum('minutes'), approachDistance: sum('approachDistance') };
  }

  // The current mode was just planned for the card; the other two are planned here.
  function showEtas(current = null) {
    for (const mode of ['walk', 'cycle', 'drive']) {
      const slot = document.querySelector(`[data-eta="${mode}"]`);
      if (!slot) continue;
      if (!state.from || !state.to) { slot.textContent = ''; continue; }
      const trip = mode === state.travel && current ? current : tripFor(mode);
      slot.textContent = trip
        ? `${trip.minutes} min · ${far(trip.distance)}${trip.park ? (trip.park.verified ? ' + park' : ' + walk') : ''}`
        : '—';
    }
  }

  function showResults(hits, which, title = null) {
    const list = $('route-results');
    list.replaceChildren();
    if (title && which === 'from' && state.from?.label !== 'My location') {
      const mine = document.createElement('button');
      mine.type = 'button';
      mine.className = 'result-mine';
      mine.innerHTML = `<svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="var(--live)" stroke-width="1.7" aria-hidden="true"><circle cx="9" cy="9" r="4.6"/><circle cx="9" cy="9" r="1.7" fill="var(--live)"/></svg><span class="result-name">Your location</span>`;
      mine.addEventListener('click', () => { clearResults(); $('route-locate').click(); });
      list.appendChild(mine);
    }
    if (title && hits.length) {
      const head = document.createElement('p');
      head.className = 'results-title';
      head.textContent = title;
      list.appendChild(head);
    }
    for (const hit of hits) {
      const colour = hit.category ? data.categories[hit.category]?.color : null;
      const away = state.from && which === 'to'
        ? `${Math.round(metres(state.from.coord, hit.coordinates))} m away` : null;
      const button = document.createElement('button');
      button.type = 'button';
      button.innerHTML =
        `<span class="swatch-dot${colour ? '' : ' none'}" style="${colour ? `background:${colour}` : ''}"></span>` +
        `<span style="flex:1;min-width:0;display:flex;flex-direction:column">
           <span class="result-name"></span><span class="result-meta"></span></span>`;
      button.querySelector('.result-name').textContent = hit.name;
      button.querySelector('.result-meta').textContent =
        [resultContext(hit, data.categories), away]
          .filter(Boolean).join(' · ');
      button.addEventListener('click', () => typeof which === 'number'
        ? setStop(which, hit.coordinates, hit.name, hit) : place(which, hit.coordinates, hit.name, hit));
      list.appendChild(button);
    }
  }

  const suggest = which => showResults(popular(index).slice(0, 8), which, 'Popular places');
  const lookup = (which, input) => {
    if (!input.value.trim()) { $('route-info').textContent = ''; return suggest(which); }
    const hits = search(index, input.value, 6);
    $('route-info').textContent = hits.length ? '' : `No match for “${input.value}”`;
    showResults(hits, which);
  };
  // Suggestions stay long enough for a tap on one to land, then go if nothing was chosen.
  $('route-fields').addEventListener('focusout', () => setTimeout(() => {
    if (!$('route-fields').contains(document.activeElement)
        && ![...$('route-fields').querySelectorAll('input')].some(i => i.value && !isChosen(i))) clearResults();
  }, 250));
  const isChosen = input => input.id === 'route-from' ? !!state.from : input.id === 'route-to' ? !!state.to
    : !!state.via[[...$('route-vias').querySelectorAll('input')].indexOf(input)];

  for (const which of ['from', 'to']) {
    const input = $(`route-${which}`);
    input.addEventListener('keydown', e => {
      if (!state[which] || e.key.length > 1 && e.key !== 'Backspace') return;
      state[which].marker.remove();
      state[which] = null;
      input.value = e.key === 'Backspace' ? '' : e.key;
      e.preventDefault();
      input.dispatchEvent(new Event('input'));
      recompute();
    });
    input.addEventListener('input', () => { active = which; lookup(which, input); });
    input.addEventListener('focus', () => { active = which; if (!input.value.trim()) suggest(which); });

    $(`pick-${which}`)?.addEventListener('click', () => {
      picking = picking === which ? null : which;
      $(`pick-${which}`).setAttribute('aria-pressed', String(picking === which));
      if (picking) { sheets.close(); showPickHint(); } else hidePickHint();
    });
  }

  map.on('click', e => {
    if (contextMenu && Date.now() >= suppressContextCloseUntil) contextMenu.remove();
    if (!picking) return true;
    place(picking, [e.lngLat.lng, e.lngLat.lat], 'Dropped pin');
    $(`pick-${picking}`).setAttribute('aria-pressed', 'false');
    picking = null;
    $('route-info').textContent = '';
    consumed = true;
    hidePickHint();
    sheets.open('route-sheet');
    return false;
  });

  function say(text) {
    clearTimeout(noteTimer);
    $('locate-note').textContent = text;
    $('locate-note').hidden = false;
    noteTimer = setTimeout(() => { $('locate-note').hidden = true; }, 3500);
  }

  async function shareMeet(coord) {
    const url = meetLink(location.origin, coord);
    try {
      if (navigator.share) return await navigator.share({ title: 'Meet me here', text: 'Meet me here on the NITW campus map', url });
      await navigator.clipboard.writeText(url);
      say('Meeting link copied. Send it to your friends.');
    } catch (error) {
      if (error?.name !== 'AbortError') prompt('Copy this meeting link', url);
    }
  }

  function openRouteContext(coord, fromLongPress = false) {
    contextMenu?.remove();
    contextMarker?.remove();
    const point = document.createElement('div');
    point.className = 'pin-context';
    point.setAttribute('aria-hidden', 'true');
    contextMarker = new maplibregl.Marker({ element: point, anchor: 'center' })
      .setLngLat(coord).addTo(map);
    const menu = document.createElement('div');
    menu.id = 'route-context'; menu.className = 'route-context';
    const choices = [['from', 'Start', 'A', 'Start route here'], ['to', 'Destination', 'B', 'Set destination here']];
    if (state.from && state.to && state.via.length < MAX_STOPS) choices.splice(1, 0, ['via', 'Stop', '+', 'Add a stop here']);
    choices.push(['meet', 'Meet here', '↗', 'Share this spot as a meeting point']);
    for (const [which, text, letter, label] of choices) {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.set = which;
      button.setAttribute('aria-label', label);
      button.innerHTML = `<span class="context-letter" aria-hidden="true">${letter}</span><span>${text}</span>`;
      button.addEventListener('click', () => {
        contextMenu?.remove(); contextMenu = null;
        if (which === 'meet') return shareMeet(coord);
        if (which === 'via') addStop(coord);
        else place(which, coord, 'Dropped pin');
        sheets.open('route-sheet');
      });
      menu.append(button);
    }
    contextMenu = new maplibregl.Popup({ closeButton: false, closeOnClick: false,
      className: 'route-menu-popup', offset: 8 })
      .setLngLat(coord).setDOMContent(menu).addTo(map);
    contextMenu.on('close', () => {
      contextMarker?.remove();
      contextMarker = null;
      contextMenu = null;
    });
    if (fromLongPress) suppressContextCloseUntil = Date.now() + 700;
    menu.querySelector('button')?.focus();
  }

  map.on('contextmenu', e => {
    e.originalEvent?.preventDefault();
    openRouteContext([e.lngLat.lng, e.lngLat.lat]);
  });

  const longPressSurface = map.getCanvasContainer();
  let longPressTimer = null;
  let longPressStart = null;
  const cancelLongPress = () => {
    clearTimeout(longPressTimer);
    longPressTimer = null;
    longPressStart = null;
  };
  longPressSurface.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) { cancelLongPress(); return; }
    const touch = event.touches[0];
    longPressStart = { x: touch.clientX, y: touch.clientY };
    clearTimeout(longPressTimer);
    longPressTimer = setTimeout(() => {
      if (!longPressStart) return;
      const box = longPressSurface.getBoundingClientRect();
      const point = map.unproject([longPressStart.x - box.left, longPressStart.y - box.top]);
      openRouteContext([point.lng, point.lat], true);
      longPressTimer = null;
    }, 550);
  }, { passive: true });
  longPressSurface.addEventListener('touchmove', event => {
    if (!longPressStart || event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (Math.hypot(touch.clientX - longPressStart.x, touch.clientY - longPressStart.y) > 10)
      cancelLongPress();
  }, { passive: true });
  longPressSurface.addEventListener('touchend', cancelLongPress, { passive: true });
  longPressSurface.addEventListener('touchcancel', cancelLongPress, { passive: true });

  $('route-shortcuts')?.addEventListener('change', e => {
    state.shortcuts = e.target.checked;
    recompute();
  });

  for (const button of $('travel-modes').children) {
    button.addEventListener('click', () => {
      state.travel = button.dataset.travel;
      for (const b of $('travel-modes').children)
        b.setAttribute('aria-pressed', String(b === button));
      recompute();
    });
  }

  function clearAll() {
    contextMenu?.remove();
    for (const which of ['from', 'to']) {
      state[which]?.marker.remove();
      state[which] = null;
      $(`route-${which}`).value = '';
    }
    for (const stop of state.via) stop?.marker.remove();
    state.via = [];
    showStops();
    stopTracking(); clearResults(); setRoute([]); showPark(null);
    $('result-legs').hidden = true;
    state.route = null;
    $('result-card').hidden = true;
    $('route-info').textContent = '';
    syncUrl();
  }

  $('pick-cancel').addEventListener('click', () => {
    picking = null;
    hidePickHint();
    sheets.open('route-sheet');
  });

  $('result-share').addEventListener('click', async () => {
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      $('result-hint').textContent = 'Link copied';
    } catch {
      $('result-hint').textContent = url;
    }
    setTimeout(() => {
      $('result-hint').textContent = `${VERB[state.travel]} · drag pin A or B to move either end`;
    }, 2500);
  });

  new ResizeObserver(() => document.body.style.setProperty('--card-h', `${$('result-card').offsetHeight}px`))
    .observe($('result-card'));

  $('result-clear').addEventListener('click', clearAll);
  $('result-edit').addEventListener('click', () => sheets.open('route-sheet'));

  function showPosition(coord, accuracy) {
    if (!state.position) {
      const node = document.createElement('div');
      node.className = 'pin pin-me';
      node.innerHTML = dot;
      state.position = new maplibregl.Marker({ element: node, anchor: 'center', rotationAlignment: 'map' })
        .setLngLat(coord).addTo(map);
      showHeading();
    } else state.position.setLngLat(coord);
    state.position.getElement().title = `±${Math.round(accuracy)} m`;
  }

  const ROUTE_ACC_M = 100;
  const SNAP_M = 20;
  const AWAY_M = 3000;
  const ROUGH_MS = 10000;
  let lastFix = null;
  let estimate = null;
  let lastHere = null;
  const hereListeners = [];
  const tellHere = coord => {
    if (coord === lastHere) return;
    lastHere = coord;
    for (const fn of hereListeners) fn(coord);
  };
  let following = false;
  let takeStart = false;
  let asStart = true;
  let heard = false;
  let asked = false;
  let noteTimer = null;
  let roughSince = null;
  let compass = false;
  let heading = null;
  let sensed = false;
  let listening = false;
  let turnQueued = false;

  function tell(text, linger = 0) {
    if (text && !asked) return;
    clearTimeout(noteTimer);
    $('locate-note').textContent = text;
    $('locate-note').hidden = !text;
    if (text && linger) noteTimer = setTimeout(() => { $('locate-note').hidden = true; }, linger);
  }

  function follow(on) {
    following = on;
    $('map-locate').toggleAttribute('data-follow', on);
  }

  function setCompass(on) {
    compass = on;
    $('map-locate').toggleAttribute('data-compass', on);
  }

  function showHeading() {
    const node = state.position?.getElement();
    if (!node) return;
    node.classList.toggle('has-heading', heading !== null);
    if (heading !== null) state.position.setRotation(heading);
  }

  function turn(to) {
    heading = ((to % 360) + 360) % 360;
    if (turnQueued) return;
    turnQueued = true;
    requestAnimationFrame(() => {
      turnQueued = false;
      showHeading();
      const off = Math.abs(((map.getBearing() - heading) % 360 + 540) % 360 - 180);
      if (compass && off > 2) map.jumpTo({ bearing: heading });
    });
  }

  // iOS reports a compass heading; elsewhere only an absolute alpha is north-based.
  function onTurn(e) {
    const raw = Number.isFinite(e.webkitCompassHeading) ? e.webkitCompassHeading
      : (e.absolute || e.type === 'deviceorientationabsolute') && Number.isFinite(e.alpha) ? 360 - e.alpha : null;
    if (raw === null) return;
    sensed = true;
    turn(raw + (screen.orientation?.angle ?? 0));
  }

  function listenHeading() {
    if (listening) return;
    listening = true;
    window.addEventListener('deviceorientationabsolute', onTurn);
    window.addEventListener('deviceorientation', onTurn);
  }

  function tracking(on) {
    for (const id of ['route-locate', 'map-locate']) $(id).setAttribute('aria-pressed', String(on));
  }

  function showAccuracy(coord, acc) {
    const data = { type: 'FeatureCollection', features: coord ? [{ type: 'Feature', properties: {},
      geometry: { type: 'Polygon', coordinates: [circle(coord, Math.max(acc, 4))] } }] : [] };
    if (map.getSource('me-accuracy')) return map.getSource('me-accuracy').setData(data);
    map.addSource('me-accuracy', { type: 'geojson', data });
    map.addLayer({ id: 'me-accuracy', type: 'fill', source: 'me-accuracy',
      paint: { 'fill-color': '#5BC8FF', 'fill-opacity': .13, 'fill-outline-color': '#5BC8FF' } }, 'building-labels');
  }

  map.on('dragstart', () => { follow(false); setCompass(false); });
  map.on('rotatestart', e => { if (e.originalEvent) setCompass(false); });

  function onPosition(p) {
    estimate = blend(estimate, { coord: [p.coords.longitude, p.coords.latitude],
      acc: Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : 999, t: p.timestamp ?? Date.now() });
    const snap = nearestEdge(graphOf('walk'), estimate.coord);
    const coord = snap && snap.gap <= Math.min(SNAP_M, estimate.acc) ? snap.point : estimate.coord;
    const accuracy = estimate.acc;
    if (!sensed && Number.isFinite(p.coords.heading) && p.coords.speed > 1) turn(p.coords.heading);
    showPosition(coord, accuracy);
    showAccuracy(estimate.coord, accuracy);
    if (takeStart) {
      takeStart = false;
      state.from?.marker.remove();
      state.from = null;
    }
    const followsGps = state.from ? state.from.label === 'My location' : asStart;
    const away = metres(estimate.coord, CAMPUS_CENTRE);
    if (away > AWAY_M) {
      heard = false;
      tellHere(null);
      tell(`This device puts you ${(away / 1000).toFixed(1)} km from campus. Laptops guess from Wi-Fi or IP, `
        + 'which is often wrong. A phone with GPS shows where you really are.');
      return;
    }
    tellHere(coord);
    if (following) map.easeTo({ center: coord, zoom: Math.max(map.getZoom(), 17), duration: 500,
      bearing: compass && heading !== null ? heading : map.getBearing() });
    if (accuracy > ROUTE_ACC_M) {
      heard = false;
      roughSince ??= Date.now();
      tell(Date.now() - roughSince > ROUGH_MS
        ? `Still rough, within ${Math.round(accuracy)} m. Turn on Location (GPS) on your phone and allow precise location for this browser.`
        : `Rough position, within ${Math.round(accuracy)} m. Outdoors on a phone, GPS sharpens this in a few seconds.`);
      if (followsGps) $('route-info').textContent = `Finding you, accurate to ${Math.round(accuracy)} m so far…`;
      return;
    }
    roughSince = null;
    if (!heard) { heard = true; tell(`Located, within ${Math.round(accuracy)} m`, 2500); }
    if (!followsGps) return;
    if ($('route-info').textContent.startsWith('Finding you')) $('route-info').textContent = '';
    const moved = !lastFix || metres(lastFix, coord) >= Math.max(6, Math.min(accuracy, 30) / 2);
    if (!moved) return;
    lastFix = coord;
    if (!state.from) {
      state.from = { coord, label: 'My location', marker: marker('from', coord) };
      $('route-from').value = 'My location';
    } else {
      state.from.coord = coord;
      state.from.marker.setLngLat(coord);
    }
    state.from.gates = doorsAt(estimate.coord);
    recompute({ fit: false });
  }

  function stopTracking() {
    if (state.watch !== null) navigator.geolocation.clearWatch(state.watch);
    tellHere(null);
    state.watch = null;
    lastFix = null;
    estimate = null;
    follow(false);
    setCompass(false);
    heard = false;
    asked = false;
    roughSince = null;
    showAccuracy(null, 0);
    state.position?.remove();
    state.position = null;
    tracking(false);
  }

  function startLocation() {
    if (state.watch !== null) return;
    if (!navigator.geolocation) { $('route-info').textContent = 'No geolocation in this browser'; return; }
    tracking(true);
    state.watch = navigator.geolocation.watchPosition(onPosition, e => {
      if (e.code === 1) {
        $('route-info').textContent = 'Location permission denied';
        stopTracking();
        asked = true;
        return tell('Location is blocked for this site. Allow it in your browser\'s site settings, then try again.');
      }
      tell(e.code === 2
        ? 'Can\'t find your position. Turn on Location (GPS) in your phone\'s quick settings, then tap locate again.'
        : 'No GPS signal yet. Check that Location is on. Moving outdoors helps.');
      if (!$('route-sheet').hidden) $('route-info').textContent = e.code === 3
        ? 'Still looking for GPS. Moving outdoors helps.' : 'Location unavailable right now. Still trying.';
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  }

  const replay = () => onPosition({ coords: { longitude: estimate.coord[0], latitude: estimate.coord[1],
    accuracy: estimate.acc }, timestamp: Date.now() });

  $('route-locate').addEventListener('click', () => {
    if (state.watch !== null && following) return stopTracking();
    follow(true);
    asked = true;
    asStart = true;
    takeStart = !!state.from && state.from.label !== 'My location';
    if (estimate) return replay();
    $('route-info').textContent = 'Locating…';
    startLocation();
  });

  async function enterCompass() {
    const ask = window.DeviceOrientationEvent?.requestPermission;
    if (ask) {
      const answer = await ask.call(DeviceOrientationEvent).catch(() => 'denied');
      if (answer !== 'granted') return tell('Compass access was declined, so the map can\'t turn with you.', 3000);
    }
    listenHeading();
    setCompass(true);
    if (heading === null) tell('The map turns with you once the compass responds. Laptops usually have none.', 3000);
    else map.easeTo({ bearing: heading, duration: 300 });
  }

  // Like other map apps: find and follow, then turn with you, then back to north up.
  $('map-locate').addEventListener('click', () => {
    asked = true;
    if (compass) {
      setCompass(false);
      return map.easeTo({ bearing: 0, duration: 400 });
    }
    if (state.watch !== null && following) return enterCompass();
    follow(true);
    heard = false;
    listenHeading();
    if (state.watch === null) asStart = false;
    if (estimate) return replay();
    tell('Finding you…');
    startLocation();
  });

  $('add-stop').addEventListener('click', () => addStop());

  buildNeeds();
  const fromUrl = restoreFromUrl();

  return {
    state, index, place, addStop, removeStop, reorder, recompute, clearAll, fromUrl, startLocation,
    here: () => lastHere,
    onHere(fn) { hereListeners.push(fn); },
    find: (query, limit = 8) => search(index, query, limit),
    isPicking: () => picking !== null,
    tookClick() { const was = consumed; consumed = false; return was; },
    routeTo(coord, label, hit) { place('to', coord, label, hit); sheets.open('route-sheet'); }
  };
}

import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { CAMPUS_BOUNDS, centroid } from './geo.js';
import { isStall, stallOpen } from './stalls.js';

export const EVENT_CATEGORIES = new Set(['music', 'talk', 'sports', 'culture', 'workshop', 'other']);

const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const validEvent = event => event && typeof event === 'object'
  && typeof event.id === 'string' && event.id
  && typeof event.title === 'string' && event.title.trim()
  && EVENT_CATEGORIES.has(event.category)
  && typeof event.anchor === 'string' && event.anchor
  && validTime(event.startsAt) && validTime(event.endsAt)
  && Date.parse(event.endsAt) > Date.parse(event.startsAt);

export function liveEvents(records, at = new Date()) {
  const time = at instanceof Date ? at.getTime() : new Date(at).getTime();
  if (!Array.isArray(records) || !Number.isFinite(time)) return [];
  return records.filter(event => validEvent(event)
    && event.status === 'live'
    && Date.parse(event.startsAt) <= time && time < Date.parse(event.endsAt));
}

// A poster stands on the map from its show time (or its start) until it ends.
export const shownFrom = event => Date.parse(event.showFrom ?? '') || Date.parse(event.startsAt);

export function mapEvents(records, at = new Date()) {
  const time = at instanceof Date ? at.getTime() : new Date(at).getTime();
  if (!Array.isArray(records) || !Number.isFinite(time)) return [];
  return records.filter(event => validEvent(event)
    && (event.status === 'live' || event.status === 'scheduled')
    && shownFrom(event) <= time && time < Date.parse(event.endsAt));
}

export function panelEvents(records, at = new Date()) {
  const time = at instanceof Date ? at.getTime() : new Date(at).getTime();
  if (!Array.isArray(records) || !Number.isFinite(time)) return [];
  return records.filter(event => validEvent(event)
    && (event.status === 'live' || event.status === 'scheduled')
    && Date.parse(event.endsAt) > time)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

// The clock says whether an event's window is open; only status says whether
// anyone confirmed it is actually happening. Keep the two apart.
export function eventPhase(event, at = new Date()) {
  const time = at instanceof Date ? at.getTime() : new Date(at).getTime();
  return time < Date.parse(event.startsAt) ? 'upcoming'
    : time < Date.parse(event.endsAt) ? 'on' : 'ended';
}

export function eventBadge(event, at = new Date()) {
  const phase = eventPhase(event, at);
  if (phase === 'upcoming') return { text: 'Upcoming', live: false };
  if (phase === 'ended') return { text: 'Ended', live: false };
  return event.status === 'live'
    ? { text: 'Live now', live: true }
    : { text: 'Scheduled now', live: false };
}

// Always campus time and always dated: a visitor abroad, or an event running
// for weeks, would otherwise read a bare "8:00–11:00" wrongly.
const WHEN = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short',
  hour: 'numeric', minute: '2-digit'
});
export function eventWhen(event) {
  const start = new Date(event.startsAt), end = new Date(event.endsAt);
  return WHEN.formatRange ? WHEN.formatRange(start, end)
    : `${WHEN.format(start)} – ${WHEN.format(end)}`;
}

// An event names its room however the organiser wrote it: the number, the name,
// or both the way the panel prints them.
export const matchesRoom = (record, name) => Boolean(record && name)
  && [record.name, record.room, [record.room, record.name].filter(Boolean).join(' · ')].includes(name);

export function eventsForVenue(events, { anchor, room = null }) {
  const sameRoom = event => typeof room === 'string'
    ? event.room === room : matchesRoom(room, event.room);
  return (events ?? []).filter(event => event.anchor === anchor
    && (!room || !event.room || sameRoom(event)));
}

const stallById = (data, id) => (data.features?.features ?? [])
  .find(f => isStall(f.properties) && f.properties.id === id) ?? null;

// A venue is a building, or a fest stall while its dates last.
export function eventVenue(event, data, at = new Date()) {
  const stall = stallById(data, event.anchor);
  if (stall) return stallOpen(stall.properties, at) ? { feature: stall, stall: true } : null;
  const feature = data.buildings.features.find(f => f.properties?.['@id'] === event.anchor);
  return feature ? { feature, stall: false } : null;
}

export const onShownVenue = (event, data, at = new Date()) => {
  const stall = stallById(data, event.anchor);
  return !stall || stallOpen(stall.properties, at);
};

const [[WEST, SOUTH], [EAST, NORTH]] = CAMPUS_BOUNDS;
export const onCampus = at => Array.isArray(at) && at.length === 2 && at.every(Number.isFinite)
  && at[0] >= WEST && at[0] <= EAST && at[1] >= SOUTH && at[1] <= NORTH;

export function eventPoint(event, data, at = new Date()) {
  const venue = eventVenue(event, data, at);
  if (!venue?.feature.geometry) return null;
  if (onCampus(event.at)) return event.at;
  const room = !venue.stall && event.room && data.rooms.find(record => record.anchor === event.anchor
    && matchesRoom(record, event.room));
  if (Array.isArray(room?.at)) return room.at;
  return centroid(venue.feature.geometry);
}

// A poster in a mapped room stands on that room's floor, where the room's spot is drawn, not on the ground below.
const LEVEL_M = 3.2;
export function eventHeight(event, data, at = new Date()) {
  const venue = eventVenue(event, data, at);
  if (onCampus(event.at)) return 0;
  const room = venue && !venue.stall && event.room && data.rooms.find(record => record.anchor === event.anchor
    && matchesRoom(record, event.room));
  return Array.isArray(room?.at) ? ((room.floor ?? 0) + 1) * LEVEL_M : 0;
}

export const stackKey = event => `${event.anchor}|${(event.room ?? '').toLowerCase()}`;

export const ICONS = {
  music: '<path d="M10 3v8.5a2.5 2.5 0 1 1-1.5-2.3V5l6-1.5v6a2.5 2.5 0 1 1-1.5-2.3V2.5z"/>',
  talk: '<path d="M3 4.5h12v8H8l-3.5 2v-2H3zM6 7h6M6 9.5h4"/>',
  sports: '<circle cx="9" cy="9" r="6"/><path d="M9 3v12M3 9h12M4.8 5.2c2.8 2.5 5.6 5.1 8.4 7.6M13.2 5.2c-2.8 2.5-5.6 5.1-8.4 7.6"/>',
  culture: '<path d="M3 5c2-2 4-2 6 0 2-2 4-2 6 0v5c0 3-3 5-6 5s-6-2-6-5zM5.5 8h.01M12.5 8h.01M6.5 11c1.7 1.3 3.3 1.3 5 0"/>',
  workshop: '<path d="m4 14 7.5-7.5M10 4l2-2 4 4-2 2M3 11l4 4-3 1-2-2z"/>',
  other: '<path d="M3 5h12v10H3zM6 3v4M12 3v4M3 8h12M6 11h2M10 11h2"/>'
};
const STARTS = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const STARTS_DAY = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: 'numeric', minute: '2-digit' });
export function startsChip(event, at = new Date()) {
  const start = new Date(event.startsAt);
  const day = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(value);
  return (day(start) === day(at) ? STARTS : STARTS_DAY).format(start).replace(',', '').replace(/\s?([ap])m$/i, '$1m');
}

const markerElement = (event, onSelect, at = new Date()) => {
  const isMusic = event.category === 'music';
  const isPoster = typeof event.poster === 'string' && event.poster;
  const element = document.createElement(isMusic || isPoster ? 'div' : 'button');
  element.className = `event-marker event-${event.category}`;
  // Titles and posters come from organisers, so they only ever reach the DOM
  // through attributes, never through innerHTML.
  let target = element;
  if (isPoster) {
    element.classList.add('event-poster');
    element.innerHTML = '<button type="button" class="event-poster-button"><img alt=""></button>';
    target = element.firstElementChild;
    target.querySelector('img').setAttribute('src', event.poster);
    // At a fest stall the poster says which stall, and a line runs from it down to the stall itself.
    const stalls = /^stalls?\s/i.test(event.room ?? '') ? (event.room.match(/\d+/g) ?? []) : [];
    if (stalls.length) {
      element.classList.add('event-at-stall');
      const chip = document.createElement('span');
      chip.className = 'event-stall-chip';
      chip.textContent = `${stalls.length > 1 ? 'Stalls' : 'Stall'} ${stalls[0]}${stalls.length > 1 ? `–${stalls.at(-1)}` : ''}`;
      target.append(chip);
    }
  } else if (isMusic) {
    element.innerHTML = '<button type="button" class="event-disco-button"><span class="event-disco-object" aria-hidden="true"><span class="event-disco-shadow"></span><img src="images/events/live-disco-ball.png" alt=""></span></button>';
    target = element.firstElementChild;
  } else {
    element.type = 'button';
    element.innerHTML = `<span class="event-marker-core"><svg width="19" height="19" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[event.category]}</svg></span><span class="event-marker-tail"></span>`;
  }
  const upcoming = eventPhase(event, at) === 'upcoming';
  if (upcoming) {
    element.classList.add('event-upcoming');
    const chip = document.createElement('span');
    chip.className = 'event-starts-chip';
    chip.textContent = startsChip(event, at);
    target.append(chip);
  }
  target.setAttribute('aria-label', `${upcoming ? 'Upcoming' : 'Live'} event: ${event.title}`);
  target.addEventListener('click', eventClick => {
    eventClick.stopPropagation();
    onSelect(event, element);
  });
  return element;
};

// Several live events in one place share one marker: the cards lie on top of each other, the first tap
// spreads them out and the next opens the one tapped. Each card is the unchanged single-event element.
const FAN_COLUMNS = 4;
const stackElement = (events, onSelect, onFan, at) => {
  const element = document.createElement('div');
  element.className = 'event-marker event-stack-marker';
  const stack = document.createElement('div');
  stack.className = 'event-stack';
  stack.style.setProperty('--n', events.length);
  stack.style.setProperty('--cols', Math.min(events.length, FAN_COLUMNS));
  const pick = (event, layer) => {
    if (!stack.classList.contains('fanned')) return onFan(element);
    onSelect(event, layer);
  };
  events.forEach((event, i) => {
    const layer = markerElement(event, pick, at);
    layer.classList.add('event-stack-layer');
    layer.dataset.id = event.id;
    layer.style.setProperty('--i', i);
    layer.style.setProperty('--col', i % FAN_COLUMNS);
    layer.style.setProperty('--row', Math.floor(i / FAN_COLUMNS));
    layer.style.zIndex = String(events.length - i);
    stack.append(layer);
  });
  const count = document.createElement('span');
  count.className = 'event-stack-count';
  count.textContent = String(events.length);
  element.append(stack, count);
  return element;
};

export function initEvents(map, data, onSelect = () => {}) {
  const venueSource = 'live-event-venues';
  const emptyVenues = { type: 'FeatureCollection', features: [] };
  let now = new Date();
  const placed = list => list.filter(event => onShownVenue(event, data, now));
  let current = placed(mapEvents(data.events));
  let panels = placed(panelEvents(data.events));
  let shown = true;
  let markers = [];
  let venueTimer = null;
  let labelsTimer = null;
  let selectedEventId = null;
  let selectedElement = null;
  let focusedId = null;
  let focusVenue = false;
  let zOrder = [];

  map.addSource(venueSource, { type: 'geojson', data: emptyVenues });
  map.addLayer({
    id: 'live-event-venue-fill', type: 'fill', source: venueSource,
    paint: { 'fill-color': '#d94fd5', 'fill-opacity': .24 }
  }, 'building-labels');
  map.addLayer({
    id: 'live-event-venue-edge', type: 'line', source: venueSource,
    paint: { 'line-color': '#6de2ff', 'line-width': 2, 'line-opacity': .88 }
  }, 'building-labels');
  const clear = () => { for (const marker of markers) marker.remove(); markers = []; };
  const showBuildingLabels = visible => map.setLayoutProperty('building-labels', 'visibility', visible ? 'visible' : 'none');
  const highlightVenues = () => {
    clearTimeout(venueTimer);
    const focused = focusVenue && focusedId && !selectedEventId && panels.find(event => event.id === focusedId);
    if (focused) {
      const feature = eventVenue(focused, data, now)?.feature;
      map.getSource(venueSource).setData({ type: 'FeatureCollection', features: feature ? [feature] : [] });
      return;
    }
    const features = shown ? current.map(event => eventVenue(event, data, now)?.feature).filter(Boolean) : [];
    map.getSource(venueSource).setData({ type: 'FeatureCollection', features });
    if (features.length && !selectedEventId) {
      venueTimer = setTimeout(() => map.getSource(venueSource)?.setData(emptyVenues), 7500);
    }
  };
  const resizeEventObjects = () => {
    const scale = Math.min(1.5, Math.max(.55, .55 + (map.getZoom() - 14) * .16));
    // 78px lower than the rise alone: where the poster stood beside the disco ball in the original preview.
    const lift = `${Math.round(-112 * scale + 78)}px`;
    for (const marker of markers) {
      const element = marker.getElement();
      // A poster raised to its room's floor stands right on the room's spot.
      const own = Number(element.dataset.height) ? '-4px' : lift;
      for (const object of element.querySelectorAll('.event-disco-object, .event-poster-button'))
        object.style.setProperty('--event-object-scale', scale.toFixed(2));
      for (const poster of element.querySelectorAll('.event-poster-button')) poster.style.setProperty('--poster-lift', own);
      element.style.setProperty('--poster-lift', own);
    }
  };
  const coordinate = event => eventPoint(event, data, now);
  const select = (event, element) => {
    selectedElement?.classList.remove('event-selected');
    selectedEventId = event.id;
    selectedElement = element;
    element.classList.add('event-selected');
    highlightVenues();
    onSelect(event);
  };
  const fold = () => { for (const stack of document.querySelectorAll('.event-stack.fanned')) stack.classList.remove('fanned'); };
  const fan = element => {
    fold();
    element.querySelector('.event-stack').classList.add('fanned');
    // Once spread, nudge the map so no card is cut off by the screen edge.
    setTimeout(() => {
      const cards = [...element.querySelectorAll('.event-stack-layer button')].map(b => b.getBoundingClientRect());
      if (!cards.length) return;
      const box = map.getCanvas().getBoundingClientRect(), pad = 12;
      const left = Math.min(...cards.map(r => r.left)), right = Math.max(...cards.map(r => r.right));
      const top = Math.min(...cards.map(r => r.top));
      const dx = left < box.left + pad ? left - box.left - pad : right > box.right - pad ? right - box.right + pad : 0;
      const dy = top < box.top + pad ? top - box.top - pad : 0;
      if (dx || dy) map.panBy([dx, dy], { duration: 300 });
    }, 300);
  };
  // Posters that would sit on top of each other share one stack, so none hides another. The choice is made from
  // distances on the ground and a zoom held in half steps, so turning or tilting the map never regroups them and
  // the stacks only change when the zoom settles on a new step.
  let groupedAt = null;
  const zoomStep = () => Math.round(map.getZoom() * 2) / 2;
  const nearby = groups => {
    const z = groupedAt = zoomStep();
    const scale = Math.min(1.5, Math.max(.55, .55 + (z - 14) * .16));
    const reach = 40 * scale * 148885 / 2 ** z;
    const metres = (a, b) => Math.hypot((a[0] - b[0]) * 105870, (a[1] - b[1]) * 110700);
    const merged = [];
    for (const group of groups) {
      const at = coordinate(group[0]);
      const home = merged.find(m => metres(m.at, at) < reach);
      if (home) home.group.push(...group); else merged.push({ at, group: [...group] });
    }
    return merged.map(m => m.group);
  };
  // The opening greeting shows only a few cards: posters first, then the ones ending soonest.
  let limit = Infinity;
  const soonest = group => Math.min(...group.map(event => Date.parse(event.endsAt)));
  const hasPoster = group => group.some(event => typeof event.poster === 'string' && event.poster);
  const grouped = () => {
    const places = new Map();
    for (const event of current) {
      if (!coordinate(event)) continue;
      const key = stackKey(event);
      places.set(key, [...(places.get(key) ?? []), event]);
    }
    const groups = nearby([...places.values()]);
    if (groups.length <= limit) return groups;
    return groups.sort((a, b) => hasPoster(b) - hasPoster(a) || soonest(a) - soonest(b)).slice(0, limit);
  };
  const place = group => {
    group.sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt));
    const element = group.length > 1 ? stackElement(group, select, fan, now) : markerElement(group[0], select, now);
    element.dataset.ids = group.map(event => event.id).join(' ');
    element.dataset.height = String(eventHeight(group[0], data, now));
    return new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat(coordinate(group[0])).addTo(map);
  };
  // Markers have no altitude, so a raised one is shifted up the screen by its height seen at the current tilt:
  // metres become pixels with the scale across the screen at that spot, which perspective leaves untouched.
  const raise = () => {
    const tilt = Math.sin(map.getPitch() * Math.PI / 180);
    for (const marker of markers) {
      const height = Number(marker.getElement().dataset.height) || 0;
      if (!height) continue;
      const at = marker.getLngLat();
      const a = map.project(at), b = map.project([at.lng + 1 / (111320 * Math.cos(at.lat * Math.PI / 180)), at.lat]);
      marker.setOffset([0, -height * Math.hypot(b.x - a.x, b.y - a.y) * tilt]);
    }
  };
  map.on('move', raise);
  const layer = () => {
    markers.forEach(marker => {
      const element = marker.getElement();
      const ids = element.dataset.ids.split(' ');
      const rank = Math.min(...ids.map(id => zOrder.indexOf(id)).map(i => (i < 0 ? Infinity : i)));
      const focused = ids.includes(focusedId);
      element.classList.toggle('event-focus', focused);
      element.style.zIndex = focused ? String(zOrder.length + 2) : Number.isFinite(rank) ? String(zOrder.length - rank) : '0';
    });
  };
  const clearSelection = () => {
    fold();
    if (!selectedEventId) return;
    selectedElement?.classList.remove('event-selected');
    selectedEventId = null;
    selectedElement = null;
    clearTimeout(venueTimer);
    map.getSource(venueSource)?.setData(emptyVenues);
  };
  // Building names give way to live markers briefly, so the markers read first.
  // Only when there are markers: with nothing live, the names stay put.
  const draw = ({ declutter = true } = {}) => {
    clear();
    clearTimeout(labelsTimer);
    if (shown) {
      for (const group of grouped()) markers.push(place(group));
    }
    layer();
    raise();
    if (markers.length && declutter) {
      showBuildingLabels(false);
      labelsTimer = setTimeout(() => showBuildingLabels(true), 7500);
    } else {
      showBuildingLabels(true);
    }
    resizeEventObjects();
    highlightVenues();
  };
  map.on('zoom', resizeEventObjects);
  // Zooming only regroups the posters that now overlap, or no longer do; the rest stay as they are.
  const keyOf = ids => [...ids].sort().join(' ');
  map.on('zoomend', () => {
    if (!shown || selectedEventId || zoomStep() === groupedAt) return;
    const groups = grouped();
    const wanted = new Set(groups.map(group => keyOf(group.map(event => event.id))));
    const have = new Set();
    markers = markers.filter(marker => {
      const key = keyOf(marker.getElement().dataset.ids.split(' '));
      if (!wanted.has(key)) { marker.remove(); return false; }
      have.add(key);
      return true;
    });
    for (const group of groups) if (!have.has(keyOf(group.map(event => event.id)))) { const marker = place(group); marker.getElement().classList.add('event-regrouped'); markers.push(marker); }
    layer();
    raise();
    resizeEventObjects();
  });
  map.on('click', fold);
  draw();
  return {
    get events() { return current; },
    get panelEvents() { return panels; },
    // limit caps how many cards stand on the map; any later call without one shows them all.
    setVisible(value, { limit: most = Infinity } = {}) {
      shown = Boolean(value);
      limit = most;
      if (!shown) clearSelection();
      draw();
    },
    visible() { return shown; },
    clearSelection,
    // venue: false lifts the marker only, leaving the opening flash of every live venue alone.
    focus(id, { venue = true } = {}) {
      const lit = focusVenue && focusedId;
      focusedId = id ?? null;
      focusVenue = Boolean(focusedId) && venue;
      layer();
      if (focusVenue) return highlightVenues();
      // Only take down a highlight this focus put up; the opening flash runs its own course.
      if (lit && !selectedEventId) { clearTimeout(venueTimer); map.getSource(venueSource).setData(emptyVenues); }
    },
    order(ids) {
      zOrder = [...ids];
      layer();
    },
    markerFor: id => markers.map(marker => marker.getElement()).find(e => e.dataset.ids.split(' ').includes(id)) ?? null,
    // Returns whether the live set changed, so the caller can update its count.
    refresh(at = new Date()) {
      // A poster that starts changes too: it loses its "Starts" chip.
      const key = () => current.map(event => `${event.id}:${eventPhase(event, now)}`).join();
      const before = key();
      now = at;
      current = placed(mapEvents(data.events, at));
      panels = placed(panelEvents(data.events, at));
      const changed = key() !== before;
      if (changed) {
        if (!current.some(event => event.id === selectedEventId)) clearSelection();
        // new markers arriving mid-visit should not blank the names again
        draw({ declutter: false });
      }
      return changed;
    }
  };
}

// Reviewed events come from the review service, not from a file in the repo.
// The service says scheduled or cancelled; an approved event that is on right now is live.
export const EVENTS_URL = 'https://map-api.sdcnitw.in/files/events.json';
export const POSTER_BASE = 'https://map-api.sdcnitw.in/files/posters/';
const STORED = 'nitw-map:events';

export const posterOf = event => typeof event?.poster === 'string' && event.poster.startsWith(POSTER_BASE)
  ? event.poster : null;

export function fromService(records, at = new Date()) {
  const time = at.getTime();
  return (Array.isArray(records) ? records : []).filter(event => event && typeof event === 'object').map(event => {
    const { poster, ...rest } = event;
    const record = posterOf(event) ? { ...rest, poster } : rest;
    const on = Date.parse(event.startsAt) <= time && time < Date.parse(event.endsAt);
    return event.status === 'scheduled' && on ? { ...record, status: 'live' } : record;
  });
}

const stored = storage => {
  try {
    const list = JSON.parse(storage?.getItem(STORED) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
};

// Never throws and never waits long: the map starts without events and adds them when they arrive.
export async function loadEvents({ fetch = globalThis.fetch, storage = globalThis.localStorage, timeout = 3000 } = {}) {
  let timer;
  try {
    const response = await Promise.race([
      fetch(EVENTS_URL, { cache: 'no-cache' }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timed out')), timeout); })
    ]);
    if (!response.ok) throw new Error('bad response');
    const list = await response.json();
    if (!Array.isArray(list)) throw new Error('not a list');
    try { storage?.setItem(STORED, JSON.stringify(list)); } catch {}
    return list;
  } catch {
    return stored(storage);
  } finally {
    clearTimeout(timer);
  }
}

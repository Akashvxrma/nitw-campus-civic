import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { centroid, metres, routingPoint } from './geo.js';
import { popular, roomPoint, resultContext, destinationLabel, floorLabel } from './search.js';
import { describe as describeHours } from './hours.js';
import { floorPlan, direction, cabinLabel } from './cabins.js';
import { eventBadge, eventsForVenue, eventVenue, matchesRoom, posterOf, ICONS as EVENT_ICONS } from './events.js';
import { FEATURE_LAYERS } from './features.js';
import { featureKind, featureLabel, isStall, nearestBuilding, stallDates } from './stalls.js';
import { messMenu } from './mess.js';
import { renderEventPanel } from './event-panel.js';
import { matchEvents, shortVenue, shownEvents, stripStatus } from './event-list.js';

const $ = id => document.getElementById(id);
const SHEETS = ['search-sheet', 'route-sheet', 'cat-sheet', 'about-sheet', 'detail', 'event-sheet'];
const FLOORS = ['Ground', 'First', 'Second', 'Third', 'Fourth', 'Fifth'];
const floorName = n => (FLOORS[n] ?? `Floor ${n}`).toUpperCase();

const CATEGORY_ICON = {
  blocks: 'M3 14V4.5l5-2 5 2V14M6 14v-3h4v3M5.5 6.5h1M9.5 6.5h1M5.5 9h1M9.5 9h1',
  quarters: 'M2.5 7 8 2.5 13.5 7M4 8.5v5h8v-5',
  guest: 'M2.5 4.5v9M2.5 9h11v4.5M13.5 9V7.5A1.5 1.5 0 0 0 12 6H7.5v3M5 7.5h.01',
  mess: 'M4 2.5v5a1.5 1.5 0 0 0 3 0v-5M5.5 7.5V14M11 2.5c-1.2 1.5-1.2 4.5 0 5.5V14',
  food: 'M3.5 5.5h7v4a3.5 3.5 0 0 1-7 0zM10.5 6.5H12a1.5 1.5 0 0 1 0 3h-1.5M3 13.5h8',
  academic: 'M8 3 1.5 6 8 9l6.5-3zM4 7.5v3c0 1.1 1.8 2 4 2s4-.9 4-2v-3',
  labs: 'M6.5 2v4L3 12.5A1 1 0 0 0 3.9 14h8.2a1 1 0 0 0 .9-1.5L9.5 6V2M5.5 2h5M5 9.5h6',
  library: 'M3 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H3zM3 11h10M6 2.5V11',
  admin: 'M2.5 5.5h11v7h-11zM6 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M2.5 9h11',
  sports: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2M8 2v12M2 8h12',
  medical: 'M6.5 2.5h3v4h4v3h-4v4h-3v-4h-4v-3h4z',
  services: 'M10.5 2.5a3.5 3.5 0 0 0-4.2 4.6L2.5 11v2.5H5l3.9-3.8a3.5 3.5 0 0 0 4.6-4.2L11.2 7.8 9 5.6z',
  parking: 'M5.5 13.5V2.5H9a3 3 0 0 1 0 6H5.5',
  utility: 'M9 2 4 9h3.5L7 14l5-7H8.5z',
  default: 'M8 14s5-4.4 5-8a5 5 0 0 0-10 0c0 3.6 5 8 5 8M8 4.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3'
};

const FACTS = [
  ['department', 'Department'],
  ['faculty', 'Faculty'],
  ['operator', 'Operator'],
  ['opening_hours', 'Hours'],
  ['wheelchair', 'Access'],
  ['capacity', 'Capacity'],
  ['addr:street', 'Street']
];

export function initUI(map, data, navigation, categories, eventLayer = null) {
  let popup = null;
  let shownEvent = null;
  let spin = null;
  let roofLabel = null;
  let roofLevels = 1;
  let shownFloor = null;

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const LEVEL_M = 3.2;
  const SPIN_PER_SEC = 5.5;
  // Orbiting and the roof plate both repaint the 3D scene every frame, which
  // phones cannot keep up with. Wide screens only.
  const wide = () => window.innerWidth >= 900;

  function pixelsUp(metres) {
    const grown = Math.min(1, Math.max(0, map.getZoom() - 16.5));
    const lat = map.getCenter().lat * Math.PI / 180;
    const perPixel = 78271.516 * Math.cos(lat) / 2 ** map.getZoom();
    return -(metres * grown / perPixel) * Math.sin(map.getPitch() * Math.PI / 180);
  }

  const roofOffset = levels => pixelsUp(levels * LEVEL_M);

  function placeRoofLabel() {
    if (roofLabel) roofLabel.setOffset([0, roofOffset(roofLevels) + 5]);
  }

  const DOT_R = 1.15;    // metres, half the square's side
  const DOT_H = 0.15;    // thin, so it reads as a disc lying on the floor
  const DOT_LIFT = 0.05; // clear of the cut surface, or the roof swallows it

  function clearRoomPins() {
    map.getSource('rooms')?.setData({ type: 'FeatureCollection', features: [] });
  }

  // A flat square lying on the floor. Kept almost flush, because any real height
  // shows its side wall at pitch and reads as a smudge.
  function dot(at, base) {
    const lat = at[1] * Math.PI / 180;
    const dx = DOT_R / (111320 * Math.cos(lat));
    const dy = DOT_R / 110540;
    const [x, y] = at;
    const ring = [
      [x - dx, y - dy], [x + dx, y - dy],
      [x + dx, y + dy], [x - dx, y + dy], [x - dx, y - dy]
    ];
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] },
             properties: { base, top: base + DOT_H } };
  }

  // A surveyed room often has only a kind, so that has to read as a label.
  const KIND = {
    cabin: 'Cabin', cluster: 'Cluster', classroom: 'Classroom', seminar: 'Seminar hall',
    lab: 'Lab', office: 'Office', washroom: 'Washroom', other: 'Room'
  };

  const roomLabel = room => room.kind === 'cluster' ? room.name
    : [room.room, room.teacher ?? room.name].filter(Boolean).join(' · ') || KIND[room.kind] || 'Room';
  const chipLabel = room => room.kind === 'cluster'
    ? `${room.name} · ${room.cabins.length} cabin${room.cabins.length === 1 ? '' : 's'}`
    : [room.room, room.teacher ?? room.name].filter(Boolean).join(' · ') || room.kind;

  function showRooms(rooms, host, floor) {
    // the building is sliced to floorHeight, so the disc must sit on top of that
    // cut rather than inside it
    const base = categories.floorHeight(floor) + DOT_LIFT;
    const features = [];
    for (const room of rooms.filter(r => (r.floor ?? 0) === floor)) {
      const at = roomPoint(room, host);
      if (!at) continue;
      features.push(dot(at, base));
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: at },
        properties: { height: base + 0.9, label: roomLabel(room) }
      });
    }
    map.getSource('rooms')?.setData({ type: 'FeatureCollection', features });
  }

  function showRoofLabel(feature) {
    roofLabel?.remove();
    roofLabel = null;
    const name = feature?.properties?.name;
    const at = name && centroid(feature.geometry);
    if (!at) return;
    roofLevels = Number(feature.properties['building:levels']) || 1;

    const marker = document.createElement('div');
    marker.className = 'roof-marker';
    marker.innerHTML =
      `<div class="roof-plate">
         <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor"
              stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
           <path d="${CATEGORY_ICON[feature.properties.category] ?? CATEGORY_ICON.default}"/>
         </svg>
         <span></span>
       </div>
       <div class="roof-stem"></div>
       <div class="roof-dot"></div>`;
    marker.querySelector('span').textContent = name;

    roofLabel = new maplibregl.Marker({ element: marker, anchor: 'bottom' })
      .setLngLat(at).addTo(map);
    placeRoofLabel();
  }

  // The popup is a fixed-size card over a shrinking map, so past a point it
  // covers more than it explains. Scale it down, then drop it entirely.
  const POPUP_HIDE = 15.4;
  const POPUP_FULL = 17.4;

  function sizePopup() {
    const el = popup?.getElement();
    if (!el) return;
    const z = map.getZoom();
    if (z < POPUP_HIDE) { el.style.display = 'none'; return; }
    el.style.display = '';
    const k = Math.min(1, (z - POPUP_HIDE) / (POPUP_FULL - POPUP_HIDE));
    el.style.setProperty('--pop-scale', (0.68 + 0.32 * k).toFixed(3));
  }

  map.on('zoom', sizePopup);
  map.on('move', placeRoofLabel);

  function highlight(feature, { tint = true, plate = true } = {}) {
    const plated = plate && tint && wide() && Boolean(feature?.properties?.name);
    categories.setSelected(feature?.properties?.['@id'] ?? null, plated, tint);
    showRoofLabel(plated ? feature : null);
    map.getSource('selected')?.setData(feature && tint
      ? { type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: feature.geometry, properties: { ...feature.properties } }] }
      : { type: 'FeatureCollection', features: [] });
  }

  function viewPadding() {
    const sheet = ($('event-sheet').hidden ? $('detail') : $('event-sheet')).getBoundingClientRect();
    const wide = window.innerWidth >= 900;
    return wide
      ? { top: 40, bottom: 40, left: document.body.classList.contains('search-with-detail') ? 440 : 40, right: Math.round(sheet.width) + 60 }
      : { top: 60, bottom: Math.round(sheet.height) + 30, left: 30, right: 30 };
  }

  const COVERAGE = 0.65;

  function boundsOf(geometry) {
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    const walk = c => {
      if (typeof c[0] === 'number') {
        west = Math.min(west, c[0]); east = Math.max(east, c[0]);
        south = Math.min(south, c[1]); north = Math.max(north, c[1]);
        return;
      }
      c.forEach(walk);
    };
    walk(geometry.coordinates);
    return Number.isFinite(west) ? [[west, south], [east, north]] : null;
  }

  function framePadding(geometry) {
    const base = viewPadding();
    const visibleW = Math.max(80, window.innerWidth - base.left - base.right);
    const visibleH = Math.max(80, window.innerHeight - base.top - base.bottom);
    const slackX = Math.round(visibleW * (1 - COVERAGE) / 2);
    const slackY = Math.round(visibleH * (1 - COVERAGE) / 2);
    return {
      top: base.top + slackY, bottom: base.bottom + slackY,
      left: base.left + slackX, right: base.right + slackX
    };
  }

  function startSpin(feature) {
    stopSpin();
    const box = feature && boundsOf(feature.geometry);
    if (!box) return;
    const pitch = reducedMotion ? 0 : 50;
    // cameraForBounds folds the padding offset into its centre; the map applies
    // viewPadding on top, so only the zoom is safe to take from it.
    const camera = map.cameraForBounds(box, { padding: framePadding(feature.geometry), pitch });
    map.easeTo({
      center: [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2],
      zoom: Math.min(camera?.zoom ?? 17, 19),
      pitch, padding: viewPadding(), duration: 1000
    });
    if (reducedMotion || !wide()) return;
    map.once('moveend', () => {
      if ($('detail').hidden) return;
      let last = 0;
      const step = now => {
        if ($('detail').hidden) return stopSpin();
        if (last) map.setBearing(map.getBearing() + SPIN_PER_SEC * (now - last) / 1000);
        last = now;
        spin = requestAnimationFrame(step);
      };
      spin = requestAnimationFrame(step);
    });
  }

  function stopSpin() {
    if (spin) cancelAnimationFrame(spin);
    spin = null;
  }

  for (const event of ['dragstart', 'zoomstart']) map.on(event, stopSpin);

  let returnFocus = null;
  function openSheet(id) {
    // The list of events lives on the Campus page now.
    if (id === 'events-sheet') { document.dispatchEvent(new CustomEvent('open-campus', { detail: { pane: 'events-sheet' } })); return; }
    document.dispatchEvent(new CustomEvent('sheet-open', { detail: id }));
    if (!SHEETS.some(s => !$(s).hidden)) returnFocus = document.activeElement;
    if (id !== 'event-sheet' && shownEvent) { shownEvent = null; document.dispatchEvent(new Event('event-hidden')); }
    const keepSearch = id === 'detail' && !$('search-sheet').hidden && matchMedia('(min-width: 1000px)').matches;
    document.body.classList.toggle('search-with-detail', keepSearch);
    for (const s of SHEETS) $(s).hidden = s !== id && !(keepSearch && s === 'search-sheet');
    $('dock').hidden = true;
    document.body.classList.add('sheet-open');
    $('result-card').hidden = $('result-card').hidden || id !== 'detail';
    $('dock-route').setAttribute('aria-pressed', String(id === 'route-sheet'));
    $('dock-cats').setAttribute('aria-pressed', String(id === 'cat-sheet'));
    document.body.classList.toggle('detail-open', id === 'detail' || id === 'event-sheet');
    // On a phone the keyboard waits for the panel to settle; both moving at once is what made search stutter.
    const first = $(id).querySelector('input, [data-close], button');
    if (id === 'search-sheet' && matchMedia('(max-width: 899px)').matches && !navigator.webdriver) setTimeout(() => { if (!$(id).hidden) first?.focus({ preventScroll: true }); }, 340);
    else first?.focus({ preventScroll: true });
  }

  function closeSheets() {
    stopSpin();
    eventLayer?.clearSelection();
    clearRoomPins();
    shownFloor = null;
    categories.showFloor(null);
    highlight(null);
    if (!$('detail').hidden || !$('event-sheet').hidden) map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 500 });
    if (shownEvent) document.dispatchEvent(new Event('event-hidden'));
    shownEvent = null;
    $('event-poster-view').hidden = true;
    for (const s of SHEETS) $(s).hidden = true;
    $('dock').hidden = false;
    document.body.classList.remove('sheet-open', 'search-with-detail');
    navigation.recompute();
    $('dock-route').setAttribute('aria-pressed', 'false');
    $('dock-cats').setAttribute('aria-pressed', 'false');
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  const toggle = id => ($(id).hidden ? openSheet(id) : closeSheets());

  $('dock-route').addEventListener('click', () => toggle('route-sheet'));
  $('dock-cats').addEventListener('click', () => toggle('cat-sheet'));
  $('dock-search').addEventListener('click', () => {
    openSheet('search-sheet');
    if (!$('search-input').value.trim()) renderSearch();
    $('search-input').focus();
  });

  let searchKind = 'all';
  function renderSearch() {
    const list = $('search-results');
    list.replaceChildren();
    const query = $('search-input').value;
    const all = query.trim() ? navigation.find(query, navigation.index.length) : popular(navigation.index);
    const hits = all.filter(h => searchKind === 'all' || (searchKind === 'rooms' ? h.kind === 'room' : h.kind !== 'room'));
    $('search-info').textContent = !query.trim() ? 'Popular places. Or search by name, room number or department.'
      : !hits.length ? `No results for “${query}”. Try a building name or room number.`
      : `${hits.length} result${hits.length === 1 ? '' : 's'}${hits.length > 30 ? ' · showing the first 30' : ''}`;
    for (const hit of hits.slice(0, 30)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.innerHTML = `<span class="search-result-icon"><svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${CATEGORY_ICON[hit.category] ?? CATEGORY_ICON.default}"/></svg></span><span class="search-result-copy"><span class="result-name"></span><span class="result-meta"></span></span><span class="search-result-kind"></span>`;
      button.querySelector('.result-name').textContent = hit.name;
      button.querySelector('.result-meta').textContent = resultContext(hit, data.categories);
      button.querySelector('.search-result-kind').textContent = hit.kind !== 'room' ? 'Place'
        : hit.teacher || hit.cabin != null ? 'Cabin' : 'Room';
      button.addEventListener('click', () => openFromSearch(hit));
      const row = document.createElement('div');
      row.className = 'search-row';
      row.append(button);
      if (hit.kind === 'room') {
        const directions = document.createElement('button');
        directions.type = 'button'; directions.className = 'search-directions';
        directions.textContent = 'Directions';
        directions.setAttribute('aria-label', `Directions to ${hit.name}`);
        directions.onclick = () => navigation.routeTo(hit.coordinates, destinationLabel(hit), hit);
        row.append(directions);
      }
      list.append(row);
    }
    // Events come after places, so a building or room name always wins.
    if (!query.trim() || searchKind === 'rooms') return;
    for (const event of matchEvents(shownEvents(data.events ?? [], data), query, data).slice(0, 5)) {
      const venue = eventVenue(event, data);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.innerHTML = `<span class="search-result-icon"><svg width="20" height="20" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EVENT_ICONS[event.category] ?? EVENT_ICONS.other}</svg></span><span class="search-result-copy"><span class="result-name"></span><span class="result-meta"></span></span><span class="search-result-kind">Event</span>`;
      button.querySelector('.result-name').textContent = event.title;
      button.querySelector('.result-meta').textContent = [stripStatus(event).text,
        venue && shortVenue(venue.feature.properties?.name || '')].filter(Boolean).join(' · ');
      button.addEventListener('click', () => showEvent(event));
      const row = document.createElement('div');
      row.className = 'search-row';
      row.append(button);
      list.append(row);
    }
  }
  $('search-expand').addEventListener('click', () => {
    const expanded = $('search-sheet').classList.toggle('expanded');
    $('search-expand').setAttribute('aria-expanded', String(expanded));
    $('search-expand').textContent = expanded ? 'Collapse' : 'Expand';
  });
  $('search-input').addEventListener('input', renderSearch);
  for (const button of $('search-filters').children) {
    button.addEventListener('click', () => {
      searchKind = button.dataset.kind;
      for (const b of $('search-filters').children) b.setAttribute('aria-pressed', String(b === button));
      renderSearch();
    });
  }
  $('search-sheet').addEventListener('keydown', e => {
    const rows = [...$('search-results').querySelectorAll('.search-result')];
    const current = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault(); rows[Math.min(current + 1, rows.length - 1)]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault(); (current <= 0 ? $('search-input') : rows[current - 1])?.focus();
    } else if (e.key === 'Enter' && document.activeElement === $('search-input')) {
      e.preventDefault(); rows[0]?.click();
    }
  });
  renderSearch();
  for (const b of document.querySelectorAll('[data-close]')) {
    b.addEventListener('click', closeSheets);
  }
  $('sdc-mark')?.addEventListener('click', () => openSheet('about-sheet'));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('event-poster-view').hidden) { $('event-poster-view').hidden = true; return; }
    closeSheets();
  });

  function describe(properties) {
    const p = properties;
    const category = properties.category;
    const label = category ? data.categories[category]?.label : null;
    const levels = properties['building:levels'] ?? data.places.get(properties['@id'])?.levels;
    return {
      colour: category ? data.categories[category].color : null,
      text: [label ?? 'No category yet', levels ? `${levels} floors` : null].filter(Boolean).join(' · '),
      works: data.construction.get(properties['@id']),
      hours: describeHours(p.opening_hours)
    };
  }

  function showPopup(feature, lngLat) {
    popup?.remove();
    const p = feature.properties;
    const { colour, text, works, hours } = describe(p);

    const thumb = data.places.get(p['@id'])?.image;
    const node = document.createElement('div');
    node.className = 'popup';
    node.innerHTML =
      `<div class="popup-thumb">${thumb
         ? `<img src="${thumb}" alt="">`
         : `<svg width="26" height="26" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                 stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="${CATEGORY_ICON[p.category] ?? CATEGORY_ICON.default}"/>
            </svg>`}</div>
       <div class="popup-text">
         <span class="popup-name"></span>
         <div class="popup-meta">
           <span class="popup-cat"></span>
           ${hours ? `<span class="${hours.startsWith('Open') ? 'open-now' : 'shut-now'}">${hours}</span>` : ''}
           ${works ? '<span class="tag-works">Works</span>' : ''}
         </div>
       </div>
       <button class="popup-more" type="button" aria-label="Details">
         <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 2 L10 7 L5 12"/></svg>
       </button>`;
    node.querySelector('.popup-name').textContent = p.name || 'Unnamed building';
    node.querySelector('.popup-cat').textContent = text;
    node.querySelector('.popup-more').addEventListener('click', () => {
      popup?.remove();
      showDetail(feature);
    });

    popup = new maplibregl.Popup({ closeButton: false, offset: 14, maxWidth: 'none' })
      .setLngLat(lngLat).setDOMContent(node).addTo(map);
    sizePopup();
  }

  function showDetail(feature, focus = null, cabin = null) {
    const p = feature.properties;
    const { colour, text, works, hours } = describe(p);

    const image = data.places.get(p['@id'])?.image;
    $('detail-hero').classList.toggle('has-photo', Boolean(image));
    $('detail-photo').style.backgroundImage = image ? `url("${image}")` : '';
    $('detail-share').hidden = false;

    const focusCabin = cabin !== null ? focus?.cabins?.[cabin] : null;
    $('detail-name').textContent = focusCabin ? cabinLabel(focusCabin)
      : focus ? roomLabel(focus) : (p.name || 'Unnamed building');

    const here = navigation.state.from?.coord;
    const there = routingPoint(feature.geometry, data.entrances.get(p['@id']));
    const away = here && there ? `${Math.round(metres(here, there))} m away` : null;

    const meta = $('detail-meta');
    meta.replaceChildren();
    const swatch = document.createElement('span');
    swatch.className = 'meta-icon';
    swatch.innerHTML =
      `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor"
            stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
         <path d="${CATEGORY_ICON[p.category] ?? CATEGORY_ICON.default}"/>
       </svg>`;
    const label = document.createElement('span');
    const onFloor = focus ? `${floorName(focus.floor ?? 0).toLowerCase()} floor` : null;
    label.textContent = focus
      ? [p.name || 'Unnamed building', onFloor, away].filter(Boolean).join(' · ')
      : [text, away].filter(Boolean).join(' · ');
    meta.append(swatch, label);
    if (hours) {
      const open = document.createElement('span');
      open.className = hours.startsWith('Open') ? 'open-now' : 'shut-now';
      open.textContent = hours;
      meta.append(open);
    }
    if (works) {
      const tag = document.createElement('span');
      tag.className = 'tag-works';
      tag.textContent = works.until
        ? `Under construction until ${works.until}` : 'Under construction';
      meta.append(tag);
    }

    const body = $('detail-body');
    body.replaceChildren();
    let applyFloor = null;

    const section = () => {
      const el = document.createElement('div');
      el.className = 'detail-sect';
      return el;
    };
    const rule = () => {
      const el = document.createElement('div');
      el.className = 'rule';
      return el;
    };

    const rows = FACTS.filter(([key]) => p[key]);
    if (focus?.kind === 'cluster') {
      const wrap = section();
      wrap.classList.add('cluster-sect');
      if (focusCabin) {
        const where = document.createElement('p');
        where.className = 'cabin-where';
        const way = direction(focus, cabin);
        where.textContent = `${focus.name}: ${way[0].toLowerCase()}${way.slice(1)}`;
        wrap.append(where);
      }
      wrap.append(floorPlan(focus, { highlight: cabin }));
      body.append(rule(), wrap);
    } else if (focus) {
      const roomFacts = document.createElement('dl');
      roomFacts.className = 'facts room-facts';
      for (const [name, value] of [
        ['Room type', KIND[String(focus.kind ?? '').trim()] ?? 'Room'],
        ['Building', p.name || 'Unnamed building'],
        ['Floor', floorLabel(focus.floor ?? 0)],
        ['Room number', focus.room]
      ]) {
        if (!value) continue;
        const dt = document.createElement('dt'); dt.textContent = name;
        const dd = document.createElement('dd'); dd.textContent = value;
        roomFacts.append(dt, dd);
      }
      const wrap = section(); wrap.append(roomFacts); body.append(rule(), wrap);
    }
    if (rows.length) {
      const dl = document.createElement('dl');
      dl.className = 'facts';
      for (const [key, name] of rows) {
        const dt = document.createElement('dt');
        dt.textContent = name;
        const dd = document.createElement('dd');
        dd.textContent = String(p[key]).replace(/_/g, ' ');
        dl.append(dt, dd);
      }
      const wrap = section();
      wrap.append(dl);
      body.append(rule(), wrap);
    }

    const rooms = data.rooms.filter(r => r.anchor === p['@id']);
    const inside = section();
    if (rooms.length) {
      inside.style.cssText = 'display:flex;flex-direction:column;gap:10px';
      const heading = document.createElement('span');
      heading.style.cssText = 'font-size:15px;font-weight:500';
      heading.textContent = focus
        ? 'Rooms in this building'
        : `Inside · ${rooms.length} room${rooms.length === 1 ? '' : 's'}`;
      inside.append(heading);

      const floors = [...new Set(rooms.map(r => r.floor ?? 0))].sort((a, b) => a - b);
      for (const floor of floors) {
        const group = document.createElement('div');
        group.style.cssText = 'display:flex;flex-direction:column;gap:4px';
        const label = document.createElement('span');
        label.className = 'floor-label';
        label.textContent = floorName(floor);
        const list = document.createElement('div');
        list.className = 'rooms';
        for (const r of rooms.filter(x => (x.floor ?? 0) === floor)) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'room';
          if (focus && r === focus) chip.classList.add('room-on');
          chip.textContent = chipLabel(r);
          chip.addEventListener('click', () => showDetail(feature, r));
          list.append(chip);
        }
        group.append(label, list);
        inside.append(group);
      }
      if (focus) {
        const floor = focus.floor ?? 0;
        applyFloor = () => {
          shownFloor = floor;
          categories.showFloor(floor);
          showRooms([focus], feature, floor);
        };
      }
    } else {
      inside.className = 'detail-sect rooms-empty';
      inside.innerHTML =
        `<svg width="17" height="17" viewBox="0 0 22 22" fill="none" stroke="#4E5054" stroke-width="1.7" style="flex:none;margin-top:1px"><rect x="3" y="4" width="16" height="15" rx="2"/><path d="M3 9h16M8 19V9"/></svg>
         <span style="display:flex;flex-direction:column;gap:3px;min-width:0">
           <span style="font-size:14.5px;font-weight:500;color:var(--text)">Rooms not mapped yet</span>
           <span class="result-meta" style="font-size:13px;line-height:1.5">Interiors are surveyed building by building. Nothing recorded for this one so far.</span>
         </span>`;
    }
    body.append(rule(), inside);

    const mess = data.messes?.find(m => m.anchor === p['@id']);
    if (mess) body.append(rule(), messMenu(mess));
    const matchingEvents = eventsForVenue(eventLayer?.panelEvents, {
      anchor: p['@id'], room: focus ?? null
    });
    if (matchingEvents.length) body.append(rule(), eventList(matchingEvents));

    const id = p['@id'];
    const src = $('detail-src');
    src.replaceChildren();
    src.append(document.createTextNode('OpenStreetMap · '));
    if (id) {
      const link = document.createElement('a');
      link.href = `https://www.openstreetmap.org/${id}`;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = id;
      src.append(link);
    } else {
      src.append(document.createTextNode('contributors'));
    }

    const share = $('detail-share');
    share.onclick = async () => {
      const url = new URL(location.href);
      url.search = new URLSearchParams({ to: p.name || 'Selected building' }).toString();
      try {
        await navigator.clipboard.writeText(url.toString());
        share.classList.add('copied');
        setTimeout(() => share.classList.remove('copied'), 1600);
      } catch {
        prompt('Copy this link', url.toString());
      }
    };

    $('detail-route').onclick = () => {
      const destination = focus
        ? { kind: 'room', name: focusCabin ? cabinLabel(focusCabin) : roomLabel(focus),
            floor: focus.floor }
        : { kind: 'building', name: p.name || 'Selected building' };
      navigation.routeTo(there, destinationLabel(destination), {
        geometry: feature.geometry, gates: data.entrances.get(p['@id']),
        room: focus ?? null, floor: focus?.floor
      });
    };

    openSheet('detail');
    // a focused room is the subject, so the building stays its ordinary colour
    highlight(feature, { tint: !focus });
    // after highlight, which resets any slice from the previous selection
    applyFloor?.();
    startSpin(feature);
  }

  function eventList(events) {
    const wrap = document.createElement('div');
    wrap.className = 'detail-sect live-event-list';
    const heading = document.createElement('span');
    heading.textContent = 'Events';
    wrap.append(heading);
    for (const event of events) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'live-event-row';
      // The banner, as on the Campus page; an event without one keeps the dot.
      const banner = posterOf(event);
      const dot = document.createElement('span');
      dot.className = banner ? 'live-event-banner' : 'live-event-dot';
      if (banner) dot.style.backgroundImage = `url("${banner.replaceAll('"', '%22')}")`;
      const copy = document.createElement('span');
      copy.style.cssText = 'display:flex;flex-direction:column;min-width:0';
      const title = document.createElement('span'); title.textContent = event.title;
      const metaLine = document.createElement('span'); metaLine.className = 'result-meta';
      metaLine.textContent = [eventBadge(event).text,
        event.organizer ?? event.category].join(' · ');
      copy.append(title, metaLine); button.append(dot, copy);
      button.addEventListener('click', () => showEvent(event));
      wrap.append(button);
    }
    return wrap;
  }

  function showFeature(feature) {
    const p = feature.properties;
    $('detail-hero').classList.remove('has-photo');
    $('detail-photo').style.backgroundImage = '';
    $('detail-share').hidden = true;
    const name = featureLabel(p, data.categories);
    $('detail-name').textContent = name;

    const here = navigation.state.from?.coord;
    const there = centroid(feature.geometry);
    const meta = $('detail-meta');
    meta.replaceChildren();
    const icon = document.createElement('span');
    icon.className = 'meta-icon';
    icon.innerHTML =
      `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor"
            stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
         <path d="${CATEGORY_ICON[p.category] ?? CATEGORY_ICON.default}"/>
       </svg>`;
    const label = document.createElement('span');
    label.textContent = [featureKind(p, data.categories), isStall(p) ? stallDates(p) : null,
      here && there ? `${Math.round(metres(here, there))} m away` : null].filter(Boolean).join(' · ');
    meta.append(icon, label);

    const body = $('detail-body');
    body.replaceChildren();
    const facts = document.createElement('dl');
    facts.className = 'facts';
    const near = nearestBuilding(feature.geometry, data.buildings);
    for (const [term, value] of [['Near', near], ['Capacity', p.capacity], ['Covered', p.covered ? 'Yes' : null],
      ['Note', p.note]]) {
      if (value === undefined || value === null || value === '') continue;
      const dt = document.createElement('dt'); dt.textContent = term;
      const dd = document.createElement('dd'); dd.textContent = String(value);
      facts.append(dt, dd);
    }
    if (facts.children.length) {
      const wrap = document.createElement('div');
      wrap.className = 'detail-sect';
      wrap.append(facts);
      body.append(wrap);
    }
    const mess = data.messes?.find(m => m.anchor === p.id);
    if (mess) body.append(messMenu(mess));
    const events = isStall(p) ? eventsForVenue(eventLayer?.panelEvents, { anchor: p.id }) : [];
    if (events.length) {
      const rule = document.createElement('div');
      rule.className = 'rule';
      body.append(rule, eventList(events));
    }
    $('detail-src').textContent = p.surveyed ? `Surveyed by SDC · ${p.surveyed}` : 'Surveyed by SDC';
    $('detail-route').onclick = () => navigation.routeTo(there, name);
    openSheet('detail');
    highlight(feature);
    startSpin(feature);
  }

  const sheet = () => $('event-sheet');
  $('event-grip').addEventListener('click', () => sheet().classList.toggle('peek'));
  // In the half-height state, a wheel scroll first grows the panel; a touch drag does the same in sheet-feel.js.
  sheet().addEventListener('wheel', () => sheet().classList.remove('peek'), { passive: true });
  $('event-poster').addEventListener('click', () => { $('event-poster-view').hidden = false; });
  $('event-poster-view').addEventListener('click', () => { $('event-poster-view').hidden = true; });

  function eventPlace(event, venue) {
    const { feature, stall } = venue;
    if (stall) {
      const near = nearestBuilding(feature.geometry, data.buildings);
      return { big: featureLabel(feature.properties, data.categories), sub: near ? `near ${near}` : '' };
    }
    const room = event.room && data.rooms.find(item => item.anchor === event.anchor && matchesRoom(item, event.room));
    const name = feature.properties.name || 'Event venue';
    return { big: shortVenue(name), sub: room ? `${roomLabel(room)} · ${floorLabel(room.floor ?? 0)}` : event.room ?? (shortVenue(name) === name ? '' : name), room };
  }

  function showEvent(event) {
    const venue = eventVenue(event, data);
    if (!venue) return;
    const { feature, stall } = venue;
    const place = eventPlace(event, venue);
    const p = feature.properties;
    renderEventPanel(event, { data, here: navigation.here?.() ?? null, place });
    const there = stall ? centroid(feature.geometry) : routingPoint(feature.geometry, data.entrances.get(event.anchor));
    $('event-walk').onclick = () => {
      if (stall) return navigation.routeTo(there, featureLabel(feature.properties, data.categories));
      const destination = place.room
        ? { kind: 'room', name: roomLabel(place.room), floor: place.room.floor }
        : { kind: 'building', name: p.name || 'Event venue' };
      navigation.routeTo(there, destinationLabel(destination), {
        geometry: feature.geometry, gates: data.entrances.get(event.anchor), room: place.room ?? null
      });
    };
    $('event-share').onclick = async () => {
      const url = `${location.origin}/event/${encodeURIComponent(event.id)}`;
      try {
        if (navigator.share) return await navigator.share({ title: event.title, url });
        await navigator.clipboard.writeText(url);
        $('event-share').classList.add('copied');
        setTimeout(() => $('event-share').classList.remove('copied'), 1600);
      } catch (error) {
        if (error?.name !== 'AbortError') prompt('Copy this link', url);
      }
    };
    openSheet('event-sheet');
    sheet().classList.remove('peek');
    sheet().scrollTop = 0;
    shownEvent = event.id;
    document.dispatchEvent(new CustomEvent('event-shown', { detail: event }));
    // No roof plate: on wide screens it would sit on top of the event's poster.
    highlight(feature, { plate: false });
    // An event in a mapped room shows that room's spot on its floor, as opening the room does.
    if (place.room) {
      shownFloor = place.room.floor ?? 0;
      categories.showFloor(shownFloor);
      showRooms([place.room], feature, shownFloor);
    } else clearRoomPins();
    startSpin(feature);
  }

  function openFromSearch(hit) {
    const surveyed = hit.kind === 'feature' && data.features.features.find(f => f.properties.id === hit.id);
    if (surveyed) return showFeature(surveyed);
    if (!hit.anchor) {
      map.easeTo({ center: hit.coordinates, zoom: 17.2, duration: 900 });
      if (!matchMedia('(min-width: 1000px)').matches) closeSheets();
      return;
    }
    const feature = data.buildings.features.find(f => f.properties['@id'] === hit.anchor);
    if (!feature) return;
    const room = hit.kind === 'room'
      ? hit.record
      : null;
    const category = hit.category ?? feature.properties.category
      ?? data.places.get(hit.anchor)?.category ?? null;
    showDetail({ ...feature, properties: { ...feature.properties, category } }, room, hit.cabin ?? null);
  }

  map.on('click', e => {
    if (navigation.isPicking() || navigation.tookClick()) return;
    const wasOpen = SHEETS.some(s => !$(s).hidden);
    if (wasOpen) closeSheets();
    const surveyed = map.queryRenderedFeatures(e.point, { layers: FEATURE_LAYERS })
      .map(f => data.features.features.find(item => item.properties.id === f.properties.id)).find(Boolean);
    if (surveyed) {
      popup?.remove();
      if (!wasOpen) showFeature(surveyed);
      return;
    }
    const hits = map.queryRenderedFeatures(e.point, { layers: ['buildings-fill'] });
    const hit = hits.find(f => f.properties.building);
    if (!hit) { popup?.remove(); return; }
    if (wasOpen) return;
    showPopup(hit, e.lngLat);
  });

  map.on('mouseenter', 'buildings-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'buildings-fill', () => { map.getCanvas().style.cursor = ''; });
  for (const layer of FEATURE_LAYERS) {
    map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
  }


  return { openSheet, closeSheets, showDetail, showEvent, showFeature, eventShown: () => shownEvent };
}

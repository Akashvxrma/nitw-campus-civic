import { deriveCategory } from './categorise.js';
import { paletteFor } from './theme.js';

function footprint(geometry) {
  const rings = geometry.type === 'Polygon' ? [geometry.coordinates[0]]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates.map(p => p[0])
      : [];
  let total = 0;
  for (const ring of rings) {
    if (!ring || ring.length < 4) continue;
    const k = Math.cos(ring[0][1] * Math.PI / 180) * 111320;
    let sum = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      sum += (ring[i][0] * k) * (ring[i + 1][1] * 110540)
        - (ring[i + 1][0] * k) * (ring[i][1] * 110540);
    }
    total += Math.abs(sum / 2);
  }
  return Math.round(total);
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const mix = (a, b, amount) => toHex(rgb(a).map((c, i) => c * amount + rgb(b)[i] * (1 - amount)));

const TINT = 0.55;
const TICK = '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="#0B0C0D" stroke-width="2.2" stroke-linecap="round"><path d="M2.5 6.3 L4.8 8.6 L9.5 3.6"/></svg>';

const withCategories = data => ({
  ...data.buildings,
  features: data.buildings.features.map(f => {
    const curated = data.places.get(f.properties['@id'])?.category;
    const category = curated ?? deriveCategory(f.properties);
    const properties = { ...f.properties, area: footprint(f.geometry) };
    if (category) properties.category = category;
    return { ...f, properties };
  })
});

export function initCategories(map, data) {
  const merged = withCategories(data);

  const counts = {};
  let untyped = 0;
  for (const f of merged.features) {
    if (!f.properties.building) continue;
    const c = f.properties.category;
    if (c) counts[c] = (counts[c] || 0) + 1; else untyped++;
  }

  const selected = new Set();
  let theme = 'dark';
  let NAMED = paletteFor(theme).building;
  let UNNAMED = paletteFor(theme).buildingUnnamed;
  let HIGHLIGHT = paletteFor(theme).highlight;

  let tints = [];
  const mixTints = () => {
    tints = [];
    for (const [name, { color }] of Object.entries(data.categories)) tints.push(name, mix(color, NAMED, TINT));
  };
  mixTints();

  let picked = null;
  let plated = false;
  let tinted = true;
  let sliceTo = null;   // metres, when a floor is being looked at
  const base = () => ['case', ['has', 'name'], NAMED, UNNAMED];
  const LEVEL_M = 3.2;
  const fullHeight = ['*', ['to-number', ['coalesce', ['get', 'building:levels'], 1], 1], LEVEL_M];

  map.getSource('buildings').setData(merged);

  function paint() {
    const on = [...selected];
    let expression = on.length
      ? ['case', ['in', ['get', 'category'], ['literal', on]],
         ['match', ['get', 'category'], ...tints, NAMED], base()]
      : base();
    if (picked && tinted) {
      expression = ['case', ['==', ['get', '@id'], picked], HIGHLIGHT, expression];
    }
    map.setPaintProperty('buildings-fill', 'fill-color', expression);
    map.setPaintProperty('buildings-3d', 'fill-extrusion-color', expression);

    map.setPaintProperty('buildings-3d', 'fill-extrusion-height',
      ['interpolate', ['linear'], ['zoom'], 16.5, 0, 17.5,
       sliceTo === null
         ? fullHeight
         // never taller than the building actually is, or a slice would grow it
         : ['case', ['==', ['get', '@id'], picked],
            ['min', sliceTo, fullHeight], fullHeight]]);

    map.setFilter('building-labels', picked && plated
      ? ['all', ['has', 'building'], ['has', 'name'], ['!=', ['get', '@id'], picked]]
      : ['all', ['has', 'building'], ['has', 'name']]);
    document.getElementById('cat-count').textContent =
      `· ${on.length} of ${Object.keys(data.categories).length}`;
  }

  const panel = document.getElementById('categories');
  const buttons = new Map();

  for (const [name, { label, color }] of Object.entries(data.categories)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cat';
    button.dataset.category = name;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML =
      `<span class="cat-sw" style="background:${color}"></span>` +
      `<span class="cat-name"></span>` +
      `<span class="cat-count">${counts[name] || 0}</span>` +
      `<span class="cat-box">${TICK}</span>`;
    button.querySelector('.cat-name').textContent = label;
    button.addEventListener('click', () => {
      selected.has(name) ? selected.delete(name) : selected.add(name);
      button.setAttribute('aria-pressed', String(selected.has(name)));
      paint();
    });
    panel.appendChild(button);
    buttons.set(name, button);
  }

  const setAll = on => {
    selected.clear();
    if (on) for (const name of buttons.keys()) selected.add(name);
    for (const [name, b] of buttons) b.setAttribute('aria-pressed', String(selected.has(name)));
    paint();
  };
  document.getElementById('cat-all').addEventListener('click', () => setAll(true));
  document.getElementById('cat-clear').addEventListener('click', () => setAll(false));

  document.getElementById('cat-note').textContent =
    `${untyped} buildings have no category in OSM yet, so they stay grey.`;
  paint();

  return {
    merged,
    // The survey preview swaps in changed data; the same object keeps its new features.
    refresh() {
      merged.features = withCategories(data).features;
      map.getSource('buildings').setData(merged);
    },
    // tint:false still marks the building as picked, so a floor slice knows which
    // one to cut, but leaves its colour alone.
    setSelected(id, hideLabel = false, tint = true) {
      picked = id ?? null;
      plated = hideLabel;
      tinted = tint;
      sliceTo = null;
      paint();
    },
    // Cut the block down to a floor's ceiling so you can look onto that level.
    showFloor(floor) {
      sliceTo = floor === null ? null : Math.max(LEVEL_M * 0.6, (floor + 1) * LEVEL_M);
      paint();
    },
    floorHeight: floor => (floor + 1) * LEVEL_M,
    setTheme(name) {
      theme = name;
      const p = paletteFor(name);
      NAMED = p.building; UNNAMED = p.buildingUnnamed; HIGHLIGHT = p.highlight;
      mixTints();
      paint();
    }
  };
}

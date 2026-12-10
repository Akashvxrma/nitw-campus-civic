// The path of a run or a walk: a line with arrows along it, and a marked start and finish. Routes are listed in
// data/routes.json and matched to an event by a phrase in its title, so they need no change to the event itself.
const SOURCE = 'event-route';
const isPhone = () => matchMedia('(max-width: 899px)').matches;

// A small arrowhead drawn once, so the line can point the way it is run.
function arrow() {
  const size = 32, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = canvas.getContext('2d');
  g.beginPath();
  g.moveTo(25, 16); g.lineTo(9, 7); g.lineTo(13, 16); g.lineTo(9, 25); g.closePath();
  g.fillStyle = '#fff'; g.fill();
  g.lineWidth = 2; g.strokeStyle = '#1f6fb5'; g.stroke();
  return g.getImageData(0, 0, size, size);
}

export async function initEventRoutes(map, { fetch = globalThis.fetch } = {}) {
  let routes = [];
  try {
    const response = await fetch('data/routes.json');
    if (response.ok) routes = (await response.json()).routes ?? [];
  } catch { /* no routes this time */ }
  if (!routes.length) return { has: () => false, show() {}, hide() {}, first: () => null };

  const empty = { type: 'FeatureCollection', features: [] };
  const line = ['==', '$type', 'LineString'];
  const role = name => ['==', ['get', 'role'], name];
  map.addImage('route-arrow', arrow());
  map.addSource(SOURCE, { type: 'geojson', data: empty });
  const add = layer => map.addLayer(layer);
  add({ id: 'event-route-casing', type: 'line', source: SOURCE, filter: line,
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9, 'line-opacity': .92 } });
  add({ id: 'event-route-line', type: 'line', source: SOURCE, filter: line,
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2b6fae', 'line-width': 4.5, 'line-opacity': .9 } });
  add({ id: 'event-route-arrows', type: 'symbol', source: SOURCE, filter: line,
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 70, 'icon-image': 'route-arrow', 'icon-size': .55,
      'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  // Numbered checkpoints, in the order they are run, sit between a quiet start and finish.
  add({ id: 'event-route-stops', type: 'circle', source: SOURCE, filter: role('stop'),
    paint: { 'circle-radius': 9, 'circle-color': '#244f7e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  add({ id: 'event-route-stop-numbers', type: 'symbol', source: SOURCE, filter: role('stop'),
    layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': ['Barlow Semi Condensed Medium'], 'text-size': 12,
      'text-allow-overlap': true, 'text-ignore-placement': true },
    paint: { 'text-color': '#fff' } });
  for (const [name, colour, text] of [['start', '#3f7d58', 'Start'], ['end', '#a2443f', 'Finish']]) {
    add({ id: `event-route-${name}`, type: 'circle', source: SOURCE, filter: role(name),
      paint: { 'circle-radius': 9, 'circle-color': colour, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    add({ id: `event-route-${name}-number`, type: 'symbol', source: SOURCE, filter: role(name),
      layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': ['Barlow Semi Condensed Medium'], 'text-size': 12,
        'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': '#fff' } });
    add({ id: `event-route-${name}-label`, type: 'symbol', source: SOURCE, filter: role(name),
      layout: { 'text-field': text, 'text-font': ['Barlow Semi Condensed Medium'], 'text-size': 13, 'text-offset': [0, -1.8],
        'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': '#1c2530', 'text-halo-color': 'rgba(255,255,255,.95)', 'text-halo-width': 2 } });
  }

  const find = event => routes.find(route => event?.line ? route === event : event?.title?.toLowerCase().includes(route.match));
  return {
    has: event => Boolean(find(event)),
    first: () => routes[0],
    show(event, { fit = true } = {}) {
      const route = find(event);
      if (!route) return false;
      const ends = [route.stops[0][1], route.line[route.line.length - 1]];
      map.getSource(SOURCE).setData({ type: 'FeatureCollection', features: [
        { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.line } },
        { type: 'Feature', properties: { role: 'start', n: route.stops[0][0] }, geometry: { type: 'Point', coordinates: ends[0] } },
        { type: 'Feature', properties: { role: 'end', n: route.stops[route.stops.length - 1][0] }, geometry: { type: 'Point', coordinates: ends[1] } },
        ...route.stops.slice(1, -1).map(([n, at]) => ({ type: 'Feature', properties: { role: 'stop', n }, geometry: { type: 'Point', coordinates: at } }))] });
      if (!fit) return true;
      const lons = route.line.map(c => c[0]), lats = route.line.map(c => c[1]);
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]],
        { padding: isPhone() ? { top: 56, left: 24, right: 24, bottom: Math.round(innerHeight * .57) } : { top: 60, left: 60, right: 460, bottom: 80 },
          duration: 900, maxZoom: 17, pitch: 0 });
      return true;
    },
    hide() { map.getSource(SOURCE)?.setData(empty); }
  };
}

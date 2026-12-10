import { CAMPUS_BOUNDS } from '@nitw/shared/spatial';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(workerUrl);

/** nitw.map's style uses relative URLs for its own site root; ours serves them under /nitw/. */
async function loadStyle(): Promise<maplibregl.StyleSpecification> {
  const response = await fetch('/nitw/style.json');
  if (!response.ok) throw new Error(`Map style failed to load (${response.status})`);
  const style = (await response.json()) as maplibregl.StyleSpecification;
  const base = `${window.location.origin}/nitw/`;
  style.glyphs = `${base}font/{fontstack}/{range}.pbf`;
  for (const source of Object.values(style.sources)) {
    if (source.type === 'geojson' && typeof source.data === 'string') source.data = `${base}${source.data}`;
  }
  return style;
}

/** Returns null when the caller unmounted while the style was loading. */
export async function createMap(container: HTMLElement, cancelled: () => boolean): Promise<maplibregl.Map | null> {
  const [[west, south], [east, north]] = CAMPUS_BOUNDS;
  const style = await loadStyle();
  if (cancelled()) return null;
  return new maplibregl.Map({
    container,
    style,
    bounds: [west, south, east, north],
    fitBoundsOptions: { padding: 16 },
    maxBounds: [west - 0.012, south - 0.012, east + 0.012, north + 0.012],
    maxZoom: 20,
    pixelRatio: Math.min(window.devicePixelRatio, 2),
    attributionControl: { compact: true, customAttribution: 'nitw.map' },
  });
}

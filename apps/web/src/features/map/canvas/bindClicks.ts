import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import type { Selection } from '../state';
import { CLICKABLE } from './issueLayers';

export type ClickHandlers = {
  select: (selection: Selection) => void;
  zone: (code: string) => void;
  zonesMode: () => boolean;
};

export function bindClicks(map: MapLibreMap, handlers: () => ClickHandlers): void {
  map.on('click', (event: MapMouseEvent) => {
    const hit = map.queryRenderedFeatures(event.point, { layers: CLICKABLE })[0];
    if (hit?.layer.id === 'issue-clusters') {
      const source = map.getSource('issues') as GeoJSONSource;
      const centre = (hit.geometry as { coordinates: [number, number] }).coordinates;
      void source.getClusterExpansionZoom(Number(hit.properties.cluster_id)).then((zoom) => map.easeTo({ center: centre, zoom }));
      return;
    }
    const { select, zone, zonesMode } = handlers();
    if (hit) {
      const anchor = String(hit.properties.anchor ?? '');
      return select(anchor ? { kind: 'building', anchor } : { kind: 'issue', publicId: String(hit.properties.public_id) });
    }
    if (zonesMode()) {
      const area = map.queryRenderedFeatures(event.point, { layers: ['zone-fill'] })[0];
      if (area) return zone(String(area.properties.code));
    }
    const building = map.queryRenderedFeatures(event.point, { layers: ['buildings-fill', 'buildings-3d'].filter((id) => map.getLayer(id)) })[0];
    select(building ? { kind: 'building', anchor: String(building.properties['@id']) } : null);
  });
  for (const layer of [...CLICKABLE, 'buildings-fill']) {
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }
}

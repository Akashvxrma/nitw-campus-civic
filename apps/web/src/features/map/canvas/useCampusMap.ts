import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { initConstruction } from '../../../vendor/construction.js';
import type { Campus } from '../campus';
import { bindClicks, type ClickHandlers } from './bindClicks';
import { addCivicLayers } from './civicLayers';
import { createMap } from './createMap';
import { addIssueLayers } from './issueLayers';

let webGl: boolean | undefined;

/** Probed once and released: browsers cap live contexts and drop the oldest, which is the map. */
export function supportsWebGl(): boolean {
  if (webGl === undefined) {
    const context = document.createElement('canvas').getContext('webgl2');
    webGl = !!context;
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return webGl;
}

/** Owns the map's lifetime: created once per container, removed on unmount. */
export function useCampusMap(container: RefObject<HTMLDivElement | null>, campus: Campus, handlers: ClickHandlers) {
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let created: MapLibreMap | undefined;
    let disposed = false;
    createMap(element, () => disposed)
      .then((instance) => {
        if (!instance) return;
        created = instance;
        instance.once('load', () => {
          addCivicLayers(instance);
          addIssueLayers(instance);
          initConstruction(instance, campus.data, campus.data.buildings);
          bindClicks(instance, () => latest.current);
          setMap(instance);
          // MapLibre drops its style while the GPU context is lost, so nothing may touch the map then.
          instance.on('webglcontextlost', () => setMap(null));
          instance.on('webglcontextrestored', () => void instance.once('idle', () => setMap(instance)));
        });
      })
      .catch((error: unknown) => setFailure(error instanceof Error ? error : new Error(String(error))));
    return () => {
      disposed = true;
      setMap(null);
      created?.remove();
    };
  }, [container, campus]);

  return { map, failure };
}

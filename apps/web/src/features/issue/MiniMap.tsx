import type { Position } from '@nitw/shared/spatial';
import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { createMap } from '../map/canvas/createMap';
import { useMapTheme } from '../map/canvas/useMapTheme';

/** A small locator map: the campus style with one pin. Created on mount, removed on unmount. */
export default function MiniMap({ point }: { point: Position }) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  useMapTheme(map);
  // Primitives, so a re-render with an equal point keeps the same map.
  const [lng, lat] = point;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let disposed = false;
    let created: maplibregl.Map | undefined;
    createMap(element, () => disposed)
      .then((instance) => {
        if (!instance) return;
        created = instance;
        instance.jumpTo({ center: [lng, lat], zoom: 17.5 });
        new maplibregl.Marker({ color: '#f2c14e' }).setLngLat([lng, lat]).addTo(instance);
        setMap(instance);
      })
      .catch(() => setFailed(true));
    return () => {
      disposed = true;
      created?.remove();
      setMap(null);
    };
  }, [lng, lat]);

  return (
    <div className="mini-map">
      <div ref={container} className="mini-map-canvas" role="img" aria-label="Map showing where the issue is" />
      {failed && <p className="hint">The map cannot be drawn on this device.</p>}
    </div>
  );
}

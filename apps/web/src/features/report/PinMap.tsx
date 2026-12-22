import { CAMPUS_BOUNDS, type Position } from '@nitw/shared/spatial';
import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { createMap } from '../map/canvas/createMap';
import { useMapTheme } from '../map/canvas/useMapTheme';

export function PinMap({ point, onPick }: { point: Position | null; onPick: (p: Position) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  useMapTheme(map);
  useEffect(() => {
    pick.current = onPick;
  });

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let disposed = false;
    let created: maplibregl.Map | undefined;
    createMap(element, () => disposed)
      .then((instance) => {
        if (!instance) return;
        created = instance;
        instance.on('click', (e) => pick.current([e.lngLat.lng, e.lngLat.lat]));
        setMap(instance);
      })
      .catch(() => setFailed(true)); // no WebGL or no style: the building list and GPS still work
    return () => {
      disposed = true;
      created?.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map || !point) return;
    const marker = new maplibregl.Marker({ draggable: true, color: '#f2c14e' }).setLngLat(point).addTo(map);
    marker.on('dragend', () => {
      const { lng, lat } = marker.getLngLat();
      pick.current([lng, lat]);
    });
    // An off-campus fix shows the whole campus again, so the next tap can land inside it.
    const [[west, south], [east, north]] = CAMPUS_BOUNDS;
    if (point[0] < west || point[0] > east || point[1] < south || point[1] > north) map.fitBounds(CAMPUS_BOUNDS, { padding: 16, duration: 300 });
    else map.easeTo({ center: point, zoom: Math.max(map.getZoom(), 17), duration: 300 });
    return () => void marker.remove();
  }, [map, point]);

  return (
    <div className="pin-map">
      <div ref={container} className="pin-canvas" aria-label="Campus map. Tap to place the pin." />
      {failed && <p className="pin-fallback">The map cannot be drawn here. Pick a building or use your location.</p>}
    </div>
  );
}

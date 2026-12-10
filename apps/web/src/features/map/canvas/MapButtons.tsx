import { LocateFixed, Minus, Plus } from 'lucide-react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useState } from 'react';
import { onCampus } from '../useRoute';

export function MapButtons({ map, onThreeD }: { map: MapLibreMap; onThreeD: (threeD: boolean) => void }) {
  // Read from the map: these buttons remount after a context restore, the view does not reset.
  const [threeD, setThreeD] = useState(() => map.getLayoutProperty('buildings-3d', 'visibility') === 'visible');
  const [notice, setNotice] = useState('');

  const locate = () =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const here: [number, number] = [coords.longitude, coords.latitude];
        if (!onCampus(here)) return setNotice('You are outside the campus.');
        setNotice('');
        map.easeTo({ center: here, zoom: 18 });
      },
      () => setNotice('Location is unavailable. Allow location access and try again.'),
      { timeout: 8000 },
    );

  const toggle = () => {
    setThreeD(!threeD);
    onThreeD(!threeD);
  };

  return (
    <>
      <div className="map-buttons">
        <button type="button" aria-label="Zoom in" onClick={() => map.zoomIn()}><Plus size={18} /></button>
        <button type="button" aria-label="Zoom out" onClick={() => map.zoomOut()}><Minus size={18} /></button>
        <button type="button" aria-pressed={threeD} onClick={toggle}>3D</button>
        <button type="button" aria-label="Show my location" onClick={locate}><LocateFixed size={18} /></button>
      </div>
      {notice && <p className="map-notice" role="status">{notice}</p>}
    </>
  );
}

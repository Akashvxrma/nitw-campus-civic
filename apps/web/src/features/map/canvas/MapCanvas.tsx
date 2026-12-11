import type { MapIssues } from '@nitw/shared';
import type { Position } from '@nitw/shared/spatial';
import type { GeoJSONSource } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { Palette } from '../../../vendor/theme.js';
import { describeBuilding, type Campus } from '../campus';
import type { ViewMode } from '../state';
import type { RouteState } from '../useRoute';
import type { ClickHandlers } from './bindClicks';
import { paintTheme, setRouteData, setThreeD, setZoneState } from './civicLayers';
import { groupIssues } from './groupIssues';
import { setIssueData, setIssueMode } from './issueLayers';
import { MapButtons } from './MapButtons';
import { useCampusMap } from './useCampusMap';
import { useThreeD } from './useThreeD';

type Props = {
  campus: Campus;
  issues: MapIssues['features'];
  theme: keyof Record<'dark' | 'light', Palette>;
  mode: ViewMode;
  zone: string | undefined;
  selectedAnchor: string | null;
  focus: Position | null;
  route: RouteState;
  /** The storey picked or hovered in the building drawer, highlighted in the 3D X-ray. */
  storey: number | null;
  handlers: Omit<ClickHandlers, 'zonesMode'>;
};

export function MapCanvas({ campus, issues, theme, mode, zone, selectedAnchor, focus, route, storey, handlers }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const { map, failure } = useCampusMap(container, campus, { ...handlers, zonesMode: () => mode === 'zones' });
  const [threeD, setThreeDOn] = useState(false);
  const { notice } = useThreeD(map, campus, { enabled: threeD, theme, anchor: selectedAnchor, storey, issues });

  useEffect(() => {
    if (map) paintTheme(map, theme);
  }, [map, theme]);

  useEffect(() => {
    if (!map) return;
    setIssueData(map, issues, groupIssues(issues, (anchor) => describeBuilding(campus, anchor)?.centroid ?? null));
  }, [map, issues, campus]);

  useEffect(() => {
    if (!map) return;
    setIssueMode(map, mode);
    setZoneState(map, mode, zone);
  }, [map, mode, zone]);

  useEffect(() => {
    if (!map) return;
    const feature = campus.data.buildings.features.find((f) => f.properties['@id'] === selectedAnchor);
    (map.getSource('selected') as GeoJSONSource).setData({ type: 'FeatureCollection', features: feature ? [feature] : [] });
  }, [map, selectedAnchor, campus]);

  useEffect(() => {
    if (!map || !focus) return;
    // On phones the drawer covers the lower map, so aim above it.
    const dock = document.querySelector('.sheet')?.getBoundingClientRect().height ?? 0;
    map.easeTo({ center: focus, offset: [0, -dock / 2], zoom: Math.max(map.getZoom(), 17), duration: 700 });
  }, [map, focus]);

  useEffect(() => {
    if (!map) return;
    const found = route.route;
    if (!found) return setRouteData(map, [], null);
    const end = found.coordinates.at(-1) ?? found.target;
    setRouteData(
      map,
      [
        { leg: route.profile === 'walk' ? 'walk' : 'ride', coordinates: found.coordinates },
        { leg: 'approach', coordinates: [end, found.target] },
      ],
      { from: found.from, to: found.target },
    );
    const points = [found.from, found.target, ...found.coordinates];
    const lngs = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    // Keep the whole route above whichever dock is showing the directions.
    const dock = document.querySelector('.sheet, .stage > .route-card')?.getBoundingClientRect().height ?? 0;
    map.fitBounds([Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)], {
      padding: { top: 90, left: 40, right: 70, bottom: dock + 60 },
      maxZoom: 18,
      pitch: map.getPitch(),
    });
  }, [map, route.route, route.profile]);

  return (
    <div className="canvas">
      <div ref={container} className="canvas-map" role="application" aria-label="Campus map" />
      {failure && (
        <div className="canvas-state" role="alert">
          <p>The map could not load. Check your connection, then reload the page.</p>
        </div>
      )}
      {!map && !failure && (
        <p className="canvas-state" role="status">
          Loading campus map…
        </p>
      )}
      {map && (
        <MapButtons
          map={map}
          onThreeD={(value) => {
            setThreeD(map, value);
            setThreeDOn(value);
          }}
        />
      )}
      {threeD && notice && <p className="map-notice map-notice-3d" role="status">{notice}</p>}
    </div>
  );
}

import type { MapIssues } from '@nitw/shared';
import { CAMPUS_CENTRE } from '@nitw/shared/spatial';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useState } from 'react';
import { describeBuilding, type Campus } from '../campus';
import { floorBeacons } from './floorBlocks';
import { loadManifest, MESH_LAYER } from './landmarks';
import type { ThreeDLayer } from './threeDLayer';
import { supportsWebGl } from './useCampusMap';

type Options = { enabled: boolean; theme: 'dark' | 'light'; anchor: string | null; storey: number | null; issues: MapIssues['features'] };

/**
 * Mounts the three.js landmark layer while 3D is on. three and its loaders are fetched on the first toggle only;
 * if they or the manifest fail, buildings-3d keeps drawing every building and a notice says why.
 */
export function useThreeD(map: MapLibreMap | null, campus: Campus, { enabled, theme, anchor, storey, issues }: Options) {
  const [layer, setLayer] = useState<ThreeDLayer | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!map || !enabled || !supportsWebGl()) return;
    let cancelled = false;
    let added: ThreeDLayer | null = null;
    // A layer from before a context loss is already disposed; clear it before mounting a fresh one.
    if (map.getLayer(MESH_LAYER)) map.removeLayer(MESH_LAYER);
    Promise.all([import('./threeDLayer'), loadManifest()])
      .then(([{ createThreeDLayer }, manifest]) => {
        if (cancelled) return;
        added = createThreeDLayer({
          manifest,
          origin: CAMPUS_CENTRE,
          centreOf: (osmId) => describeBuilding(campus, osmId)?.centroid ?? null,
          onFallback: setNotice,
        });
        // Above the extrusions (so the issue blocks drawn before them stay inside), below edges and labels.
        map.addLayer(added, 'buildings-edge');
        setLayer(added);
      })
      .catch(() => !cancelled && setNotice('3D landmark models are unavailable. Showing standard buildings.'));
    return () => {
      cancelled = true;
      setLayer(null);
      setNotice('');
      // After map.remove() or a lost context the layer disposed itself and the style must not be touched.
      if (added && !added.disposed && map.getLayer(MESH_LAYER)) map.removeLayer(MESH_LAYER);
    };
  }, [map, enabled, campus]);

  useEffect(() => layer?.setTheme(theme), [layer, theme]);

  useEffect(() => {
    if (!layer) return;
    const building = anchor ? describeBuilding(campus, anchor) : null;
    // Only multi-storey buildings have floors worth cutting away.
    if (!building?.levels || building.levels < 2) return layer.setXRay(null);
    const { anchor: id, geometry, centroid: centre, levels } = building;
    layer.setXRay({ anchor: id, geometry, centre, levels, beacons: floorBeacons(issues, id, levels) });
  }, [layer, anchor, campus, issues]);

  useEffect(() => layer?.setStorey(storey), [layer, storey]);

  return { notice };
}

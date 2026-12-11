// Hybrid digital twin: hand-modelled .glb landmarks drawn by three.js inside MapLibre's own WebGL2 context,
// while every other building stays a fill-extrusion. Loaded only through useThreeD's dynamic import.
import { LEVEL_M, type LandmarkManifest } from '@nitw/shared';
import type { Position } from '@nitw/shared/spatial';
import type { CustomLayerInterface, FilterSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { AmbientLight, Camera, DirectionalLight, Group, Matrix4, Scene, WebGLRenderer } from 'three';
import { buildBeacons, scaleBeacons } from './beacons';
import { beaconHalfM, type FloorBeacon } from './floorBlocks';
import { createModelLoader } from './landmarkModels';
import { EXTRUSION_LAYER, exclusionFilter, footprintRings, localOffset, MESH_LAYER, sceneMatrix } from './landmarks';
import { applyLights, buildXRay, disposeTree, wearShell, type Theme, type XRayTarget } from './xray';

/** The upstream extrusion filter, captured once per map so a re-added layer never stacks exclusions. */
const baseFilters = new WeakMap<MapLibreMap, FilterSpecification | null>();

/** The building to X-ray, with its floor-tagged reports to raise as beacons. */
export type XRayRequest = { anchor: string; geometry: Parameters<typeof footprintRings>[0]; centre: Position; levels: number; beacons: FloorBeacon[] };
export type ThreeDLayer = CustomLayerInterface & {
  readonly disposed: boolean;
  setTheme(theme: Theme): void;
  setXRay(request: XRayRequest | null): void;
  setStorey(storey: number | null): void;
};
type Options = { manifest: LandmarkManifest; origin: Position; centreOf: (osmId: string) => Position | null; onFallback: (message: string) => void };

export function createThreeDLayer({ manifest, origin, centreOf, onFallback }: Options): ThreeDLayer {
  let map: MapLibreMap | null = null;
  let renderer: WebGLRenderer | null = null;
  let disposed = false;
  let theme: Theme = 'dark';
  let storey: number | null = null;
  let request: XRayRequest | null = null;
  let xray: Group | null = null;
  let beacons: Group | null = null;
  let unshell: (() => void) | null = null;
  const scene = new Scene();
  const camera = new Camera();
  const frame = new Matrix4().fromArray(sceneMatrix(origin));
  const ambient = new AmbientLight();
  const sun = new DirectionalLight();
  sun.position.set(-0.6, -0.9, 1.4); // Low south-west sun, so facades read against roofs.
  scene.add(ambient, sun);
  const models = new Map<string, Group>();
  const loader = createModelLoader();

  const repaint = () => map?.triggerRepaint();
  const syncFilter = () => {
    if (!map || disposed) return;
    const hidden = [...models.keys(), ...(request ? [request.anchor] : [])];
    map.setFilter(EXTRUSION_LAYER, exclusionFilter(baseFilters.get(map) ?? null, hidden));
  };

  function clearXRay() {
    if (xray) scene.remove(disposeTree(xray));
    xray = beacons = null;
    unshell?.();
    unshell = null;
  }

  function refreshXRay() {
    clearXRay();
    if (request && !disposed) {
      const model = models.get(request.anchor);
      if (model) unshell = wearShell(model);
      const target: XRayTarget = { anchor: request.anchor, rings: footprintRings(request.geometry, request.centre), levels: request.levels, offset: localOffset(origin, request.centre) };
      const { centre } = request;
      // Inside the X-ray group (placed at the footprint centroid), so they leave and dispose with it.
      beacons = buildBeacons(request.beacons, (position) => localOffset(centre, position), request.levels * LEVEL_M);
      xray = buildXRay(target, storey, theme, !!model).add(beacons);
      scene.add(xray);
    }
    syncFilter();
    repaint();
  }

  async function load(entry: LandmarkManifest['landmarks'][number]) {
    const centre = centreOf(entry.osmId);
    if (!centre) throw new Error(`${entry.osmId} is not a mapped building`);
    const holder = await loader.load(entry, localOffset(origin, centre, entry.groundOffsetM));
    if (disposed) return void disposeTree(holder);
    scene.add(holder);
    models.set(entry.osmId, holder);
    refreshXRay();
  }

  // MapLibre destroys its style (calling onRemove on a half-torn-down style) from its own canvas listener.
  // A capture listener on the container runs first, so the layer leaves while the style is still whole.
  const leaveBeforeLoss = () => {
    if (map?.getLayer(MESH_LAYER)) map.removeLayer(MESH_LAYER);
  };

  function dispose() {
    if (disposed) return;
    disposed = true;
    map?.getCanvasContainer().removeEventListener('webglcontextlost', leaveBeforeLoss, { capture: true });
    map?.off('remove', dispose);
    clearXRay();
    disposeTree(scene);
    scene.clear();
    models.clear();
    loader.dispose();
    renderer?.dispose();
    renderer = null;
  }

  return {
    id: MESH_LAYER,
    type: 'custom',
    renderingMode: '3d',
    get disposed() {
      return disposed;
    },
    onAdd(added, gl) {
      map = added;
      if (!baseFilters.has(added)) baseFilters.set(added, (added.getFilter(EXTRUSION_LAYER) as FilterSpecification | undefined) ?? null);
      renderer = new WebGLRenderer({ canvas: added.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      // MapLibre's GPU objects die with a lost context or a removed map; ours must not outlive them.
      added.getCanvasContainer().addEventListener('webglcontextlost', leaveBeforeLoss, { capture: true });
      added.on('remove', dispose);
      void Promise.allSettled(manifest.landmarks.map(load)).then((results) => {
        const failed = results.filter((r) => r.status === 'rejected').length;
        if (failed && !disposed) onFallback(`${failed} of ${results.length} 3D landmark models could not load. Showing standard buildings for them.`);
      });
    },
    onRemove(removed) {
      if (!disposed) removed.setFilter(EXTRUSION_LAYER, baseFilters.get(removed) ?? null);
      dispose();
    },
    render(_gl, args) {
      if (!renderer || disposed || (map && map.getZoom() < 15)) return;
      if (beacons && map) scaleBeacons(beacons, beaconHalfM(map.getZoom(), origin[1]));
      camera.projectionMatrix = new Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(frame);
      renderer.resetState();
      renderer.render(scene, camera);
    },
    setTheme(next) {
      theme = next;
      applyLights(ambient, sun, next);
      if (request) refreshXRay();
      else repaint();
    },
    setXRay(next) {
      request = next;
      refreshXRay();
    },
    setStorey(next) {
      storey = next;
      if (request) refreshXRay();
    },
  };
}

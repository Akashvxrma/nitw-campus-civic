// Floor beacons for the X-rayed building: each floor-tagged report becomes a severity-coloured puck on its
// storey, a column up through the roof and a cap above it, drawn over the shell and the gold storey slab
// (depthTest off) so a 4th-floor report on a 10-storey hostel reads at campus zoom. Purely visual: clicks
// and hover still land on the `issue-floors-3d` extrusion blocks underneath. Lazy chunk only.
import {
  BoxGeometry,
  BufferGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
} from 'three';
import { SEVERITY_COLOURS } from '../labels';
import { floorBase, type FloorBeacon } from './floorBlocks';

const PUCK_M = 1.8;
const COLUMN_W = 0.4;
const CAP_M = 1.6;
const ABOVE_ROOF_M = 12;
/** Dark outline: separates every severity colour from the #F3C44E slab and from each other. */
const EDGE = '#0B0E10';

function solid(geometry: BufferGeometry, colour: string, order: number): Group {
  // Transparent (at full opacity) so three sorts them by renderOrder after the translucent shell and slab;
  // opaque meshes always draw first, and the slab would then wash over them.
  const flat = { transparent: true, opacity: 1, depthTest: false, depthWrite: false };
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: colour, ...flat }));
  const edges = new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color: EDGE, ...flat }));
  mesh.renderOrder = order;
  edges.renderOrder = order + 1;
  const group = new Group();
  group.add(mesh, edges);
  return group;
}

/** One unit-wide beacon per report, at `place(position)` in scene metres; widen them with `scaleBeacons`. */
export function buildBeacons(beacons: FloorBeacon[], place: (position: [number, number]) => [number, number, number], roofM: number): Group {
  const root = new Group();
  root.name = 'xray:beacons';
  for (const beacon of beacons) {
    const colour = SEVERITY_COLOURS[beacon.severity];
    const base = floorBase(beacon.floor);
    const top = Math.max(roofM, base + PUCK_M) + ABOVE_ROOF_M;
    const puck = solid(new BoxGeometry(2, 2, PUCK_M), colour, 8);
    puck.position.z = base + PUCK_M / 2;
    const column = solid(new BoxGeometry(COLUMN_W * 2, COLUMN_W * 2, top - base - PUCK_M), colour, 6);
    column.position.z = (base + PUCK_M + top) / 2;
    const cap = solid(new OctahedronGeometry(CAP_M), colour, 8);
    cap.position.z = top + CAP_M;
    const holder = new Group();
    holder.name = beacon.publicId;
    const [x, y] = place(beacon.position);
    holder.position.set(x, y, 0);
    holder.add(column, puck, cap);
    root.add(holder);
  }
  return root;
}

/** Sets every beacon's half width in metres (heights stay true storeys). */
export function scaleBeacons(root: Group, halfM: number): void {
  for (const holder of root.children) holder.scale.set(halfM, halfM, 1);
}

// Floor X-ray for one selected building: a translucent shell (when no hand model stands in for it), a crisp
// outline at every storey, and the picked storey's slab in the selection gold. Lazy chunk only.
import { LEVEL_M } from '@nitw/shared';
import type { Position } from '@nitw/shared/spatial';
import {
  AmbientLight,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  Shape,
  Vector2,
  type Material,
  type Object3D,
} from 'three';

export const SHELL_OPACITY = 0.22;
export const STOREY_COLOUR = '#F3C44E';
const SLAB_M = 0.35;
const LIGHTS = {
  dark: { ambient: ['#C3CED8', 1.1], sun: ['#FFFFFF', 2.1] },
  light: { ambient: ['#FFFFFF', 1.7], sun: ['#FFF3DE', 2.6] },
} as const;
const INK = { dark: { shell: '#9FB3C2', plate: '#E8EEF2' }, light: { shell: '#6D7F8C', plate: '#24323C' } } as const;

export type Theme = keyof typeof INK;
/** Rings are local metres east/north of `offset`, the footprint centroid in scene metres. */
export type XRayTarget = { anchor: string; rings: Position[][]; levels: number; offset: [number, number, number] };

function shape([outer, ...holes]: Position[][]): Shape {
  const s = new Shape((outer ?? []).map(([x, y]) => new Vector2(x, y)));
  s.holes = holes.map((ring) => new Path(ring.map(([x, y]) => new Vector2(x, y))));
  return s;
}

/** Every ring edge at each height, as one line-segment batch. */
function outlines(rings: Position[][], heights: number[]): BufferGeometry {
  const points: number[] = [];
  for (const z of heights) {
    for (const ring of rings) {
      ring.forEach(([x, y], i) => {
        const [nx, ny] = ring[(i + 1) % ring.length]!;
        points.push(x, y, z, nx, ny, z);
      });
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3));
}

/** The material a hand-modelled exterior wears while its floors are shown. */
function shellMaterial(original: Material): Material {
  const shell = original.clone();
  Object.assign(shell, { transparent: true, opacity: SHELL_OPACITY, depthWrite: false, side: DoubleSide });
  return shell;
}

/** Dresses a hand model in translucent shells; the returned function disposes them and restores its materials. */
export function wearShell(model: Object3D): () => void {
  const originals = new Map<Mesh, Material | Material[]>();
  model.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const material = node.material as Material | Material[];
    originals.set(node, material);
    node.material = Array.isArray(material) ? material.map(shellMaterial) : shellMaterial(material);
  });
  return () => {
    for (const [mesh, material] of originals) {
      for (const shell of [mesh.material as Material | Material[]].flat()) shell.dispose();
      mesh.material = material;
    }
  };
}

export function applyLights(ambient: AmbientLight, sun: DirectionalLight, theme: Theme): void {
  const light = LIGHTS[theme];
  ambient.color.set(light.ambient[0]);
  ambient.intensity = light.ambient[1];
  sun.color.set(light.sun[0]);
  sun.intensity = light.sun[1];
}

export function buildXRay(target: XRayTarget, storey: number | null, theme: Theme, modelled: boolean): Group {
  const group = new Group();
  group.name = `xray:${target.anchor}`;
  group.position.set(...target.offset);
  const ink = INK[theme];
  const height = target.levels * LEVEL_M;
  const outline = shape(target.rings);
  if (!modelled) {
    const shell = new Mesh(
      new ExtrudeGeometry(outline, { depth: height, bevelEnabled: false }),
      new MeshStandardMaterial({ color: ink.shell, transparent: true, opacity: SHELL_OPACITY, depthWrite: false, side: DoubleSide }),
    );
    group.add(shell);
  }
  const plates = Array.from({ length: target.levels + 1 }, (_, k) => k * LEVEL_M);
  const lines = new LineSegments(outlines(target.rings, plates), new LineBasicMaterial({ color: ink.plate, transparent: true, opacity: 0.75, depthWrite: false }));
  lines.renderOrder = 2;
  group.add(lines);
  if (storey !== null && storey >= 0 && storey < target.levels) {
    const base = storey * LEVEL_M;
    const slab = new Mesh(
      new ExtrudeGeometry(outline, { depth: SLAB_M, bevelEnabled: false }),
      new MeshBasicMaterial({ color: STOREY_COLOUR, transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide }),
    );
    slab.position.z = base;
    slab.renderOrder = 3;
    const rim = new LineSegments(outlines(target.rings, [base + SLAB_M, base + LEVEL_M]), new LineBasicMaterial({ color: STOREY_COLOUR, depthWrite: false }));
    rim.renderOrder = 4;
    group.add(slab, rim);
  }
  return group;
}

/** Frees the GPU buffers and programs of everything under `root`, and returns it. */
export function disposeTree<T extends Object3D>(root: T): T {
  root.traverse((node) => {
    if (!(node instanceof Mesh || node instanceof LineSegments)) return;
    node.geometry.dispose();
    for (const material of [node.material as Material | Material[]].flat()) material.dispose();
  });
  return root;
}

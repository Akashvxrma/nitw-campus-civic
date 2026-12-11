// Minimal glTF 2.0 binary (GLB) writer: one node + one indexed primitive per part, PBR materials.
// Spec: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#binary-gltf-layout

import { Buffer } from 'node:buffer';

const FLOAT = 5126;
const UINT = 5125;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;

/** glTF base colours are linear; design colours are sRGB hex. */
function linear(hex) {
  return [0, 2, 4].map((i) => {
    const c = Number.parseInt(hex.slice(1 + i, 3 + i), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

function bounds(positions) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], positions[i + a]);
      max[a] = Math.max(max[a], positions[i + a]);
    }
  }
  return { min, max };
}

/**
 * @param {string} name
 * @param {{ name: string, positions: number[], normals: number[], indices: number[], material: { color: string, metallic: number, roughness: number } }[]} parts
 * @returns {Buffer}
 */
export function writeGlb(name, parts) {
  const chunks = [];
  let offset = 0;
  const json = {
    asset: { version: '2.0', generator: 'nitw-civic generate-landmark-glbs' },
    scene: 0,
    scenes: [{ name, nodes: [0] }],
    nodes: [{ name, children: parts.map((_, i) => i + 1) }],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
  };
  const view = (typed, target) => {
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    chunks.push(bytes);
    offset += bytes.length; // Float32/Uint32 data keeps every view 4-byte aligned.
    return json.bufferViews.length - 1;
  };
  parts.forEach((part, i) => {
    const positions = new Float32Array(part.positions);
    const accessor = (typed, type, target, extra = {}) => {
      json.accessors.push({ bufferView: view(typed, target), componentType: typed instanceof Float32Array ? FLOAT : UINT, count: typed.length / (type === 'VEC3' ? 3 : 1), type, ...extra });
      return json.accessors.length - 1;
    };
    const position = accessor(positions, 'VEC3', ARRAY_BUFFER, bounds(positions));
    const normal = accessor(new Float32Array(part.normals), 'VEC3', ARRAY_BUFFER);
    const indices = accessor(new Uint32Array(part.indices), 'SCALAR', ELEMENT_ARRAY_BUFFER);
    json.materials.push({
      name: `${part.name}-material`,
      pbrMetallicRoughness: { baseColorFactor: [...linear(part.material.color), 1], metallicFactor: part.material.metallic, roughnessFactor: part.material.roughness },
    });
    json.meshes.push({ name: part.name, primitives: [{ attributes: { POSITION: position, NORMAL: normal }, indices, material: i }] });
    json.nodes.push({ name: part.name, mesh: i });
  });
  const bin = Buffer.concat(chunks);
  json.buffers.push({ byteLength: bin.length });
  const pad = (buffer, fill) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)]);
  const jsonChunk = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const binChunk = pad(bin, 0);
  const header = (length, type) => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(length, 0);
    b.writeUInt32LE(type, 4);
    return b;
  };
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); // 'glTF'
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(total, 8);
  return Buffer.concat([head, header(jsonChunk.length, 0x4e4f534a), jsonChunk, header(binChunk.length, 0x004e4942), binChunk]);
}

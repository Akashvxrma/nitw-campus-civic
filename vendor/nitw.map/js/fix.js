import { metres } from './geo.js';

const MOVE_MS = 2.5;

export function blend(prev, next) {
  if (!prev) return next;
  const dt = Math.max(0, (next.t - prev.t) / 1000);
  const spread = prev.acc + MOVE_MS * dt;
  if (metres(prev.coord, next.coord) > 3 * (spread + next.acc)) return next;
  const k = spread ** 2 / (spread ** 2 + next.acc ** 2);
  return {
    coord: [prev.coord[0] + k * (next.coord[0] - prev.coord[0]),
            prev.coord[1] + k * (next.coord[1] - prev.coord[1])],
    acc: Math.sqrt((spread ** 2 * next.acc ** 2) / (spread ** 2 + next.acc ** 2)),
    t: next.t
  };
}

export function circle(center, radius, steps = 48) {
  const dx = radius / (111320 * Math.cos(center[1] * Math.PI / 180));
  const dy = radius / 110540;
  const ring = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([center[0] + dx * Math.cos(a), center[1] + dy * Math.sin(a)]);
  }
  ring.push(ring[0]);
  return ring;
}

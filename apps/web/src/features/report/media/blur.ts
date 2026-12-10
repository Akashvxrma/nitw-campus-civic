// Pixelation, not ctx.filter (missing in Safari). Destructive on purpose: the sharp pixels are gone.
import { context2d, createCanvas, type CreateCanvas } from './sanitize';

export type Box = { x: number; y: number; width: number; height: number };

export function pixelate(canvas: HTMLCanvasElement, box: Box, blocks: number, create: CreateCanvas = createCanvas) {
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));
  const width = Math.min(canvas.width, Math.ceil(box.x + box.width)) - x;
  const height = Math.min(canvas.height, Math.ceil(box.y + box.height)) - y;
  if (width <= 0 || height <= 0) return;
  const block = Math.max(width, height) / blocks;
  const tiny = create(Math.max(1, Math.round(width / block)), Math.max(1, Math.round(height / block)));
  context2d(tiny).drawImage(canvas, x, y, width, height, 0, 0, tiny.width, tiny.height);
  const context = context2d(canvas);
  context.imageSmoothingEnabled = false;
  context.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, width, height);
  context.imageSmoothingEnabled = true;
}

/** Detector boxes hug the features; widen them to cover the whole head. */
export function blurFace(canvas: HTMLCanvasElement, face: Box, create?: CreateCanvas) {
  const grow = 0.25;
  const box = { x: face.x - face.width * grow, y: face.y - face.height * grow, width: face.width * (1 + 2 * grow), height: face.height * (1 + 2 * grow) };
  pixelate(canvas, box, 6, create);
}

/** One dab of the manual brush, centred on the touch point; `share` is its width against the long edge. */
export function brushDab(canvas: HTMLCanvasElement, x: number, y: number, create?: CreateCanvas, share = 0.09) {
  const size = Math.max(canvas.width, canvas.height) * share;
  pixelate(canvas, { x: x - size / 2, y: y - size / 2, width: size, height: size }, 2, create);
}

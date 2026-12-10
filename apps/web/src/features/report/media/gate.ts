// Canvas side of the shared brightness and sharpness gates.
import { frameStats, GATE_WIDTH } from '@nitw/shared';
import { context2d, createCanvas, fitWithin } from './sanitize';

export function scaled(source: HTMLCanvasElement, max: number): HTMLCanvasElement {
  const { width, height } = fitWithin(source.width, source.height, max);
  const canvas = createCanvas(width, height);
  context2d(canvas).drawImage(source, 0, 0, width, height);
  return canvas;
}

export function statsOf(source: HTMLCanvasElement) {
  const small = scaled(source, GATE_WIDTH);
  return frameStats(context2d(small).getImageData(0, 0, small.width, small.height).data, small.width, small.height);
}

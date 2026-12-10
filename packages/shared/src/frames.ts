// Brightness and sharpness gates over raw RGBA pixels (canvas ImageData). Pure, so Node tests can run them.

export type FrameStats = { brightness: number; contrast: number; sharpness: number };

/** FR-19 gate: sharpness is the variance of a 3x3 Laplacian, measured on a frame scaled to GATE_WIDTH. */
export const FRAME_GATE = { minSharpness: 90, minBrightness: 35, maxBrightness: 230 } as const;
export const GATE_WIDTH = 320;
/** FR-17: below this brightness or luminance spread a photo is not worth sending to a model. */
export const AI_LIGHT_GATE = { minBrightness: 35, minContrast: 12 } as const;
export const TOO_DARK_MESSAGE = 'Image too dark for AI assist — please select category manually';

export function frameStats(rgba: ArrayLike<number>, width: number, height: number): FrameStats {
  const grey = new Float64Array(width * height);
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < grey.length; i++) {
    const value = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
    grey[i] = value;
    sum += value;
    squares += value * value;
  }
  const brightness = sum / grey.length;
  let edgeSum = 0;
  let edgeSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const edge = grey[i - width]! + grey[i + width]! + grey[i - 1]! + grey[i + 1]! - 4 * grey[i]!;
      edgeSum += edge;
      edgeSquares += edge * edge;
      count++;
    }
  }
  const sharpness = count ? edgeSquares / count - (edgeSum / count) ** 2 : 0;
  return { brightness, contrast: Math.sqrt(Math.max(0, squares / grey.length - brightness ** 2)), sharpness };
}

export function frameProblem({ brightness, sharpness }: FrameStats): 'dark' | 'bright' | 'blurry' | null {
  if (brightness < FRAME_GATE.minBrightness) return 'dark';
  if (brightness > FRAME_GATE.maxBrightness) return 'bright';
  return sharpness < FRAME_GATE.minSharpness ? 'blurry' : null;
}

export const tooDarkForAi = ({ brightness, contrast }: FrameStats) =>
  brightness < AI_LIGHT_GATE.minBrightness || contrast < AI_LIGHT_GATE.minContrast;

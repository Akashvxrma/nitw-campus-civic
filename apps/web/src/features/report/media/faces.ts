// BlazeFace, loaded only when the report media step opens. Anything slow or broken means "blur by hand".
import type { Box } from './blur';
import { context2d, createCanvas, type CreateCanvas } from './sanitize';

export const DEADLINE_MS = 2500;
const WASM_PATH = '/mediapipe/wasm';
const MODEL_PATH = '/models/blaze_face_short_range.tflite';

export type Detector = {
  detect(image: HTMLCanvasElement): { detections: { boundingBox?: { originX: number; originY: number; width: number; height: number } }[] };
};
export type FaceResult = { boxes: Box[]; complete: boolean };

let loading: Promise<Detector> | null = null;

export function loadDetector(): Promise<Detector> {
  loading ??= (async () => {
    const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks(WASM_PATH);
    return FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL_PATH }, runningMode: 'IMAGE' });
  })().catch((error: unknown) => {
    loading = null; // a failed (offline) load may succeed next time
    throw error;
  });
  return loading;
}

/** The short-range model misses small faces, so scan the whole photo and four overlapping quarters. */
export function tiles(width: number, height: number): Box[] {
  const whole = { x: 0, y: 0, width, height };
  if (Math.max(width, height) < 640) return [whole];
  const [w, h] = [Math.round(width * 0.55), Math.round(height * 0.55)];
  return [whole, ...[0, width - w].flatMap((x) => [0, height - h].map((y) => ({ x, y, width: w, height: h })))];
}

type Options = { load?: () => Promise<Detector>; create?: CreateCanvas; now?: () => number };

export async function findFaces(photo: HTMLCanvasElement, { load = loadDetector, create = createCanvas, now = () => performance.now() }: Options = {}): Promise<FaceResult> {
  const started = now();
  const boxes: Box[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), DEADLINE_MS)));
    const detector = await Promise.race([load(), timeout]);
    if (!detector) return { boxes, complete: false };
    for (const tile of tiles(photo.width, photo.height)) {
      // Inference blocks the thread, so the budget is checked between tiles.
      if (now() - started > DEADLINE_MS) return { boxes, complete: false };
      const part = create(tile.width, tile.height);
      context2d(part).drawImage(photo, tile.x, tile.y, tile.width, tile.height, 0, 0, tile.width, tile.height);
      for (const { boundingBox: b } of detector.detect(part).detections) {
        if (b) boxes.push({ x: tile.x + b.originX, y: tile.y + b.originY, width: b.width, height: b.height });
      }
    }
    return { boxes, complete: true };
  } catch {
    // Not an error to report: the caller shows the manual blur tool.
    return { boxes, complete: false };
  } finally {
    clearTimeout(timer);
  }
}

// QR decoding: the browser's BarcodeDetector where it reads QR (Chrome, Android), else jsQR, loaded on demand.
type Detected = { rawValue: string };
type Detector = { detect(source: CanvasImageSource | ImageBitmap): Promise<Detected[]> };
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

/** Big frames slow jsQR without helping: QR stickers fill much of the view. */
const MAX_SIDE = 800;

let native: Promise<Detector | null> | undefined;
function nativeDetector(): Promise<Detector | null> {
  native ??= (async () => {
    const Detector = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    if (!Detector || !(await Detector.getSupportedFormats()).includes('qr_code')) return null;
    return new Detector({ formats: ['qr_code'] });
  })().catch(() => null);
  return native;
}

let scratch: HTMLCanvasElement | undefined;
async function withJsQr(source: HTMLVideoElement | ImageBitmap): Promise<string | null> {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!width || !height) return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  scratch ??= document.createElement('canvas');
  scratch.width = Math.round(width * scale);
  scratch.height = Math.round(height * scale);
  const context = scratch.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(source, 0, 0, scratch.width, scratch.height);
  const { data } = context.getImageData(0, 0, scratch.width, scratch.height);
  const { default: jsQR } = await import('jsqr');
  return jsQR(data, scratch.width, scratch.height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}

export async function decodeQr(source: HTMLVideoElement | ImageBitmap): Promise<string | null> {
  const detector = await nativeDetector();
  if (detector) {
    const [hit] = await detector.detect(source);
    if (hit) return hit.rawValue;
    // Some native detectors miss inverted or low-contrast prints; a still photo is worth a second try.
    if (source instanceof HTMLVideoElement) return null;
  }
  return withJsQr(source);
}

/** Gallery path: works with the camera blocked (FR-10 edge case). */
export async function decodeFile(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    return await decodeQr(bitmap);
  } finally {
    bitmap.close();
  }
}

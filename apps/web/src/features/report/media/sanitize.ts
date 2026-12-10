// Re-encoding through a canvas is what strips EXIF: only pixels survive.
export const MAX_DIMENSION = 1600;
export const QUALITY = 0.82;

export type CreateCanvas = (width: number, height: number) => HTMLCanvasElement;
export type Decoded = CanvasImageSource & { width: number; height: number; close?: () => void };

export const createCanvas: CreateCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
// 'from-image' applies the EXIF rotation before the tag is thrown away.
const decodeImage = (file: Blob): Promise<Decoded> => createImageBitmap(file, { imageOrientation: 'from-image' });

export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot process images');
  return context;
}

export function fitWithin(width: number, height: number, max = MAX_DIMENSION) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export async function decodeToCanvas(file: Blob, decode = decodeImage, create = createCanvas): Promise<HTMLCanvasElement> {
  const image = await decode(file);
  const { width, height } = fitWithin(image.width, image.height);
  const canvas = create(width, height);
  context2d(canvas).drawImage(image, 0, 0, width, height);
  image.close?.();
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY));

/** WebP where the browser can encode it; Safari silently returns PNG, so fall back to JPEG. */
export async function encodeImage(canvas: HTMLCanvasElement): Promise<Blob> {
  const webp = await toBlob(canvas, 'image/webp');
  if (webp?.type === 'image/webp') return webp;
  const jpeg = await toBlob(canvas, 'image/jpeg');
  if (!jpeg) throw new Error('This browser could not encode the photo');
  return jpeg;
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { blurFace } from './media/blur';
import { DEADLINE_MS, findFaces, type Detector } from './media/faces';
import { decodeToCanvas, encodeImage, fitWithin, QUALITY, type CreateCanvas } from './media/sanitize';
import { auditCaption, stampCanvas } from './media/stamp';

/** Records what is drawn; "encoding" yields only the type asked for, as a canvas yields only pixels. */
function fakeCanvas(supports = ['image/webp', 'image/jpeg']) {
  const calls: unknown[][] = [];
  const create: CreateCanvas = (width, height) => {
    const context = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) => target[key] ?? ((...args: unknown[]) => calls.push([key, ...args])),
    });
    const toBlob = (done: BlobCallback, type: string, quality: number) => {
      calls.push(['toBlob', type, quality]);
      done(new Blob(['pixels'], { type: supports.includes(type) ? type : 'image/png' }));
    };
    return { width, height, getContext: () => context, toBlob } as unknown as HTMLCanvasElement;
  };
  return { create, calls };
}

const bitmap = (width: number, height: number) => ({ width, height, close: vi.fn() }) as unknown as ImageBitmap;

afterEach(() => vi.useRealTimers());

describe('resize and EXIF strip', () => {
  it('caps the long edge at 1600 without enlarging', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('uploads only re-encoded pixels, never the original bytes', async () => {
    const { create } = fakeCanvas();
    const original = new Blob(['Exif\0\0GPSLatitude 17.98'], { type: 'image/jpeg' });
    const image = bitmap(3200, 2400);
    const canvas = await decodeToCanvas(original, async () => image, create);
    const out = await encodeImage(canvas);
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(out.type).toBe('image/webp');
    expect(await out.text()).not.toContain('GPS');
    expect(image.close).toHaveBeenCalled();
  });

  it('falls back to JPEG at 0.82 where WebP cannot be encoded', async () => {
    const { create, calls } = fakeCanvas(['image/jpeg']);
    expect((await encodeImage(create(10, 10))).type).toBe('image/jpeg');
    expect(calls.at(-1)).toEqual(['toBlob', 'image/jpeg', QUALITY]);
  });
});

describe('audit strip', () => {
  it('writes IST time, zone and place along the bottom edge', () => {
    const caption = auditCaption(new Date('2026-12-10T07:00:00Z'), 'MHOST', 'Ramaapa Hostel / C-214');
    expect(caption).toBe('10 Dec 2026, 12:30 IST · MHOST · Ramaapa Hostel / C-214');
    const { create, calls } = fakeCanvas();
    const out = stampCanvas(create(1600, 1200), caption, create);
    expect([out.width, out.height]).toEqual([1600, 1200]);
    const strip = calls.find((c) => c[0] === 'fillRect') as [string, number, number, number, number];
    expect(strip[2] + strip[4]).toBe(1200);
    expect(calls.find((c) => c[0] === 'fillText')?.[1]).toBe(caption);
  });
});

describe('face detection', () => {
  const { create } = fakeCanvas();
  const photo = create(1600, 1200);

  it('gives up after 2.5s so the manual blur tool takes over', async () => {
    vi.useFakeTimers();
    const pending = findFaces(photo, { load: () => new Promise<Detector>(() => {}), create });
    await vi.advanceTimersByTimeAsync(DEADLINE_MS + 1);
    await expect(pending).resolves.toEqual({ boxes: [], complete: false });
  });

  it('stops between tiles when inference is too slow', async () => {
    let clock = 0;
    const detect = vi.fn(() => ((clock += 2000), { detections: [] }));
    const result = await findFaces(photo, { load: async () => ({ detect }), create, now: () => clock });
    expect(result.complete).toBe(false);
    expect(detect).toHaveBeenCalledTimes(2);
  });

  it('falls back when the model cannot load (offline)', async () => {
    await expect(findFaces(photo, { load: () => Promise.reject(new Error('offline')), create })).resolves.toMatchObject({ complete: false });
  });

  it('maps tile detections back to photo coordinates and pixelates them', async () => {
    const detect = vi.fn(() => ({ detections: [{ boundingBox: { originX: 10, originY: 20, width: 40, height: 40 } }] }));
    const { boxes, complete } = await findFaces(photo, { load: async () => ({ detect }), create, now: () => 0 });
    expect(complete).toBe(true);
    expect(boxes).toHaveLength(5);
    expect(boxes.at(-1)).toEqual({ x: 1600 - 880 + 10, y: 1200 - 660 + 20, width: 40, height: 40 });
    const spy = fakeCanvas();
    blurFace(spy.create(1600, 1200), boxes[0]!, spy.create);
    expect(spy.calls.filter((c) => c[0] === 'drawImage')).toHaveLength(2);
  });
});

// FR-08 audit strip: when and where, burned into the pixels.
import { context2d, createCanvas, type CreateCanvas } from './sanitize';

const IST = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export const auditCaption = (takenAt: Date, zone: string, place: string) => `${IST.format(takenAt)} IST · ${zone} · ${place}`;

/** Returns a stamped copy, so the location can still be changed before submitting. */
export function stampCanvas(source: HTMLCanvasElement, caption: string, create: CreateCanvas = createCanvas): HTMLCanvasElement {
  const { width, height } = source;
  const out = create(width, height);
  const context = context2d(out);
  context.drawImage(source, 0, 0);
  const size = Math.max(12, Math.round(width * 0.024));
  const strip = Math.round(size * 2);
  context.fillStyle = 'rgba(10, 13, 15, 0.82)';
  context.fillRect(0, height - strip, width, strip);
  context.fillStyle = '#f2c14e';
  context.fillRect(0, height - strip, Math.max(4, Math.round(size / 3)), strip);
  context.fillStyle = '#ffffff';
  context.font = `500 ${size}px 'Barlow SC', system-ui, sans-serif`;
  context.textBaseline = 'middle';
  context.fillText(caption, size, height - strip / 2, width - size * 1.5);
  return out;
}

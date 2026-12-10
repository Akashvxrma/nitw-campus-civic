// Shows the working (already redacted) photo; tapping or dragging pixelates it further.
import { useEffect, useRef } from 'react';
import { brushDab } from './media/blur';
import { context2d } from './media/sanitize';

export function BlurCanvas({ source, label }: { source: HTMLCanvasElement; label: string }) {
  const view = useRef<HTMLCanvasElement>(null);

  const paint = () => {
    const canvas = view.current;
    if (canvas) context2d(canvas).drawImage(source, 0, 0);
  };
  useEffect(paint);

  const dab = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    brushDab(source, ((event.clientX - box.left) / box.width) * source.width, ((event.clientY - box.top) / box.height) * source.height);
    paint();
  };

  return (
    <canvas
      ref={view}
      className="blur-canvas"
      width={source.width}
      height={source.height}
      role="img"
      aria-label={`${label}. Tap or drag to blur sensitive areas.`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dab(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && dab(e)}
    />
  );
}

// Shows the working (already redacted) photo; tapping or dragging pixelates it further.
import { Brush } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { brushDab } from './media/blur';
import { context2d } from './media/sanitize';

const BRUSHES = [['Fine', 0.05], ['Medium', 0.09], ['Wide', 0.16]] as const;

export function BlurCanvas({ source, label }: { source: HTMLCanvasElement; label: string }) {
  const view = useRef<HTMLCanvasElement>(null);
  const [share, setShare] = useState<number>(0.09);

  const paint = () => {
    const canvas = view.current;
    if (canvas) context2d(canvas).drawImage(source, 0, 0);
  };
  useEffect(paint);

  const dab = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    brushDab(source, ((event.clientX - box.left) / box.width) * source.width, ((event.clientY - box.top) / box.height) * source.height, undefined, share);
    paint();
  };

  return (
    <>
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
      <div className="brush-bar">
        <Brush size={18} aria-hidden="true" />
        <div className="segmented" role="group" aria-label={`${label} blur brush size`}>
          {BRUSHES.map(([name, value]) => (
            <button key={name} type="button" aria-pressed={share === value} onClick={() => setShare(value)}>{name}</button>
          ))}
        </div>
      </div>
    </>
  );
}

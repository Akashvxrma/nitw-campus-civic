import { useCallback, useEffect, useRef, useState } from 'react';
import { decodeQr } from './decode';

export type CameraState = 'idle' | 'starting' | 'scanning' | 'denied' | 'unavailable';
const FRAME_GAP_MS = 250;

/** Rear camera into a <video>, decoded a few times a second until a QR is read. Stops on unmount. */
export function useCamera(onCode: (text: string) => void) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(onCode);
  const [state, setState] = useState<CameraState>('idle');
  useEffect(() => {
    latest.current = onCode;
  });

  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return setState('unavailable');
    setState('starting');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (error) {
      return setState(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable');
    }
    const element = video.current;
    if (!element) return stop();
    element.srcObject = stream.current;
    await element.play().catch(() => undefined);
    setState('scanning');
    const tick = async () => {
      if (!stream.current) return;
      const text = element.readyState >= 2 ? await decodeQr(element).catch(() => null) : null;
      if (text) {
        stop();
        setState('idle');
        return latest.current(text);
      }
      timer.current = window.setTimeout(() => void tick(), FRAME_GAP_MS);
    };
    void tick();
  }, [stop]);

  useEffect(() => stop, [stop]);
  const cancel = () => {
    stop();
    setState('idle');
  };
  return { video, state, start, stop: cancel };
}

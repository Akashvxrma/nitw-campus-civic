// Camera and GPS hooks. The camera runs only while the geofence says the patroller is outdoors.
import { PATROL, speedKmh, type Fix, type PatrolBlock, type Position } from '@nitw/shared/spatial';
import { useEffect, useRef, useState } from 'react';

type Fence = (point: Position, accuracyM?: number) => PatrolBlock | null;
export type GeoState = { fix: Fix | null; kmh: number; blocked: PatrolBlock | null };

const WAITING: GeoState = { fix: null, kmh: 0, blocked: 'weak_gps' };

/** Fails closed: no fix, a vague fix or a silent GPS (typical indoors) all count as blocked. */
export function useGeofence(active: boolean, fence: Fence | null): GeoState {
  const [state, setState] = useState<GeoState>(WAITING);
  useEffect(() => {
    if (!active || !fence) return;
    let previous: Fix | null = null;
    let heard = 0;
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        heard = Date.now();
        const fix: Fix = { point: [coords.longitude, coords.latitude], at: heard, accuracyM: coords.accuracy, speedMps: coords.speed };
        const kmh = speedKmh(previous, fix);
        previous = fix;
        setState({ fix, kmh, blocked: fence(fix.point, fix.accuracyM) });
      },
      () => setState(WAITING),
      { enableHighAccuracy: true, maximumAge: 2000 },
    );
    const stale = setInterval(() => {
      if (Date.now() - heard > PATROL.staleFixMs) setState(WAITING);
    }, 2000);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(stale);
      setState(WAITING);
    };
  }, [active, fence]);
  return state;
}

/** `on` false stops the tracks, so the camera light goes out rather than frames merely being ignored. */
export function useRearCamera(on: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    const element = video.current;
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 } } })
      .then(async (opened) => {
        if (cancelled || !element) return opened.getTracks().forEach((t) => t.stop());
        stream = opened;
        element.srcObject = opened;
        setError(null);
        await element.play();
      })
      .catch(() => !cancelled && setError('The camera is unavailable. Allow camera access to patrol.'));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      if (element) element.srcObject = null;
    };
  }, [on]);

  return { video, error };
}

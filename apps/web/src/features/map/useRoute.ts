import { CAMPUS_BOUNDS, type Position } from '@nitw/shared/spatial';
import { useMemo, useState } from 'react';
import { buildGraph } from '../../vendor/graph.js';
import { findRoute } from '../../vendor/route.js';
import type { Campus } from './campus';
import { planRoute } from './plan-route';
import type { Destination } from './state';

export type Profile = 'walk' | 'cycle';
export type Origin = { kind: 'gate' } | { kind: 'locating' } | { kind: 'me'; point: Position } | { kind: 'denied' };

export const onCampus = ([lng, lat]: Position) =>
  lng >= CAMPUS_BOUNDS[0][0] && lng <= CAMPUS_BOUNDS[1][0] && lat >= CAMPUS_BOUNDS[0][1] && lat <= CAMPUS_BOUNDS[1][1];

export function useRoute(campus: Campus | undefined) {
  const [destination, setDestination] = useState<Destination | null>(null);
  const [profile, setProfile] = useState<Profile>('walk');
  const [origin, setOrigin] = useState<Origin>({ kind: 'gate' });

  const graph = useMemo(
    () => campus && buildGraph([campus.data.roads, campus.data.paths], { profile }),
    [campus, profile],
  );

  const outside = origin.kind === 'me' && !onCampus(origin.point);
  const route = useMemo(() => {
    if (!campus || !graph || !destination || outside) return null;
    const from = origin.kind === 'me' ? origin.point : campus.mainGate;
    return from ? planRoute(campus, graph, from, destination, profile, findRoute) : null;
  }, [campus, graph, destination, origin, profile, outside]);

  const locate = () => {
    setOrigin({ kind: 'locating' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setOrigin({ kind: 'me', point: [coords.longitude, coords.latitude] }),
      () => setOrigin({ kind: 'denied' }),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  return {
    destination,
    route,
    profile,
    origin,
    outside,
    setProfile,
    start: setDestination,
    clear: () => setDestination(null),
    useGate: () => setOrigin({ kind: 'gate' }),
    locate,
  };
}

export type RouteState = ReturnType<typeof useRoute>;

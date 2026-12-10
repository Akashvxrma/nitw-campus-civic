import type { Position } from '@nitw/shared/spatial';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SearchEntry } from '../../vendor/search.js';
import { describeBuilding, type Campus } from './campus';
import { useCatalog, useMapIssues } from './queries';
import type { MapSearch } from './search';
import type { Destination, Filters, Selection, ViewMode } from './state';
import { onCampus, useRoute } from './useRoute';

/** Everything the two layouts share: filters, what is selected, and where we are heading. */
export function useMapPage(campus: Campus | undefined, deepLink: MapSearch = {}) {
  // /map?zone=&category= is the drill-down from /pulse and the zone profiles.
  const [filters, setFilters] = useState<Filters>(() => ({ zone: deepLink.zone, category: deepLink.category }));
  const [mode, setMode] = useState<ViewMode>('markers');
  const [selection, setSelection] = useState<Selection>(null);
  const [focus, setFocus] = useState<Position | null>(null);
  const issues = useMapIssues(filters);
  const catalog = useCatalog();
  const route = useRoute(campus);

  const setQuery = useCallback((q: string) => setFilters((f) => ((f.q ?? '') === q ? f : { ...f, q: q || undefined })), []);

  const open = (next: Selection) => {
    setSelection(next);
    if (!next || !campus) return;
    if (next.kind === 'place') return setFocus(next.point);
    // Road and outdoor anchors have no footprint, so fall back to the report's own point.
    const report = issues.data?.features.find(({ properties: p }) =>
      next.kind === 'issue' ? p.public_id === next.publicId : p.osm_anchor === next.anchor,
    );
    const building = next.kind === 'building' ? describeBuilding(campus, next.anchor) : null;
    setFocus(building?.centroid ?? report?.geometry.coordinates ?? null);
  };

  const openPlace = (entry: SearchEntry) =>
    open(
      campus && entry.anchor && describeBuilding(campus, entry.anchor)
        ? { kind: 'building', anchor: entry.anchor }
        : { kind: 'place', name: entry.name, point: entry.coordinates },
    );

  const navigate = (destination: Destination) => {
    setSelection(null);
    route.start(destination);
  };

  // /map?to=&lng=&lat= (the issue page's Navigate): route once the campus graph exists, once per link.
  const started = useRef<string | null>(null);
  const { to, lng, lat, label } = deepLink;
  const startRoute = route.start;
  useEffect(() => {
    const key = `${to}|${lng}|${lat}`;
    if (!campus || lng === undefined || lat === undefined || !onCampus([lng, lat]) || started.current === key) return;
    started.current = key;
    startRoute({ label: label ?? 'Reported issue', point: [lng, lat], anchor: to ?? null });
  }, [campus, to, lng, lat, label, startRoute]);

  return { filters, setFilters, setQuery, mode, setMode, selection, open, openPlace, navigate, focus, issues, catalog, route };
}

import type { Position } from '@nitw/shared/spatial';
import { useCallback, useState } from 'react';
import type { SearchEntry } from '../../vendor/search.js';
import { describeBuilding, type Campus } from './campus';
import { useCatalog, useMapIssues } from './queries';
import type { Destination, Filters, Selection, ViewMode } from './state';
import { useRoute } from './useRoute';

/** Everything the two layouts share: filters, what is selected, and where we are heading. */
export function useMapPage(campus: Campus | undefined) {
  const [filters, setFilters] = useState<Filters>({});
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

  return { filters, setFilters, setQuery, mode, setMode, selection, open, openPlace, navigate, focus, issues, catalog, route };
}

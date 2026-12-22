import type { PublicIdZoneCode } from '@nitw/shared';
import { getRouteApi } from '@tanstack/react-router';
import { X } from 'lucide-react';
import { useState } from 'react';
import { useTheme } from '../../lib/theme';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { MapCanvas } from './canvas/MapCanvas';
import { supportsWebGl } from './canvas/useCampusMap';
import { ActivityFeed } from './panels/ActivityFeed';
import { BottomSheet } from './panels/BottomSheet';
import { DetailPanel } from './panels/DetailPanel';
import { FallbackList } from './panels/FallbackList';
import { FilterPanel } from './panels/FilterPanel';
import { QuickChips } from './panels/QuickChips';
import { RouteCard } from './panels/RouteCard';
import { SearchBox } from './panels/SearchBox';
import { ZoneList } from './panels/ZoneList';
import { useCampus } from './queries';
import { activeFilterCount } from './state';
import { useMapPage } from './useMapPage';

const mapRoute = getRouteApi('/map');

export function MapPage() {
  const campus = useCampus();
  const page = useMapPage(campus.data, mapRoute.useSearch());
  const { theme } = useTheme();
  const wide = useMediaQuery('(min-width: 1024px)');
  const { filters, selection, issues, route } = page;
  // The drawer's picked or hovered storey, lit gold in the 3D floor X-ray.
  const [storey, setStorey] = useState<number | null>(null);

  if (campus.error) {
    return (
      <div className="page-state" role="alert">
        <p>The campus map data did not load. Check your connection and try again.</p>
        <button type="button" className="primary" onClick={() => void campus.refetch()}>Retry</button>
      </div>
    );
  }
  if (!campus.data) return <p className="page-state" role="status">Loading campus data…</p>;

  const features = issues.data?.features ?? [];
  const counts = issues.data?.counts;
  const selectZone = (zone: PublicIdZoneCode | undefined) => page.setFilters({ ...filters, zone });
  const search = <SearchBox index={campus.data.index} query={filters.q ?? ''} onQuery={page.setQuery} onPlace={page.openPlace} />;
  const filterPanel = (
    <>
      <FilterPanel filters={filters} onChange={page.setFilters} mode={page.mode} onMode={page.setMode} />
      <ZoneList selected={filters.zone} counts={counts} assetsByZone={page.catalog.data?.assets.by_zone} onSelect={selectZone} />
    </>
  );
  const activity = (
    <ActivityFeed issues={issues.data} error={issues.error} filtered={activeFilterCount(filters) > 0}
      onRetry={() => void issues.refetch()} onReset={() => page.setFilters({})} onOpen={page.open} onNavigate={page.navigate} />
  );
  const detail = selection && (
    <DetailPanel campus={campus.data} selection={selection} issues={features} onClose={() => page.open(null)} onOpen={page.open} onNavigate={page.navigate}
      onStorey={setStorey} />
  );

  return (
    <div className="map-page">
      <h1 className="visually-hidden">Campus map</h1>
      {wide && <aside className="rail">{search}{filterPanel}</aside>}
      <div className="stage">
        {supportsWebGl() ? (
          <MapCanvas campus={campus.data} issues={features} theme={theme} mode={page.mode} zone={filters.zone}
            selectedAnchor={selection?.kind === 'building' ? selection.anchor : null} focus={page.focus} route={route} storey={storey}
            handlers={{ select: page.open, zone: (code) => selectZone(code as PublicIdZoneCode) }} />
        ) : (
          <FallbackList campus={campus.data} onSelect={(anchor) => page.open({ kind: 'building', anchor })} />
        )}
        <div className="stage-top">
          {!wide && search}
          {!wide && <QuickChips filters={filters} onChange={page.setFilters} />}
          <div className="chips">
            {counts && <span className="pill">{counts.active} active of {counts.total}</span>}
            {filters.zone && (
              <button type="button" className="pill" onClick={() => selectZone(undefined)}>
                {filters.zone}: {counts?.active_by_zone[filters.zone] ?? 0} active<X size={15} aria-hidden="true" />
              </button>
            )}
            {issues.data && !features.length && activeFilterCount(filters) > 0 && (
              <button type="button" className="pill" onClick={() => page.setFilters({})}>No matching reports. Reset filters</button>
            )}
          </div>
        </div>
        {wide && <RouteCard state={route} />}
      </div>
      {wide ? (
        <aside className="rail">{detail || activity}</aside>
      ) : (
        <BottomSheet summary={counts ? `${counts.active} active reports` : 'Campus reports'}
          detail={detail || (route.destination && <RouteCard state={route} />)} activity={activity} filters={filterPanel} />
      )}
    </div>
  );
}

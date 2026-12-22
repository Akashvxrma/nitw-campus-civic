// Theme for the small maps (report pin, issue locator). /map paints its extra layers itself, see civicLayers.paintTheme.
import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { useTheme } from '../../../lib/theme';
import { applyTheme, type Palette } from '../../../vendor/theme.js';

/** Upstream repaints buildings from its category module, which this app does not load. */
export const buildingFill = (palette: Palette): ExpressionSpecification => ['case', ['has', 'name'], palette.building, palette.buildingUnnamed];

export function useMapTheme(map: MapLibreMap | null) {
  const { theme } = useTheme();
  useEffect(() => {
    if (!map) return;
    const paint = () => {
      const fill = buildingFill(applyTheme(map, theme));
      map.setPaintProperty('buildings-fill', 'fill-color', fill);
      map.setPaintProperty('buildings-3d', 'fill-extrusion-color', fill);
    };
    // Before its style arrives a map has no layers, and applyTheme would quietly skip them all.
    if (map.getLayer('buildings-fill')) paint();
    else map.once('style.load', paint);
    return () => void map.off('style.load', paint);
  }, [map, theme]);
}

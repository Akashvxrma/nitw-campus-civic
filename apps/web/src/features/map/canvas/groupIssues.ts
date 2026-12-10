import { SEVERITIES, type MapIssues } from '@nitw/shared';
import type { Position } from '@nitw/shared/spatial';

type Issue = MapIssues['features'][number];

/** One badge per building (FR-02); issues without an anchor keep their own point. */
export function groupIssues(features: Issue[], centreOf: (anchor: string) => Position | null) {
  const groups = new Map<string, Issue[]>();
  for (const f of features) {
    const key = f.properties.osm_anchor ?? f.properties.public_id;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return {
    type: 'FeatureCollection' as const,
    features: [...groups.values()].flatMap((issues) => {
      const first = issues[0];
      if (!first) return [];
      const { osm_anchor: anchor, public_id } = first.properties;
      const rank = Math.max(...issues.map((i) => SEVERITIES.indexOf(i.properties.severity)));
      return [{
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: (anchor && centreOf(anchor)) || first.geometry.coordinates },
        properties: { anchor: anchor ?? '', public_id, count: issues.length, severity: SEVERITIES[rank] ?? 'low' },
      }];
    }),
  };
}

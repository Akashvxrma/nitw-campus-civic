import { describe, expect, it } from 'vitest';
import { ZONE_CODES } from '../constants';
import { describeAssets, zoneAt } from './assets';
import { campusData } from './campus';
import { contains, metres } from './nitw-geo.js';
import { createSpatialResolver } from './resolver';
import type { Position } from './types';

const resolver = createSpatialResolver(campusData);
const assets = describeAssets(campusData);
const asset = (anchor: string) => {
  const found = assets.get(anchor);
  if (!found) throw new Error(`No asset ${anchor}`);
  return found;
};

describe('zones.json', () => {
  it('has exactly the 7 sectors', () => {
    expect(campusData.zones.features.map((z) => z.properties.code)).toEqual([...ZONE_CODES]);
  });

  it('puts every mapped building centroid inside the perimeter in a sector', () => {
    const polygons = campusData.buildings.features.map((f) => asset(f.properties['@id']));
    const inside = polygons.filter((a) => resolver.isInsideCampus(a.centroid));
    expect(inside.filter((a) => a.zoneCode === 'CAMP')).toEqual([]);
    // These unnamed footprints sit beyond boarder.json upstream.
    expect(polygons.filter((a) => !inside.includes(a)).map((a) => a.osmAnchor).sort()).toEqual([
      'way/412380321',
      'way/412380434',
      'way/412385375',
    ]);
  });

  it('partitions the campus with no gaps or overlaps', () => {
    let wrong = 0;
    for (let lng = 79.52631; lng < 79.5376; lng += 0.00013) {
      for (let lat = 17.97801; lat < 17.9888; lat += 0.00013) {
        if (!resolver.isInsideCampus([lng, lat])) continue;
        if (campusData.zones.features.filter((z) => contains(z.geometry, [lng, lat])).length !== 1) wrong++;
      }
    }
    expect(wrong).toBe(0);
  });

  it.each([
    ['way/360995818', 'ACAD'],
    ['way/1454581920', 'ACAD'],
    ['way/297170785', 'CENT'],
    ['relation/3546876', 'CENT'],
    ['relation/5374133', 'CENT'],
    ['relation/3169451', 'MHOST'],
    ['relation/5374013', 'MHOST'],
    ['relation/3546875', 'MHOST'],
    ['way/360985070', 'OHOSP'],
    ['relation/3546874', 'OHOSP'],
    ['relation/5374011', 'LHOST'],
    ['relation/5374132', 'LHOST'],
    ['way/469538118', 'SPRT'],
    ['way/1478727728', 'SPRT'],
    ['way/360991718', 'UTIL'],
    ['way/360995823', 'UTIL'],
    ['node/4638382427', 'UTIL'],
  ])('assigns %s to %s', (anchor, zone) => {
    expect(asset(anchor).zoneCode).toBe(zone);
  });

  it('falls back to CAMP only where no sector polygon matches', () => {
    expect(zoneAt({ zones: { type: 'FeatureCollection', features: [] } }, [79.531, 17.983])).toBe('CAMP');
  });
});

describe('resolver', () => {
  it('snaps inside Ramaapa with its 10 levels', () => {
    expect(resolver.resolve(asset('relation/3169451').centroid)).toMatchObject({
      inside_campus: true,
      zone_code: 'MHOST',
      osm_anchor: 'relation/3169451',
      snap_type: 'INSIDE_BUILDING',
      building_levels: 10,
      is_abandoned: false,
    });
  });

  it.each([
    ['far away', [79.55, 17.99]],
    ['inside the bounding box but outside the fence', [79.5265, 17.9805]],
  ] satisfies [string, Position][])('blocks a point %s', (_label, point) => {
    expect(resolver.resolve(point)).toEqual({
      inside_campus: false,
      zone_code: null,
      osm_anchor: null,
      snap_type: null,
      name: null,
      building_levels: null,
      is_abandoned: false,
    });
  });

  it('snaps to a road away from every building', () => {
    expect(resolver.resolve([79.52661, 17.9848266])).toMatchObject({
      snap_type: 'ROAD',
      osm_anchor: 'way/280058228',
      zone_code: 'UTIL',
      building_levels: null,
    });
  });

  it('snaps to a building within 25 m of its outline', () => {
    const outline = asset('relation/3546874').geometry;
    if (outline.type !== 'Polygon' && outline.type !== 'MultiPolygon') throw new Error('Expected an area');
    const points = (outline.type === 'Polygon' ? outline.coordinates : outline.coordinates.flat()).flat();
    const east = points.reduce((a, b) => (b[0] > a[0] ? b : a));
    const point: Position = [east[0] + 0.0001, east[1]];
    expect(metres(east, point)).toBeLessThan(25);
    expect(resolver.resolve(point)).toMatchObject({ snap_type: 'NEAR_BUILDING', osm_anchor: 'relation/3546874' });
  });

  it('labels an unnamed building with its zone and anchor', () => {
    const unnamed = [...assets.values()].find(
      (a) => a.assetType === 'BUILDING' && !a.osmName && resolver.resolve(a.centroid).osm_anchor === a.osmAnchor,
    );
    if (!unnamed) throw new Error('Expected an unnamed building');
    expect(resolver.resolve(unnamed.centroid).name).toBe(
      `Unnamed Building (Zone: ${unnamed.zoneCode}, Anchor: ${unnamed.osmAnchor})`,
    );
  });

  it('applies display overrides without touching upstream tags', () => {
    expect(asset('way/360991753').isAbandoned).toBe(true);
    expect(asset('way/360985086').isAbandoned).toBe(true);
    expect(asset('way/412719027').overrideName).toBe("Director's Bungalow");
    expect(asset('way/412719027').osmName).toBe("Director's Bunglow");
  });
});

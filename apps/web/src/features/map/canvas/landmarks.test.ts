import type { Position } from '@nitw/shared/spatial';
import { MercatorCoordinate, type FilterSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { exclusionFilter, footprintRings, localOffset, sceneMatrix } from './landmarks';

const ORIGIN: Position = [79.5308, 17.9836];
const RAMAPPA: Position = [79.5262, 17.9862];

/** Applies a column-major 4x4 to a point, as the GPU would. */
const apply = (m: number[], [x, y, z]: number[]) => [0, 1, 2].map((r) => m[r]! * x! + m[4 + r]! * y! + m[8 + r]! * z! + m[12 + r]!);

describe('placement maths', () => {
  it('maps the scene origin to the origin in Mercator units', () => {
    const o = MercatorCoordinate.fromLngLat(ORIGIN, 0);
    const [x, y, z] = apply(sceneMatrix(ORIGIN), [0, 0, 0]);
    expect(x).toBeCloseTo(o.x, 12);
    expect(y).toBeCloseTo(o.y, 12);
    expect(z).toBe(0);
  });

  it('round-trips a landmark centroid through local metres back to MapLibre Mercator', () => {
    const expected = MercatorCoordinate.fromLngLat(RAMAPPA, 4);
    const [x, y, z] = apply(sceneMatrix(ORIGIN), localOffset(ORIGIN, RAMAPPA, 4));
    // 1e-10 Mercator units is well under a millimetre on the ground.
    expect(Math.abs(x! - expected.x)).toBeLessThan(1e-10);
    expect(Math.abs(y! - expected.y)).toBeLessThan(1e-10);
    expect(Math.abs(z! - expected.z)).toBeLessThan(1e-12);
  });

  it('keeps east, north and up positive in scene metres', () => {
    const [east, north, up] = localOffset(ORIGIN, [ORIGIN[0] + 0.001, ORIGIN[1] + 0.001], 10);
    // 0.001 deg of longitude at 18 N is about 106 m; 0.001 deg of latitude is about 111 m.
    expect(east).toBeGreaterThan(104);
    expect(east).toBeLessThan(108);
    expect(north).toBeGreaterThan(110);
    expect(north).toBeLessThan(112);
    expect(up).toBeCloseTo(10, 2);
  });

  it('turns footprints into closed-point-free local rings, courtyards included', () => {
    const ring: Position[] = [[79.53, 17.98], [79.5301, 17.98], [79.5301, 17.9801], [79.53, 17.98]];
    const rings = footprintRings({ type: 'MultiPolygon', coordinates: [[ring, ring]] }, [79.53, 17.98]);
    expect(rings).toHaveLength(2);
    expect(rings[0]).toHaveLength(3);
    expect(rings[0]![0]![0]).toBeCloseTo(0, 6);
    expect(footprintRings({ type: 'Point', coordinates: [79.53, 17.98] }, [79.53, 17.98])).toEqual([]);
  });
});

describe('exclusionFilter', () => {
  const base: FilterSpecification = ['has', 'building'];

  it('leaves the upstream filter alone when nothing is modelled', () => {
    expect(exclusionFilter(base, [])).toBe(base);
  });

  it('hides modelled buildings from buildings-3d, deduplicated and sorted', () => {
    expect(exclusionFilter(base, ['way/2', 'relation/1', 'way/2'])).toEqual([
      'all',
      ['has', 'building'],
      ['!', ['in', ['get', '@id'], ['literal', ['relation/1', 'way/2']]]],
    ]);
  });

  it('works without an upstream filter', () => {
    expect(exclusionFilter(null, ['way/1'])).toEqual(['!', ['in', ['get', '@id'], ['literal', ['way/1']]]]);
  });
});

import { LEVEL_M, type MapIssues } from '@nitw/shared';
import { metres } from '@nitw/shared/spatial';
import { describe, expect, it } from 'vitest';
import { parseMapSearch } from '../search';
import { beaconHalfM, BLOCK, floorBase, floorBeacons, floorBlocks } from './floorBlocks';

const HOSTEL: [number, number] = [79.5361, 17.9842];
const issue = (id: string, floor: number | null): MapIssues['features'][number] => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: HOSTEL },
  properties: {
    public_id: id, title: id, category: 'WASHROOM_SANITATION', status: 'Open', severity: 'high', zone_code: 'MHOST',
    osm_anchor: 'relation/3169451', location_name: 'Ramaapa Hostel', floor_level: floor, room_label: null, observation_count: 1, updated_at: 0,
  },
});

describe('FR-01 3D floor offset', () => {
  it('raises each floor-tagged report to floor_level * LEVEL_M (3.2 m)', () => {
    const { features } = floorBlocks([issue('g', 0), issue('f4', 4), issue('f9', 9)]);
    expect(features.map((f) => f.properties.base)).toEqual([0, 4, 9].map((f) => f * LEVEL_M + BLOCK.liftM));
    expect(features[1]!.properties.base).toBeCloseTo(13.2, 5);
  });

  it('keeps every block inside its own storey, so stacked floors never overlap', () => {
    const { features } = floorBlocks([issue('f4', 4), issue('f5', 5)]);
    const [four, five] = features.map((f) => f.properties);
    expect(four!.top).toBeLessThan(five!.base);
    expect(four!.top - four!.base).toBeLessThan(LEVEL_M);
    expect(floorBase(5) - floorBase(4)).toBeCloseTo(LEVEL_M, 5);
  });

  it('leaves reports without a floor on the ground pins only', () => {
    expect(floorBlocks([issue('n', null)]).features).toEqual([]);
  });

  it('draws a small square around the report point (about 2.8 m across)', () => {
    const ring = floorBlocks([issue('f2', 2)]).features[0]!.geometry.coordinates[0]!;
    expect(ring).toHaveLength(5);
    expect(metres(ring[0]!, ring[1]!)).toBeCloseTo(BLOCK.halfM * 2, 1);
    expect(metres(ring[1]!, ring[2]!)).toBeCloseTo(BLOCK.halfM * 2, 1);
  });
});

describe('/map deep link (Navigate from an issue)', () => {
  it('keeps a real point and a well-formed anchor, and drops anything else', () => {
    expect(parseMapSearch({ to: 'relation/3169451', lng: '79.5361', lat: '17.9842', label: 'Leak' })).toEqual({ to: 'relation/3169451', lng: 79.5361, lat: 17.9842, label: 'Leak' });
    expect(parseMapSearch({ to: 'javascript:alert(1)', lng: '79.5361', lat: '17.9842' }).to).toBeUndefined();
    expect(parseMapSearch({ lng: '200', lat: '0' })).toEqual({});
    expect(parseMapSearch({ lng: '', lat: '17.98' })).toEqual({});
  });
});

describe('X-ray floor beacons', () => {
  it('keeps only the X-rayed building’s floor-tagged reports within its storeys, lowest first', () => {
    const elsewhere = { ...issue('x', 2), properties: { ...issue('x', 2).properties, osm_anchor: 'way/1' } };
    const beacons = floorBeacons([issue('f9', 9), issue('g', null), issue('f4', 4), issue('f12', 12), elsewhere], 'relation/3169451', 10);
    expect(beacons.map((b) => [b.publicId, b.floor])).toEqual([['f4', 4], ['f9', 9]]);
    expect(beacons[0]!.position).toEqual(HOSTEL);
  });

  it('stays legible at campus zoom and never shrinks below the click block up close', () => {
    expect(beaconHalfM(16, HOSTEL[1]) * 2).toBeGreaterThan(BLOCK.halfM * 2 * 4);
    expect(beaconHalfM(16, HOSTEL[1])).toBeGreaterThan(beaconHalfM(17, HOSTEL[1]));
    expect(beaconHalfM(22, HOSTEL[1])).toBe(BLOCK.halfM * 1.25);
  });
});

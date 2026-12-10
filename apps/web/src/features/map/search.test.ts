import { describe, expect, it } from 'vitest';
import { parseMapSearch } from './search';

describe('/map drill-down filters', () => {
  it('keeps a known zone and category and drops anything else', () => {
    expect(parseMapSearch({ zone: 'MHOST', category: 'WATER_SUPPLY' })).toEqual({ zone: 'MHOST', category: 'WATER_SUPPLY' });
    expect(parseMapSearch({ zone: 'NOPE', category: '<script>' })).toEqual({});
    expect(parseMapSearch({ zone: 'ACAD', lng: '79.53', lat: '17.98' })).toMatchObject({ zone: 'ACAD', lng: 79.53, lat: 17.98 });
  });
});

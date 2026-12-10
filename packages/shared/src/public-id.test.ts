import { describe, expect, it } from 'vitest';
import { CATEGORIES, ISSUE_STATUSES, PUBLIC_ID_ZONE_CODES, USER_ROLES, ZONE_CODES } from './constants';
import { generatePublicId, isPublicId } from './public-id';

describe('public ID', () => {
  it('generates a valid ID for every allowed zone', () => {
    for (const zone of PUBLIC_ID_ZONE_CODES) {
      for (let i = 0; i < 200; i++) {
        const id = generatePublicId(zone);
        expect(id.startsWith(`NITW-INFRA-${zone}-`)).toBe(true);
        expect(isPublicId(id)).toBe(true);
      }
    }
  });

  it('accepts the SRS example', () => {
    expect(isPublicId('NITW-INFRA-MHOST-7K4Q9M')).toBe(true);
  });

  it.each([
    'NITW-INFRA-MHOST-7K4Q9I',
    'NITW-INFRA-MHOST-7K4Q9L',
    'NITW-INFRA-MHOST-7K4Q9O',
    'NITW-INFRA-MHOST-7K4Q9U',
    'NITW-INFRA-MHOST-7k4q9m',
    'NITW-INFRA-MHOST-7K4Q9',
    'NITW-INFRA-MHOST-7K4Q9MM',
    'NITW-INFRA-NOPE-7K4Q9M',
    'xNITW-INFRA-MHOST-7K4Q9M',
    'NITW-INFRA-MHOST-7K4Q9M\n',
  ])('rejects %j', (id) => {
    expect(isPublicId(id)).toBe(false);
  });

  it('keeps the canonical enum sizes', () => {
    expect([CATEGORIES.length, ISSUE_STATUSES.length, ZONE_CODES.length, USER_ROLES.length]).toEqual([13, 7, 7, 4]);
  });
});

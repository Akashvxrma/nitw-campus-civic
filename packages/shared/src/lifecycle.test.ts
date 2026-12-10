import { describe, expect, it } from 'vitest';
import { ISSUE_STATUSES } from './constants';
import { duplicatesQuerySchema, verifySchema } from './issue-detail-schemas';
import { canTransition, progressStage, relatedCategories, TRANSITIONS } from './lifecycle';

describe('FR-14 transition matrix', () => {
  it('covers all 7 states, never self-loops, and makes Archived terminal', () => {
    expect(Object.keys(TRANSITIONS).sort()).toEqual([...ISSUE_STATUSES].sort());
    for (const from of ISSUE_STATUSES) expect(TRANSITIONS[from]).not.toContain(from);
    expect(TRANSITIONS.Archived).toEqual([]);
  });

  it('only reopens from Resolved and never returns to Open', () => {
    for (const from of ISSUE_STATUSES) {
      expect(canTransition(from, 'Reopened')).toBe(from === 'Resolved');
      expect(canTransition(from, 'Open')).toBe(false);
    }
  });

  it('maps statuses onto the 3-stage citizen progress bar', () => {
    expect(ISSUE_STATUSES.map(progressStage)).toEqual(['reported', 'in_progress', 'in_progress', 'in_progress', 'resolved', 'reported', 'archived']);
  });
});

describe('FR-11 linked categories', () => {
  it('links water and drainage both ways, and leaves others alone', () => {
    expect(relatedCategories('WATER_SUPPLY').sort()).toEqual(['DRAINAGE_WATERLOGGING', 'WATER_SUPPLY']);
    expect(relatedCategories('DRAINAGE_WATERLOGGING').sort()).toEqual(['DRAINAGE_WATERLOGGING', 'WATER_SUPPLY']);
    expect(relatedCategories('GARBAGE_WASTE')).toEqual(['GARBAGE_WASTE']);
  });
});

describe('Part 4 schemas', () => {
  it('parses query numbers strictly, so a blank floor is not floor 0', () => {
    const base = { lng: '79.53', lat: '17.98', category: 'WIFI_NETWORK' };
    expect(duplicatesQuerySchema.parse({ ...base, floor: '3' }).floor).toBe(3);
    expect(duplicatesQuerySchema.safeParse({ ...base, floor: '' }).success).toBe(false);
    expect(duplicatesQuerySchema.safeParse({ ...base, lng: '' }).success).toBe(false);
  });

  it('requires a note to dispute a fix', () => {
    expect(verifySchema.safeParse({ verdict: 'STILL_BROKEN' }).success).toBe(false);
    expect(verifySchema.safeParse({ verdict: 'STILL_BROKEN', note: 'still leaking' }).success).toBe(true);
    expect(verifySchema.safeParse({ verdict: 'VERIFIED' }).success).toBe(true);
  });
});

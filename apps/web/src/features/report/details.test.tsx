import { createIssueSchema } from '@nitw/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DetailsStep } from './DetailsStep';
import { detailsProblem, EMPTY_FORM, type Form } from './form';
import { parseReportSearch } from './search';

const form = (patch: Partial<Form>): Form => ({ ...EMPTY_FORM, title: 'Something broke', ...patch });
const html = (patch: Partial<Form>) => renderToStaticMarkup(<DetailsStep form={form(patch)} hasMedia set={() => {}} />);

describe('details step', () => {
  it('shows emergency quick-dial only for a safety hazard', () => {
    expect(html({ category: 'SAFETY_HAZARD' })).toContain('href="tel:112"');
    expect(html({ category: 'SAFETY_HAZARD' })).toContain('NITW Security');
    expect(html({ category: 'WATER_SUPPLY' })).not.toContain('tel:');
  });

  it('holds OTHER until the details reach 15 characters, as the API does', () => {
    expect(detailsProblem(form({ category: 'OTHER', description: 'fourteen chars' }), true)).toContain('15 characters');
    expect(detailsProblem(form({ category: 'OTHER', description: 'fifteen chars!!' }), true)).toBeNull();
    const body = {
      draftId: crypto.randomUUID(), point: [79.53, 17.983], category: 'OTHER', title: 'abc', description: 'short', severity: 'low',
      isPseudonymous: false, floorLevel: null, roomLabel: '', landmarkNote: '', media: [{ storageKey: `${crypto.randomUUID()}.webp` }],
    };
    expect(createIssueSchema.safeParse(body).success).toBe(false);
  });

  it('allows no photo only for network and classroom faults', () => {
    expect(detailsProblem(form({ category: 'WIFI_NETWORK' }), false)).toBeNull();
    expect(detailsProblem(form({ category: 'WATER_SUPPLY' }), false)).toContain('needs a photo');
  });

  it('keeps only well-formed QR parameters', () => {
    expect(parseReportSearch({ anchor: 'relation/3169451', floor: '3', room: 214 })).toEqual({ anchor: 'relation/3169451', floor: 3, room: '214' });
    expect(parseReportSearch({ anchor: 'javascript:1', floor: -2 })).toEqual({ anchor: undefined, floor: undefined, room: undefined });
  });
});

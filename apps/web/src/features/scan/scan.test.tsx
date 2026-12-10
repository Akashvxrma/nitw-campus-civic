import type { IssueDetail } from '@nitw/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProgressBar, StatusStrip } from '../issue/StatusStrip';
import { scanTarget } from './target';

describe('scanTarget', () => {
  it('reads bare IDs, any-case IDs and issue links', () => {
    expect(scanTarget('NITW-INFRA-MHOST-7K4Q9M')).toEqual({ kind: 'issue', publicId: 'NITW-INFRA-MHOST-7K4Q9M' });
    expect(scanTarget('  nitw-infra-mhost-7k4q9m ')).toEqual({ kind: 'issue', publicId: 'NITW-INFRA-MHOST-7K4Q9M' });
    expect(scanTarget('https://civic.nitw.ac.in/i/NITW-INFRA-ACAD-ABC123')).toEqual({ kind: 'issue', publicId: 'NITW-INFRA-ACAD-ABC123' });
  });

  it('turns a fixed location sticker into a pre-filled /report', () => {
    expect(scanTarget('https://civic.nitw.ac.in/report?anchor=relation/3169451&floor=4&room=W-412')).toEqual({
      kind: 'report',
      search: { anchor: 'relation/3169451', floor: 4, room: 'W-412' },
    });
  });

  it('refuses anything that is not ours: other paths, schemes, bad IDs (no open redirect)', () => {
    for (const text of [
      'https://evil.example/login', 'javascript:alert(1)', 'https://civic.nitw.ac.in/i/NITW-INFRA-XXXX-ILOU00',
      'https://civic.nitw.ac.in/report?anchor=../../etc', 'NITW-INFRA-MHOST', 'hello',
    ]) {
      expect(scanTarget(text), text).toBeNull();
    }
  });
});

const issue = (patch: Partial<IssueDetail>) =>
  ({ status: 'Open', severity: 'high', category: 'WATER_SUPPLY', verifiedResolved: false, pendingPhotoProof: false, chronicReopen: false,
    escalationTier: 1, slaDueAt: null, reopenCount: 0, archiveReason: null, ...patch }) as IssueDetail;

describe('status strip and progress (NFR-05: never colour alone)', () => {
  it('pairs every state with an icon and uppercase words', () => {
    const html = renderToStaticMarkup(<StatusStrip issue={issue({ status: 'Resolved', verifiedResolved: true, chronicReopen: true, escalationTier: 3 })} />);
    expect(html).toContain('RESOLVED');
    expect(html).toContain('HIGH SEVERITY');
    expect(html).toContain('VERIFIED RESOLVED');
    expect(html).toContain('CHRONIC REOPEN · TIER 3');
  });

  it('maps 7 statuses onto 3 citizen stages', () => {
    const current = (status: IssueDetail['status']) => /aria-current="step"[^>]*>([^<]+)/.exec(renderToStaticMarkup(<ProgressBar issue={issue({ status })} />))?.[1];
    expect(current('Open')).toBe('Reported');
    expect(current('Under review')).toBe('Being fixed');
    expect(current('Resolved')).toBe('Resolved');
    expect(current('Reopened')).toBe('Reported');
    expect(renderToStaticMarkup(<ProgressBar issue={issue({ status: 'Archived', archiveReason: 'DUPLICATE' })} />)).toContain('Archived (duplicate)');
  });
});

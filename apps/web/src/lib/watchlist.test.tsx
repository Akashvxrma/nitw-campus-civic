import type { SlaProgress } from '@nitw/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SlaBadge } from '../components/SlaBadge';
import { clearWatchlist, readWatchlist, unwatch, watch } from './watchlist';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('window', {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
  });
});

describe('anonymous watchlist', () => {
  it('keeps one entry per issue, newest first, and can be cleared', () => {
    watch({ publicId: 'A', title: 'first', kind: 'reported' });
    watch({ publicId: 'B', title: 'second', kind: 'observed' });
    watch({ publicId: 'A', title: 'first again', kind: 'reported' });
    expect(readWatchlist().map((w) => w.publicId)).toEqual(['A', 'B']);
    unwatch('A');
    expect(readWatchlist().map((w) => w.publicId)).toEqual(['B']);
    clearWatchlist();
    expect(readWatchlist()).toEqual([]);
  });

  it('treats a damaged value as empty', () => {
    store.set('nitw-anon-watch', '{not json');
    expect(readWatchlist()).toEqual([]);
  });
});

describe('SLA badge (NFR-05: words, not colour alone)', () => {
  const sla: SlaProgress = { state: 'OVERDUE', elapsedHours: 91, remainingHours: -43, dueAt: 0, pausedUntil: null, closed: false, escalationTier: 2 };
  const text = (patch: Partial<SlaProgress>) => renderToStaticMarkup(<SlaBadge sla={{ ...sla, ...patch }} />);

  it('says what state the clock is in', () => {
    expect(text({})).toContain('43H OVERDUE');
    expect(text({ state: 'DUE_SOON', remainingHours: 3 })).toContain('DUE SOON · 3H LEFT');
    expect(text({ pausedUntil: Date.UTC(2026, 11, 13, 12) })).toContain('PAUSED UNTIL 13 DEC');
    expect(text({ closed: true, state: 'ON_TRACK' })).toContain('CLOSED WITHIN DEADLINE');
  });
});

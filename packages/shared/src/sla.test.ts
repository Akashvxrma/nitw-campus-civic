import { describe, expect, it } from 'vitest';
import { priorityScore, slaHours, slaProgress, type SlaInput } from './sla';

const HOUR = 3600_000;
const base: SlaInput = {
  status: 'Open', slaStartedAt: 0, slaDueAt: 48 * HOUR, slaPausedUntil: null, createdAt: 0, resolvedAt: null, updatedAt: 0, escalationTier: 1,
};

describe('FR-24 schedule', () => {
  it('follows severity, with safety hazards always urgent and civil wear slow', () => {
    expect(slaHours('WATER_SUPPLY', 'high')).toEqual({ ack: 2, resolve: 24 });
    expect(slaHours('SAFETY_HAZARD', 'low').resolve).toBe(24);
    expect(slaHours('WIFI_NETWORK', 'medium').resolve).toBe(48);
    expect(slaHours('OTHER', 'low').resolve).toBe(168);
    expect(slaHours('ROAD_PATHWAY', 'low').resolve).toBe(336);
  });
});

describe('progress', () => {
  it('moves from on track to due soon to overdue', () => {
    expect(slaProgress(base, 10 * HOUR)).toMatchObject({ state: 'ON_TRACK', elapsedHours: 10, remainingHours: 38 });
    expect(slaProgress(base, 36 * HOUR)?.state).toBe('DUE_SOON');
    expect(slaProgress(base, 91 * HOUR)).toMatchObject({ state: 'OVERDUE', remainingHours: -43 });
  });
  it('freezes when resolved, and while paused', () => {
    expect(slaProgress({ ...base, status: 'Resolved', resolvedAt: 5 * HOUR }, 500 * HOUR)).toMatchObject({ state: 'ON_TRACK', elapsedHours: 5, closed: true });
    const paused = { ...base, slaStartedAt: 100 * HOUR, slaDueAt: 148 * HOUR, slaPausedUntil: 110 * HOUR };
    expect(slaProgress(paused, 20 * HOUR)).toMatchObject({ pausedUntil: 110 * HOUR, elapsedHours: 10 });
  });
});

describe('FR-26 priority', () => {
  it('puts a high, corroborated, overdue issue far above a fresh low one', () => {
    const urgent = priorityScore('high', 16, slaProgress(base, 58 * HOUR));
    expect(urgent).toBe(54);
    expect(urgent).toBeGreaterThan(priorityScore('low', 1, slaProgress(base, HOUR)));
  });
});

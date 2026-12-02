import {describe, expect, it} from 'vitest';
import {retentionSummary, retentionDay} from '../src/services/learning-retention.service';

describe('V68B server calendar retention', () => {
  const row = (date: string, words = 1) => ({date, words, minutes: 1});
  const summary = (dates: string[], now: string, timezone = 'Asia/Ho_Chi_Minh') => retentionSummary(dates.map(date => row(date)), new Date(now), timezone, {unit: 'words', target: 10});
  it('uses Vietnam midnight and preserves yesterday until today ends', () => {
    expect(retentionDay(new Date('2026-12-01T17:00:00Z'), 'Asia/Ho_Chi_Minh')).toBe('2026-12-02');
    expect(summary(['2026-12-01'], '2026-12-01T16:59:59Z').streak).toMatchObject({days: 1, studiedToday: true});
    expect(summary(['2026-12-01'], '2026-12-01T17:00:00Z').streak).toMatchObject({days: 1, canExtendToday: true});
  });
  it('resets after a full missed calendar day; no freezes', () => {
    expect(summary(['2026-11-30'], '2026-12-02T05:00:00Z').streak.days).toBe(0);
    expect(summary(['2026-11-30', '2026-12-02'], '2026-12-02T05:00:00Z').streak.days).toBe(1);
  });
  it('recomputes a backfilled gap and deduplicates days', () => {
    expect(summary(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-02'], '2026-12-02T05:00:00Z').streak.days).toBe(3);
  });
  it('uses the stored timezone after travel without future activity', () => {
    expect(retentionDay(new Date('2026-12-02T01:00:00Z'), 'America/Los_Angeles')).toBe('2026-12-01');
    expect(summary(['2026-12-01', '2026-12-02'], '2026-12-02T01:00:00Z', 'America/Los_Angeles').streak.days).toBe(1);
  });
  it('starts weeks Monday and caps progress, not totals', () => {
    const result = retentionSummary([row('2026-11-29', 20), row('2026-11-30', 8), row('2026-12-02', 7)], new Date('2026-12-02T05:00:00Z'), 'Asia/Ho_Chi_Minh', {unit: 'words', target: 10});
    expect(result.weekly).toMatchObject({startDate: '2026-11-30', done: 15, ratio: 1});
  });
});

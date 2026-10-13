import { describe, expect, it } from 'vitest';
import { assignRanks, hintedPoints, scoringRules, speedBonus } from '@/lib/scoring';
import { blendOffset, estimateOffset, progress, remainingMs } from '@/lib/time';
import { DEFAULT_SETTINGS } from '@/lib/validation';

describe('scoring', () => {
  it('applies the hint penalty to the base points', () => {
    expect(hintedPoints(100, 40)).toBe(60);
    expect(hintedPoints(150, 40)).toBe(90);
    expect(hintedPoints(100, 0)).toBe(100);
  });

  it('computes the speed bonus as floor(max × remaining / duration)', () => {
    expect(speedBonus(20, 45_000, 0)).toBe(20);
    expect(speedBonus(20, 45_000, 11_250)).toBe(15);
    expect(speedBonus(20, 45_000, 44_999)).toBe(0);
    expect(speedBonus(20, 45_000, 60_000)).toBe(0);
    expect(speedBonus(0, 45_000, 0)).toBe(0);
  });

  it('breaks ties by total, then correct, then faster cumulative time, else shares the rank', () => {
    const rows = [
      { id: 'a', total: 200, correct: 2, cum_correct_ms: 9000 },
      { id: 'b', total: 200, correct: 2, cum_correct_ms: 7000 },
      { id: 'c', total: 200, correct: 3, cum_correct_ms: 20000 },
      { id: 'd', total: 300, correct: 3, cum_correct_ms: 30000 },
      { id: 'e', total: 200, correct: 2, cum_correct_ms: 9000 },
      { id: 'f', total: 0, correct: 0, cum_correct_ms: 0 },
    ];
    const ranked = assignRanks(rows).map((r) => [r.id, r.rank]);
    expect(ranked).toEqual([
      ['d', 1],
      ['c', 2],
      ['b', 3],
      ['a', 4],
      ['e', 4],
      ['f', 6],
    ]);
  });

  it('describes the rules players see', () => {
    const s = {
      ...DEFAULT_SETTINGS,
      hint_penalty_percent: 40,
      speed_bonus_enabled: true,
      speed_bonus_max: 20,
      explanation_bonus_enabled: true,
    } as never;
    expect(scoringRules(s)).toEqual([
      'Correct answer: +100',
      'Wrong or no answer: 0',
      'Correct after a hint: +60',
      'Speed bonus: up to +20, scaled by time left',
      'Explain the clue chain to the host: bonus points',
    ]);
  });
});

describe('authoritative timer maths', () => {
  const base = { status: 'open' as const, ends_at: '2026-01-01T00:00:45.000Z', remaining_ms: null, duration_ms: 45_000 };
  const t0 = Date.parse('2026-01-01T00:00:00.000Z');

  it('derives the countdown from the server deadline and the clock offset', () => {
    expect(remainingMs(base, t0, 0)).toBe(45_000);
    // Client clock runs 5 s fast → offset is −5 s; remaining is unchanged in server time.
    expect(remainingMs(base, t0 + 5_000, -5_000)).toBe(45_000);
    expect(remainingMs(base, t0 + 50_000, 0)).toBe(0);
  });

  it('freezes while paused and is zero once closed', () => {
    expect(remainingMs({ ...base, status: 'paused', remaining_ms: 12_345 }, t0 + 999_999, 0)).toBe(12_345);
    expect(remainingMs({ ...base, status: 'closed' }, t0, 0)).toBe(0);
    expect(remainingMs({ ...base, status: 'revealed' }, t0, 0)).toBe(0);
  });

  it('estimates the clock offset from the request midpoint', () => {
    // Request sent at 1000, received at 1200 (client), server said 6100 → offset 5000.
    expect(estimateOffset(new Date(6100).toISOString(), 1000, 1200)).toBe(5000);
    expect(blendOffset(null, 5000, 100)).toBe(5000);
    expect(blendOffset(5000, 5200, 100)).toBe(5100);
    expect(blendOffset(5000, 6000, 2000)).toBe(5100);
  });

  it('reports progress between 0 and 1', () => {
    expect(progress(base, 22_500)).toBe(0.5);
    expect(progress(base, 90_000)).toBe(1);
    expect(progress(base, -5)).toBe(0);
  });
});

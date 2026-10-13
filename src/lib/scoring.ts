import type { PublicSettings } from './types';

// Display helpers that explain the server's scoring rules to players. The
// server computes every point; these functions only describe the formula.

export function hintedPoints(base: number, penaltyPercent: number): number {
  return base - Math.round((base * penaltyPercent) / 100);
}

/** floor(max × remaining / duration), using the server-recorded response time. */
export function speedBonus(max: number, durationMs: number, responseMs: number): number {
  if (max <= 0 || durationMs <= 0) return 0;
  return Math.floor((max * Math.max(0, durationMs - responseMs)) / durationMs);
}

export function scoringRules(s: PublicSettings, basePoints = 100): string[] {
  const rules = [`Correct answer: +${basePoints}`, 'Wrong or no answer: 0'];
  if (s.hints_enabled) rules.push(`Correct after a hint: +${hintedPoints(basePoints, s.hint_penalty_percent)}`);
  if (s.speed_bonus_enabled) rules.push(`Speed bonus: up to +${s.speed_bonus_max}, scaled by time left`);
  if (s.explanation_bonus_enabled) rules.push('Explain the clue chain to the host: bonus points');
  return rules;
}

export type RankedRow = { total: number; correct: number; cum_correct_ms: number };

/**
 * Client-side mirror of the server's tie-break order, used only to sort rows
 * for display: total desc, correct desc, cumulative correct time asc.
 */
export function compareRows(a: RankedRow, b: RankedRow): number {
  return b.total - a.total || b.correct - a.correct || a.cum_correct_ms - b.cum_correct_ms;
}

export function assignRanks<T extends RankedRow>(rows: T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort(compareRows);
  let rank = 0;
  return sorted.map((row, i) => {
    if (i === 0 || compareRows(sorted[i - 1]!, row) !== 0) rank = i + 1;
    return { ...row, rank };
  });
}

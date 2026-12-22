import type { Results } from './types';

function cell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralize spreadsheet formula injection, then quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Results export. Contains no session tokens, user ids or other secrets. */
export function resultsCsv(results: Results): string {
  const positions = results.questions.map((q) => q.position);
  const showMovieStats = results.questions.some((q) => q.industry !== 'Rebus');
  const header = [
    'Rank',
    'Player',
    'Total score',
    'Correct',
    'Incorrect',
    'Unanswered',
    'Accuracy %',
    'Avg correct response (s)',
    'Best streak',
    'Hints used',
    'Bonus points',
    ...(showMovieStats ? ['Hollywood correct', 'Hollywood total', 'Bollywood correct', 'Bollywood total'] : []),
    ...positions.map((p) => `Q${String(p).padStart(2, '0')}`),
  ];
  const byPlayer = new Map<string, Map<number, string>>();
  for (const m of results.matrix ?? []) {
    if (!byPlayer.has(m.participant_id)) byPlayer.set(m.participant_id, new Map());
    byPlayer.get(m.participant_id)!.set(m.position, m.result);
  }
  const body = results.players.map((p) => [
    p.rank,
    p.display_name,
    p.total,
    p.correct,
    p.incorrect,
    p.unanswered,
    p.accuracy ?? 0,
    p.avg_correct_ms === null ? '' : (p.avg_correct_ms / 1000).toFixed(2),
    p.best_streak,
    p.hints_used,
    p.bonus,
    ...(showMovieStats ? [p.hollywood_correct, p.hollywood_total, p.bollywood_correct, p.bollywood_total] : []),
    ...positions.map((pos) => byPlayer.get(p.participant_id)?.get(pos) ?? 'unanswered'),
  ]);
  return toCsv([header, ...body]);
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿', text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

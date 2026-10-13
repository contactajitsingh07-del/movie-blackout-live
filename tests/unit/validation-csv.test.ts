import { describe, expect, it } from 'vitest';
import { exportQuestionSet, parseQuestionSet, questionSchema, settingsSchema, DEFAULT_SETTINGS } from '@/lib/validation';
import { resultsCsv, toCsv } from '@/lib/csv';
import type { Results } from '@/lib/types';

const valid = {
  movie_title: 'Inception',
  industry: 'Hollywood',
  difficulty: 'Hard',
  meme_format: 'Is This a Pigeon?',
  teaser: '',
  image_source: 'none',
  image_path: null,
  image_alt: '',
  clues: [{ label: '', text: 'A dream within a dream.' }],
  emoji_clue: '',
  hint: '',
  accepted_answers: ['Inception (2010)'],
  explanation: '',
  base_points: 100,
  time_limit_seconds: null,
  explanation_bonus_points: 20,
  attribution: '',
};

describe('question validation', () => {
  it('accepts a complete question and normalizes empty optionals to null', () => {
    const q = questionSchema.parse(valid);
    expect(q.hint).toBeNull();
    expect(q.clues[0]!.label).toBeUndefined();
  });

  it.each([
    ['missing title', { movie_title: '  ' }, 'movie_title'],
    ['punctuation-only title', { movie_title: '!!!' }, 'movie_title'],
    ['invalid industry', { industry: 'Tollywood' }, 'industry'],
    ['no clues', { clues: [] }, 'clues'],
    ['empty clue text', { clues: [{ text: ' ' }] }, 'clues'],
    ['seven clues', { clues: Array.from({ length: 7 }, () => ({ text: 'x' })) }, 'clues'],
    ['points too low', { base_points: 0 }, 'base_points'],
    ['timer too short', { time_limit_seconds: 5 }, 'time_limit_seconds'],
    ['remote image URL', { image_source: 'storage', image_path: 'https://evil.example/x.png', image_alt: 'x' }, 'image_path'],
    ['asset without alt', { image_source: 'asset', image_path: '/assets/memes/case-01.webp' }, 'image_alt'],
    ['empty alias', { accepted_answers: ['???'] }, 'accepted_answers'],
  ])('rejects %s', (_label, patch, field) => {
    const r = questionSchema.safeParse({ ...valid, ...patch });
    expect(r.success).toBe(false);
    expect(r.error!.issues.some((i) => i.path[0] === field)).toBe(true);
  });

  it('round-trips the JSON import/export format and reports readable errors', () => {
    const json = exportQuestionSet([questionSchema.parse(valid)]);
    const back = parseQuestionSet(json);
    expect(back.ok && back.questions[0]!.movie_title).toBe('Inception');
    expect(parseQuestionSet('{nope')).toEqual({ ok: false, errors: ['The file is not valid JSON.'] });
    const bad = parseQuestionSet(JSON.stringify({ format: 'movie-blackout-questions', version: 1, questions: [{ ...valid, industry: 'Kollywood' }] }));
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors[0]).toMatch(/^Question 1 \(industry\)/);
  });
});

describe('settings validation', () => {
  it('accepts defaults and rejects out-of-range values', () => {
    expect(settingsSchema.safeParse(DEFAULT_SETTINGS).success).toBe(true);
    expect(DEFAULT_SETTINGS.default_timer_seconds).toBe(45);
    expect(DEFAULT_SETTINGS.max_players).toBeGreaterThanOrEqual(30);
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, default_timer_seconds: 5 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, min_players: 50, max_players: 10 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, scoring: { ...DEFAULT_SETTINGS.scoring, hint_penalty_percent: 95 } }).success).toBe(false);
  });
});

describe('CSV export', () => {
  it('quotes and neutralizes spreadsheet formulas', () => {
    expect(toCsv([['a,b', 'say "hi"', '=HYPERLINK("x")', '+1', 'plain']])).toBe('"a,b","say ""hi""","\'=HYPERLINK(""x"")",\'+1,plain\r\n');
  });

  it('exports per-player stats and per-question results without internal ids', () => {
    const results: Results = {
      game: { id: 'g', title: 'T', status: 'completed', started_at: null, ended_at: null, end_reason: 'finished', question_count: 2, scored_count: 2 },
      role: 'host',
      me: null,
      players: [
        { participant_id: 'secret-uuid-1', display_name: 'Asha', total: 120, correct: 1, answered: 2, scored_rounds: 2, accuracy: 50, avg_correct_ms: 4200, cum_correct_ms: 4200, current_streak: 0, best_streak: 1, bonus: 20, hints_used: 0, rank: 1, hollywood_correct: 1, hollywood_total: 1, bollywood_correct: 0, bollywood_total: 1, incorrect: 1, unanswered: 0 },
      ],
      questions: [
        { position: 1, movie_title: 'The Matrix', industry: 'Hollywood', meme_format: 'x', explanation: null, answered: 1, correct: 1, players: 1, correct_rate: 100 },
        { position: 2, movie_title: 'Lagaan', industry: 'Bollywood', meme_format: 'y', explanation: null, answered: 1, correct: 0, players: 1, correct_rate: 0 },
      ],
      hardest: [],
      my_questions: null,
      matrix: [
        { participant_id: 'secret-uuid-1', position: 1, result: 'correct', answer: 'matrix', points: 100, hint_used: false },
        { participant_id: 'secret-uuid-1', position: 2, result: 'incorrect', answer: 'sholay', points: 0, hint_used: false },
      ],
    };
    const csv = resultsCsv(results);
    const [header, row] = csv.trim().split('\r\n');
    expect(header).toBe('Rank,Player,Total score,Correct,Incorrect,Unanswered,Accuracy %,Avg correct response (s),Best streak,Hints used,Bonus points,Hollywood correct,Hollywood total,Bollywood correct,Bollywood total,Q01,Q02');
    expect(row).toBe('1,Asha,120,1,1,0,50,4.20,1,0,20,1,1,0,1,correct,incorrect');
    expect(csv).not.toContain('secret-uuid');
  });
});

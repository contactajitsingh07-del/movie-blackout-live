import { parseCustomQuiz, QUIZ, type QuizItem } from '../content/quiz.js';
import { GameError, shuffle, type BaseState } from '../engine.js';

export type MCQ = { q: string; options: string[]; correct: number };

/** Builds shuffled multiple-choice questions from the chosen pack or custom text. */
export function buildQuestions(base: BaseState, rng: () => number, count: number): MCQ[] {
  const custom = typeof base.settings.custom === 'string' ? base.settings.custom.trim() : '';
  let pool: QuizItem[];
  if (custom) {
    pool = parseCustomQuiz(custom);
    if (pool.length === 0) throw new GameError('invalid_settings');
  } else {
    const pack = String(base.settings.pack ?? 'mixed');
    pool = pack === 'mixed' ? QUIZ : QUIZ.filter((x) => x.pack === pack);
    pool = shuffle(pool, rng);
  }
  return pool.slice(0, count).map((item) => {
    const options = shuffle([item.a, ...item.w.filter(Boolean)], rng);
    return { q: item.q, options, correct: options.indexOf(item.a) };
  });
}

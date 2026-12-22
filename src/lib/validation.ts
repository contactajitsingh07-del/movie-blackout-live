import { z } from 'zod';
import { answerKey } from './normalize';
import type { BlackoutGameId } from '@shared/deck/protocol';
import type { Industry } from './types';

// Client-side mirror of the database constraints, used for live validation in
// the editor and for JSON import. The database re-checks everything.

const trimmed = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, min === 1 ? `${label} is required` : `${label} needs at least ${min} characters`)
    .max(max, `${label} must be ${max} characters or fewer`);

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const clueSchema = z.object({
  label: z.string().trim().max(40, 'Clue labels are 40 characters max').optional().transform((v) => v || undefined),
  text: trimmed(1, 500, 'Clue text'),
});

export const industrySchema = z.enum(['Hollywood', 'Bollywood', 'Rebus'], {
  errorMap: () => ({ message: 'Choose Hollywood, Bollywood, or Rebus' }),
});
export const difficultySchema = z.enum(['Easy', 'Medium', 'Hard', 'Expert']);

const ASSET_RE = /^\/assets\/(?:memes|rebus)\/[a-z0-9-]{1,60}\.(webp|avif|png|jpg)$/;
const STORAGE_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|png|jpg)$/;

export const questionSchema = z
  .object({
    movie_title: trimmed(1, 200, 'Answer').refine((v) => answerKey(v) !== '', 'The answer needs letters or numbers'),
    industry: industrySchema,
    difficulty: difficultySchema.default('Hard'),
    meme_format: trimmed(1, 120, 'Meme format'),
    teaser: optionalText(200, 'Teaser'),
    image_source: z.enum(['asset', 'storage', 'none']),
    image_path: z.string().nullable(),
    image_alt: optionalText(400, 'Alt text'),
    image_width: z.number().int().min(1).max(8192).nullable().optional().transform((v) => v ?? null),
    image_height: z.number().int().min(1).max(8192).nullable().optional().transform((v) => v ?? null),
    clues: z.array(clueSchema).min(1, 'Add at least one clue').max(6, 'Up to six clues'),
    emoji_clue: optionalText(60, 'Emoji clue'),
    hint: optionalText(400, 'Hint'),
    accepted_answers: z
      .array(z.string().trim().min(1).max(200))
      .max(25, 'Up to 25 accepted variants')
      .refine((list) => list.every((a) => answerKey(a) !== ''), 'Each variant needs letters or numbers')
      .default([]),
    explanation: optionalText(1000, 'Explanation'),
    base_points: z.coerce.number().int().min(10, 'At least 10 points').max(1000, 'At most 1000 points'),
    time_limit_seconds: z
      .union([z.coerce.number().int().min(10, 'At least 10 seconds').max(600, 'At most 600 seconds'), z.null()])
      .optional()
      .transform((v) => v ?? null),
    explanation_bonus_points: z.coerce.number().int().min(0).max(200).default(20),
    attribution: optionalText(400, 'Attribution'),
  })
  .superRefine((q, ctx) => {
    if (q.image_source === 'none' && q.image_path) {
      ctx.addIssue({ code: 'custom', path: ['image_path'], message: 'Remove the image path or choose an image source' });
    }
    if (q.image_source === 'asset' && !ASSET_RE.test(q.image_path ?? '')) {
      ctx.addIssue({ code: 'custom', path: ['image_path'], message: 'Choose an image from the library' });
    }
    if (q.image_source === 'storage' && !STORAGE_RE.test(q.image_path ?? '')) {
      ctx.addIssue({ code: 'custom', path: ['image_path'], message: 'Upload the image again' });
    }
    if (q.image_source !== 'none' && !q.image_alt) {
      ctx.addIssue({ code: 'custom', path: ['image_alt'], message: 'Describe the image for screen readers' });
    }
  });

export type QuestionInput = z.input<typeof questionSchema>;
export type QuestionData = z.output<typeof questionSchema>;

export function questionMatchesGame(question: { industry: Industry }, gameType: BlackoutGameId) {
  return (question.industry === 'Rebus') === (gameType === 'rebus');
}

export const settingsSchema = z
  .object({
    default_timer_seconds: z.coerce.number().int().min(10, 'At least 10 seconds').max(600, 'At most 600 seconds'),
    hints_enabled: z.boolean(),
    allow_answer_change: z.boolean(),
    max_players: z.coerce.number().int().min(1).max(500, 'Up to 500 players'),
    min_players: z.coerce.number().int().min(1, 'At least 1 player'),
    late_join: z.boolean(),
    advance_mode: z.enum(['manual', 'auto']),
    auto_advance_delay_seconds: z.coerce.number().int().min(3, 'At least 3 seconds').max(120, 'At most 120 seconds'),
    reveal_mode: z.enum(['auto', 'manual']),
    scoring: z.object({
      hint_penalty_percent: z.coerce.number().int().min(0).max(90, 'At most 90%'),
      speed_bonus_enabled: z.boolean(),
      speed_bonus_max: z.coerce.number().int().min(0).max(500),
      explanation_bonus_enabled: z.boolean(),
    }),
  })
  .refine((s) => s.min_players <= s.max_players, {
    path: ['min_players'],
    message: 'Minimum players cannot exceed the maximum',
  });

export const DEFAULT_SETTINGS: z.output<typeof settingsSchema> = {
  default_timer_seconds: 45,
  hints_enabled: true,
  allow_answer_change: true,
  max_players: 30,
  min_players: 1,
  late_join: false,
  advance_mode: 'manual',
  auto_advance_delay_seconds: 12,
  reveal_mode: 'auto',
  scoring: { hint_penalty_percent: 40, speed_bonus_enabled: false, speed_bonus_max: 20, explanation_bonus_enabled: true },
};

/** Validated JSON import/export format for question sets. */
export const questionSetSchema = z.object({
  format: z.literal('movie-blackout-questions'),
  version: z.literal(1),
  questions: z.array(questionSchema).min(1).max(100),
});

export function exportQuestionSet(questions: QuestionData[]) {
  return JSON.stringify({ format: 'movie-blackout-questions', version: 1, questions }, null, 2);
}

export function parseQuestionSet(text: string): { ok: true; questions: QuestionData[] } | { ok: false; errors: string[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['The file is not valid JSON.'] };
  }
  const res = questionSetSchema.safeParse(raw);
  if (res.success) return { ok: true, questions: res.data.questions };
  return {
    ok: false,
    errors: res.error.issues.slice(0, 8).map((i) => {
      const [, idx, ...rest] = i.path;
      return typeof idx === 'number' ? `Question ${idx + 1}${rest.length ? ` (${rest.join('.')})` : ''}: ${i.message}` : i.message;
    }),
  };
}

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { questionSchema } from '@/lib/validation';
import manifest from '@/data/meme-manifest.json';

type SeedQ = Record<string, any>;
const root = resolve(__dirname, '../..');
const { questions } = JSON.parse(readFileSync(resolve(root, 'supabase/seed/questions.json'), 'utf8')) as { questions: SeedQ[] };

describe('seeded question set', () => {
  it('has 20 questions, 10 Hollywood and 10 Bollywood, all Hard with stable ids', () => {
    expect(questions).toHaveLength(20);
    expect(questions.filter((q) => q.industry === 'Hollywood')).toHaveLength(10);
    expect(questions.filter((q) => q.industry === 'Bollywood')).toHaveLength(10);
    expect(new Set(questions.map((q) => q.difficulty))).toEqual(new Set(['Hard']));
    expect(new Set(questions.map((q) => q.slug)).size).toBe(20);
    expect(questions.map((q) => q.deckOrder)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('every question passes the editor validation with three clues', () => {
    for (const q of questions) {
      const parsed = questionSchema.safeParse({
        movie_title: q.movieTitle,
        industry: q.industry,
        difficulty: q.difficulty,
        meme_format: q.memeFormat,
        teaser: q.teaser,
        image_source: q.imageSource,
        image_path: q.imagePath,
        image_alt: q.imageAlt,
        image_width: q.imageWidth,
        image_height: q.imageHeight,
        clues: q.clues,
        emoji_clue: q.emojiClue,
        hint: q.hint,
        accepted_answers: q.acceptedAnswers,
        explanation: q.explanation,
        base_points: q.basePoints,
        time_limit_seconds: q.timeLimitSeconds,
        explanation_bonus_points: q.explanationBonusPoints,
        attribution: q.attribution,
      });
      expect(parsed.success, `${q.slug}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
      expect(q.clues).toHaveLength(3);
      expect(q.hint).toBeTruthy();
      expect(q.explanation).toBeTruthy();
    }
  });

  it('has its own extracted image for every question, and no image path or alt text reveals an answer', () => {
    const paths = new Set(questions.map((q) => q.imagePath));
    expect(paths.size).toBe(20);
    for (const q of questions) {
      expect(existsSync(resolve(root, 'public', q.imagePath.slice(1)))).toBe(true);
      const m = manifest.find((x) => x.path === q.imagePath)!;
      expect(m.questionSlug).toBe(q.slug);
      const titleWords = q.movieTitle.toLowerCase().split(/\W+/).filter((w: string) => w.length > 4 && !['spider'].includes(w));
      for (const w of titleWords) {
        expect(q.imagePath.toLowerCase()).not.toContain(w);
        expect(q.imageAlt.toLowerCase()).not.toContain(w);
      }
    }
  });

  it('includes the aliases called out in the brief', () => {
    const by = (slug: string) => questions.find((q) => q.slug === slug)!;
    expect(by('B03').acceptedAnswers).toContain('Three Idiots');
    expect(by('B05').acceptedAnswers).toContain('DDLJ');
    expect(by('H01').movieTitle).toBe('The Matrix');
  });
});

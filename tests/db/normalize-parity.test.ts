import { afterAll, describe, expect, it } from 'vitest';
import { answerKey, matchAnswer, matchRebusAnswer, normalizeAnswer } from '../../src/lib/normalize';
import { closeDb, sql } from './harness';

const FIXTURES = [
  'The Matrix',
  '  the   MATRIX  ',
  'Matrix',
  'Spider-Man: Across the Spider-Verse',
  'spiderman across the spiderverse',
  'Munna Bhai M.B.B.S.',
  'munnabhai mbbs',
  "Wasn't It Fun?",
  'Dilwale Dulhania Le Jayenge!!!',
  'DDLJ',
  '3 Idiots',
  'Three  Idiots',
  'Café Société',
  'Raju & Shyam',
  '“Always has been.”',
  'Zindagi Na Milegi Dobara',
  'Hera Pheri (2000)',
  '!!!',
  '',
  'the',
  'Theatre',
  'Lagaan: Once Upon a Time in India',
  'Om   Shanti\tOm',
];

afterAll(closeDb);

describe('answer normalization parity (SQL ⇄ TypeScript)', () => {
  it('produces identical normalized forms and keys for every fixture', async () => {
    const rows = await sql<{ raw: string; norm: string; key: string }>(
      `select raw, private.normalize_answer(raw) as norm, private.answer_key(raw) as key
         from unnest($1::text[]) as raw`,
      [FIXTURES],
    );
    for (const row of rows) {
      expect({ raw: row.raw, norm: normalizeAnswer(row.raw), key: answerKey(row.raw) }).toEqual(row);
    }
  });

  it('agrees on matching against seeded titles and aliases', async () => {
    const qs = await sql<{ movie_title: string; accepted_answers: string[] }>(
      `select movie_title, accepted_answers from public.question_bank where owner_id is null`,
    );
    const attempts = ['Matrix', 'three idiots', 'ddlj', 'Shawshank', 'Across the Spider-verse', 'Inception', 'munna bhai mbbs'];
    for (const q of qs) {
      for (const a of attempts) {
        const [db] = await sql<{ m: string | null }>(`select private.match_answer($1, $2, $3) as m`, [
          a,
          q.movie_title,
          q.accepted_answers,
        ]);
        expect(matchAnswer(a, q.movie_title, q.accepted_answers)).toBe(db!.m);
      }
    }
  });

  it('agrees on article variants for rebus phrases', async () => {
    for (const [answer, title, aliases] of [
      ['think out of box', 'Think outside the box', ['Think out of the box']],
      ['  Once in BLUE moon!', 'Once in a blue moon', []],
      ['read the lines', 'Read between the lines', []],
      ['LOOK FOR EXIT', 'Look for an exit', []],
      ['a the an', 'an a the', []],
    ] as const) {
      const [db] = await sql<{ m: string | null }>('select private.match_rebus_answer($1, $2, $3) as m', [answer, title, aliases]);
      expect(matchRebusAnswer(answer, title, aliases)).toBe(db!.m);
    }
  });
});

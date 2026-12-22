import { describe, expect, it } from 'vitest';
import { answerKey, matchAnswer, matchRebusAnswer, normalizeAnswer } from '@/lib/normalize';

describe('normalizeAnswer', () => {
  it.each([
    ['  The   MATRIX  ', 'matrix'],
    ['Spider-Man: Across the Spider-Verse', 'spider man across the spider verse'],
    ['Munna Bhai M.B.B.S.', 'munna bhai mbbs'],
    ["Schindler's List", 'schindlers list'],
    ['Café Société', 'cafe societe'],
    ['Raju & Shyam', 'raju and shyam'],
    ['“Quoted”', 'quoted'],
    ['Theatre', 'theatre'],
    ['the', 'the'],
    ['!!!', ''],
  ])('%s → %s', (raw, out) => {
    expect(normalizeAnswer(raw)).toBe(out);
  });
});

describe('matchRebusAnswer', () => {
  it.each([
    ['Think out of box', 'Think outside the box', ['Think out of the box'], 'Think out of the box'],
    ['THINK OUTSIDE BOX!', 'Think outside the box', [], 'Think outside the box'],
    ['read between lines', 'Read between the lines', [], 'Read between the lines'],
    ['once in blue moon', 'Once in a blue moon', [], 'Once in a blue moon'],
    ['drop in the bucket', 'A drop in the bucket', [], 'A drop in the bucket'],
    ['open umbrella', 'Open an umbrella', [], 'Open an umbrella'],
    ['think in the box', 'Think outside the box', ['Think out of the box'], null],
    ['read the lines', 'Read between the lines', [], null],
    ['the a an', 'the an a', [], null],
    ['put sock in it', 'Put a sock in it', ['Put sock in it'], 'Put sock in it'],
  ] as const)('matches %s against %s', (answer, title, aliases, expected) => {
    expect(matchRebusAnswer(answer, title, aliases)).toBe(expected);
  });

  it('preserves exact spacing tolerance and leaves movie matching strict', () => {
    expect(matchRebusAnswer('head overheels', 'Head over heels')).toBe('Head over heels');
    expect(matchAnswer('Lord of Rings', 'Lord of the Rings')).toBeNull();
  });
});

describe('matchAnswer', () => {
  const ddlj = ['DDLJ', 'Dilwale Dulhaniya Le Jayenge'];
  it('accepts the title regardless of case, spacing, punctuation and a leading "The"', () => {
    expect(matchAnswer('matrix', 'The Matrix')).toBe('The Matrix');
    expect(matchAnswer('THE MATRIX!!', 'The Matrix')).toBe('The Matrix');
    expect(matchAnswer('spiderman across the spiderverse', 'Spider-Man: Across the Spider-Verse')).toBeTruthy();
    expect(matchAnswer('munnabhai mbbs', 'Munna Bhai M.B.B.S.')).toBeTruthy();
  });
  it('accepts explicit aliases only', () => {
    expect(matchAnswer('ddlj', 'Dilwale Dulhania Le Jayenge', ddlj)).toBe('DDLJ');
    expect(matchAnswer('Three Idiots', '3 Idiots', ['Three Idiots'])).toBe('Three Idiots');
    expect(matchAnswer('Three Idiots', '3 Idiots')).toBeNull();
  });
  it('does no fuzzy matching between different films', () => {
    expect(matchAnswer('Matrix Reloaded', 'The Matrix')).toBeNull();
    expect(matchAnswer('Phir Hera Pheri', 'Hera Pheri')).toBeNull();
    expect(matchAnswer('Bhool Bhulaiyaa 2', 'Bhool Bhulaiyaa')).toBeNull();
    expect(matchAnswer('Shawshank', 'The Shawshank Redemption')).toBeNull();
  });
  it('never matches empty input', () => {
    expect(matchAnswer('   ', 'The Matrix')).toBeNull();
    expect(matchAnswer('the', 'The Matrix')).toBeNull();
    expect(answerKey('...')).toBe('');
  });
});

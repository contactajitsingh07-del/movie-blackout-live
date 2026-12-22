// Mirror of private.normalize_answer / private.answer_key in the database.
// The server is authoritative; this copy powers the editor's "test an answer"
// preview and is kept honest by a parity test that runs both on the same
// fixtures (tests/db/normalize-parity.test.ts).

const ACCENTS_FROM = 'àáâãäåāèéêëēìíîïīòóôõöøōùúûüūýÿñç';
const ACCENTS_TO = 'aaaaaaaeeeeeiiiiiooooooouuuuuyync';
const ACCENT_MAP = new Map([...ACCENTS_FROM].map((ch, i) => [ch, ACCENTS_TO[i]!]));

export function normalizeAnswer(raw: string | null | undefined): string {
  let s = (raw ?? '').toLowerCase();
  s = [...s].map((ch) => ACCENT_MAP.get(ch) ?? ch).join('');
  s = s.replaceAll('&', ' and ');
  s = s.replace(/['’‘`".“”]/g, '');
  s = s.replace(/[^a-z0-9]+/g, ' ');
  s = s.replace(/^\s+|\s+$/g, '');
  s = s.replace(/^the /, '');
  return s;
}

export function answerKey(raw: string | null | undefined): string {
  return normalizeAnswer(raw).replaceAll(' ', '');
}

/** Returns the matching variant (title or alias), or null. */
export function matchAnswer(answer: string, title: string, aliases: readonly string[] = []): string | null {
  const key = answerKey(answer);
  if (!key) return null;
  for (const variant of [title, ...aliases]) {
    if (answerKey(variant) === key) return variant;
  }
  return null;
}

function rebusPhraseKey(raw: string): string {
  return normalizeAnswer(raw).replace(/\b(?:a|an|the)\b/g, '').replace(/ +/g, ' ').trim();
}

/** Rebus also accepts the same phrase with different or omitted articles. */
export function matchRebusAnswer(answer: string, title: string, aliases: readonly string[] = []): string | null {
  const exact = matchAnswer(answer, title, aliases);
  if (exact !== null) return exact;

  const key = rebusPhraseKey(answer);
  if (!key) return null;
  return [title, ...aliases].find((variant) => rebusPhraseKey(variant) === key) ?? null;
}

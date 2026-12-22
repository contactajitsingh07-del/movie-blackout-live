import type { CatalogGameId, DeckGameId } from './protocol.js';

// The game catalog: everything the platform needs to list, explain and set up
// a game. Settings are described declaratively so the same definition drives
// the host's setup form (browser) and validation (server).

export type SettingField =
  | { key: string; label: string; type: 'number'; min: number; max: number; step?: number; default: number; help?: string; unit?: string }
  | { key: string; label: string; type: 'boolean'; default: boolean; help?: string }
  | { key: string; label: string; type: 'select'; options: { value: string; label: string }[]; default: string; help?: string }
  | { key: string; label: string; type: 'multi'; options: { value: string; label: string }[]; default: string[]; min: number; help?: string }
  | { key: string; label: string; type: 'text'; maxLength: number; default: string; rows?: number; placeholder?: string; help?: string };

export type GameMeta = {
  id: CatalogGameId;
  name: string;
  tagline: string;
  description: string;
  howToPlay: string[];
  minPlayers: number;
  maxPlayers: number;
  minutes: string;
  /** Accent colour for the game's card and screens. */
  accent: string;
  /** Lucide icon name rendered on the card. */
  icon: string;
  category: 'Quiz' | 'Party' | 'Social' | 'Classic' | 'Creative' | 'Strategy' | 'Movies';
  teams?: boolean;
  lateJoin: boolean;
  settings: SettingField[];
};

const QUIZ_PACKS = [
  { value: 'mixed', label: 'Mixed bag (everything)' },
  { value: 'diwali', label: 'Diwali & festivals' },
  { value: 'bollywood', label: 'Bollywood & Hollywood' },
  { value: 'cricket', label: 'Cricket & sport' },
  { value: 'world', label: 'World & general knowledge' },
  { value: 'food', label: 'Food & drink' },
];

export const CATALOG: Record<CatalogGameId, GameMeta> = {
  'movie-blackout': {
    id: 'movie-blackout',
    name: 'Movie Blackout',
    tagline: 'Decode the film behind the meme',
    description: 'A meme and three layered clues hide a Hollywood or Bollywood film. Type the title before the clock runs out.',
    howToPlay: ['Read the meme and its three clues.', 'Type the movie title. You can change it until time is up.', 'The title is revealed and points land for everyone at once.'],
    minPlayers: 1,
    maxPlayers: 30,
    minutes: '20–30',
    accent: '#3fd8f2',
    icon: 'Clapperboard',
    category: 'Movies',
    lateJoin: false,
    settings: [],
  },
  'rebus': {
    id: 'rebus',
    name: 'Rebus Puzzles',
    tagline: 'Find the phrase in the picture',
    description: 'Solve 30 picture puzzles by looking at how words, letters, and drawings are arranged.',
    howToPlay: ['Look at where the words and pictures sit, how big they are, and what is repeated or missing.', 'Submit a guess to see if it’s correct. Your last answer before the deadline counts.', 'Use a hint if you get stuck. A correct answer earns fewer points after a hint.'],
    minPlayers: 1,
    maxPlayers: 30,
    minutes: '25–40',
    accent: '#ff997e',
    icon: 'Puzzle',
    category: 'Quiz',
    lateJoin: false,
    settings: [],
  },
  'fastest-finger': {
    id: 'fastest-finger',
    name: 'Fastest Finger',
    tagline: 'Right and quick beats right',
    description: 'Multiple-choice questions where speed matters. The first correct answer earns the most points; the server times every tap.',
    howToPlay: ['A question appears with four options.', 'Tap the right answer as fast as you can. One tap only.', 'Fastest correct answers score 100, 75 and 60; every other correct answer scores 40.'],
    minPlayers: 1,
    maxPlayers: 20,
    minutes: '10–15',
    accent: '#ffb547',
    icon: 'Zap',
    category: 'Quiz',
    lateJoin: true,
    settings: [
      { key: 'pack', label: 'Question pack', type: 'select', options: QUIZ_PACKS, default: 'mixed' },
      { key: 'rounds', label: 'Questions', type: 'number', min: 3, max: 40, default: 12 },
      { key: 'seconds', label: 'Seconds per question', type: 'number', min: 8, max: 60, default: 20, unit: 's' },
      { key: 'custom', label: 'Your own questions (optional)', type: 'text', maxLength: 8000, rows: 5, default: '', placeholder: 'Question | correct answer | wrong | wrong | wrong', help: 'One per line. Used instead of the pack when filled in.' },
    ],
  },
  'last-one-standing': {
    id: 'last-one-standing',
    name: 'Last One Standing',
    tagline: 'One wrong answer and you’re out',
    description: 'A survival quiz. Miss a question and you are knocked out; the last player still standing wins.',
    howToPlay: ['Everyone answers the same multiple-choice question.', 'A wrong or missing answer knocks you out (unless everyone misses it).', 'Knocked-out players keep watching. Last survivor wins.'],
    minPlayers: 2,
    maxPlayers: 20,
    minutes: '8–15',
    accent: '#ff5d6c',
    icon: 'Skull',
    category: 'Quiz',
    lateJoin: false,
    settings: [
      { key: 'pack', label: 'Question pack', type: 'select', options: QUIZ_PACKS, default: 'mixed' },
      { key: 'seconds', label: 'Seconds per question', type: 'number', min: 8, max: 45, default: 15, unit: 's' },
      { key: 'lives', label: 'Lives per player', type: 'number', min: 1, max: 3, default: 1 },
      { key: 'custom', label: 'Your own questions (optional)', type: 'text', maxLength: 8000, rows: 5, default: '', placeholder: 'Question | correct answer | wrong | wrong | wrong', help: 'One per line, roughly easiest first.' },
    ],
  },
  'two-truths': {
    id: 'two-truths',
    name: 'Two Truths and a Lie',
    tagline: 'Spot the fib',
    description: 'Everyone writes three statements about themselves, one of them false. Then the room votes on each person’s lie.',
    howToPlay: ['Write two true facts and one convincing lie about yourself.', 'Each player’s three statements come up in turn; vote for the lie.', 'Spot the lie for 100 points. Fool people for 50 points each.'],
    minPlayers: 3,
    maxPlayers: 16,
    minutes: '15–20',
    accent: '#8b6cff',
    icon: 'VenetianMask',
    category: 'Social',
    lateJoin: false,
    settings: [
      { key: 'writeSeconds', label: 'Time to write', type: 'number', min: 60, max: 300, default: 150, unit: 's' },
      { key: 'voteSeconds', label: 'Time to vote on each player', type: 'number', min: 10, max: 60, default: 25, unit: 's' },
    ],
  },
  'would-you-rather': {
    id: 'would-you-rather',
    name: 'Would You Rather',
    tagline: 'Pick a side, read the room',
    description: 'Two impossible choices. Pick one, then see where everyone landed. Siding with the majority earns points.',
    howToPlay: ['Choose between the two options.', 'See the split and who chose what.', 'Being in the majority scores 100; a perfect tie gives everyone 50.'],
    minPlayers: 2,
    maxPlayers: 30,
    minutes: '8–12',
    accent: '#3ddc97',
    icon: 'Split',
    category: 'Party',
    lateJoin: true,
    settings: [
      { key: 'rounds', label: 'Questions', type: 'number', min: 3, max: 40, default: 12 },
      { key: 'seconds', label: 'Seconds per question', type: 'number', min: 8, max: 40, default: 18, unit: 's' },
      { key: 'custom', label: 'Your own dilemmas (optional)', type: 'text', maxLength: 6000, rows: 4, default: '', placeholder: 'Option A | Option B', help: 'One per line. Used instead of the built-in set when filled in.' },
    ],
  },
  tambola: {
    id: 'tambola',
    name: 'Tambola',
    tagline: 'Housie, with automatic tickets and calls',
    description: 'Classic Tambola. Every player gets a unique ticket, the game calls numbers automatically, and claims are checked instantly.',
    howToPlay: ['You get your own 15-number ticket.', 'Numbers are called every few seconds; matches light up on your ticket.', 'Claim Early Five, a line, Four Corners or Full House the moment you have it. Wrong claims earn a strike.'],
    minPlayers: 1,
    maxPlayers: 40,
    minutes: '15–25',
    accent: '#ff8a3d',
    icon: 'Ticket',
    category: 'Classic',
    lateJoin: true,
    settings: [
      { key: 'callSeconds', label: 'Seconds between calls', type: 'number', min: 3, max: 20, default: 7, unit: 's' },
      {
        key: 'prizes',
        label: 'Prizes',
        type: 'multi',
        min: 1,
        options: [
          { value: 'earlyFive', label: 'Early Five' },
          { value: 'topLine', label: 'Top Line' },
          { value: 'middleLine', label: 'Middle Line' },
          { value: 'bottomLine', label: 'Bottom Line' },
          { value: 'corners', label: 'Four Corners' },
          { value: 'fullHouse', label: 'Full House' },
        ],
        default: ['earlyFive', 'topLine', 'middleLine', 'bottomLine', 'corners', 'fullHouse'],
      },
    ],
  },
  npat: {
    id: 'npat',
    name: 'Name Place Animal Thing',
    tagline: 'One letter, five categories, go',
    description: 'The school-days classic. A letter is drawn and everyone races to fill each category. Unique answers score the most.',
    howToPlay: ['A letter is drawn. Fill every category with a word starting with it.', 'Finish first and hit Stop: everyone else gets 10 more seconds.', 'Review together and flag bad answers. Unique answers score 10, shared 5, the only answer in a category 15.'],
    minPlayers: 2,
    maxPlayers: 16,
    minutes: '15–20',
    accent: '#f2d13f',
    icon: 'PencilLine',
    category: 'Classic',
    lateJoin: true,
    settings: [
      { key: 'rounds', label: 'Rounds (letters)', type: 'number', min: 1, max: 10, default: 4 },
      { key: 'seconds', label: 'Seconds to fill', type: 'number', min: 30, max: 180, default: 75, unit: 's' },
      { key: 'reviewSeconds', label: 'Seconds to review', type: 'number', min: 15, max: 120, default: 40, unit: 's' },
      {
        key: 'categories',
        label: 'Categories',
        type: 'multi',
        min: 3,
        options: [
          { value: 'Name', label: 'Name' },
          { value: 'Place', label: 'Place' },
          { value: 'Animal', label: 'Animal' },
          { value: 'Thing', label: 'Thing' },
          { value: 'Movie', label: 'Movie' },
          { value: 'Food', label: 'Food' },
          { value: 'Brand', label: 'Brand' },
        ],
        default: ['Name', 'Place', 'Animal', 'Thing', 'Movie'],
      },
    ],
  },
  'foodie-map': {
    id: 'foodie-map',
    name: 'Foodie Map',
    tagline: 'Which state is this dish from?',
    description: 'A dish appears; tap the state it comes from on a map of India’s states. Neighbouring guesses still earn points.',
    howToPlay: ['Read the dish and its clue.', 'Tap the state on the map. You can change your pick until time runs out.', 'The right state scores 100; the right region scores 40.'],
    minPlayers: 1,
    maxPlayers: 30,
    minutes: '8–12',
    accent: '#ff7eb6',
    icon: 'UtensilsCrossed',
    category: 'Quiz',
    lateJoin: true,
    settings: [
      { key: 'rounds', label: 'Dishes', type: 'number', min: 3, max: 30, default: 10 },
      { key: 'seconds', label: 'Seconds per dish', type: 'number', min: 10, max: 60, default: 25, unit: 's' },
    ],
  },
  'draw-guess': {
    id: 'draw-guess',
    name: 'Draw & Guess',
    tagline: 'Sketch it, guess it',
    description: 'Players take turns drawing a secret word while everyone else races to guess it in the chat.',
    howToPlay: ['When it’s your turn, pick one of three words and draw it.', 'Everyone else types guesses. Faster correct guesses score more.', 'The artist earns points for every player who guesses right.'],
    minPlayers: 2,
    maxPlayers: 16,
    minutes: '15–25',
    accent: '#5fb8ff',
    icon: 'Brush',
    category: 'Creative',
    lateJoin: true,
    settings: [
      { key: 'turns', label: 'Turns (drawers)', type: 'number', min: 2, max: 16, default: 8, help: 'Each turn a different player draws.' },
      { key: 'drawSeconds', label: 'Seconds to draw', type: 'number', min: 30, max: 150, default: 80, unit: 's' },
      { key: 'custom', label: 'Your own words (optional)', type: 'text', maxLength: 4000, rows: 3, default: '', placeholder: 'diya, rangoli, lantern', help: 'Comma or line separated. Mixed in with the built-in words.' },
    ],
  },
  mafia: {
    id: 'mafia',
    name: 'Mafia',
    tagline: 'Trust no one after dark',
    description: 'Hidden roles. The Mafia strike at night; the town debates on the call by day and votes someone out. The app narrates.',
    howToPlay: ['You secretly get a role: Mafia, Doctor, Detective or Villager.', 'At night the Mafia pick a target, the Doctor protects someone and the Detective investigates.', 'By day, talk it out on the call, then vote. The town wins when the Mafia are gone; the Mafia win when they equal the town.'],
    minPlayers: 5,
    maxPlayers: 16,
    minutes: '20–30',
    accent: '#c43d4b',
    icon: 'Moon',
    category: 'Strategy',
    lateJoin: false,
    settings: [
      { key: 'nightSeconds', label: 'Night length', type: 'number', min: 20, max: 120, default: 45, unit: 's' },
      { key: 'discussSeconds', label: 'Discussion length', type: 'number', min: 30, max: 600, default: 150, unit: 's' },
      { key: 'voteSeconds', label: 'Voting length', type: 'number', min: 15, max: 120, default: 45, unit: 's' },
      { key: 'revealRoles', label: 'Reveal roles of eliminated players', type: 'boolean', default: true },
    ],
  },
  'spy-grid': {
    id: 'spy-grid',
    name: 'Spy Grid',
    tagline: 'One-word clues, two rival teams',
    description: 'Two teams, two spymasters, 25 words. Spymasters give one-word clues so their team finds their agents without touching the assassin.',
    howToPlay: ['Players split into Red and Blue; each team has a spymaster who sees the secret key.', 'Spymasters give a one-word clue and a number. Their team votes on cards to reveal.', 'Find all your team’s words first. Reveal the assassin and you lose instantly.'],
    minPlayers: 4,
    maxPlayers: 16,
    minutes: '15–25',
    accent: '#4f7cff',
    icon: 'Grid3x3',
    category: 'Strategy',
    teams: true,
    lateJoin: true,
    settings: [
      { key: 'clueSeconds', label: 'Seconds for a clue', type: 'number', min: 30, max: 240, default: 90, unit: 's' },
      { key: 'guessSeconds', label: 'Seconds to guess', type: 'number', min: 30, max: 240, default: 120, unit: 's' },
      { key: 'custom', label: 'Your own words (optional)', type: 'text', maxLength: 4000, rows: 3, default: '', placeholder: 'At least 25 words, comma or line separated', help: 'Replaces the built-in word list when 25 or more are given.' },
    ],
  },
  'map-drop': {
    id: 'map-drop',
    name: 'Map Drop',
    tagline: 'Pin it on the world map',
    description: 'A famous place is named. Drop a pin on the world map; the closer you land, the more you score.',
    howToPlay: ['Read the place and its hint.', 'Tap the world map to drop your pin. You can move it until time runs out.', 'Up to 200 points per round, based on how close you are.'],
    minPlayers: 1,
    maxPlayers: 30,
    minutes: '8–12',
    accent: '#2ec4b6',
    icon: 'MapPin',
    category: 'Quiz',
    lateJoin: true,
    settings: [
      { key: 'rounds', label: 'Places', type: 'number', min: 3, max: 25, default: 8 },
      { key: 'seconds', label: 'Seconds per place', type: 'number', min: 10, max: 60, default: 30, unit: 's' },
      {
        key: 'region',
        label: 'Places from',
        type: 'select',
        options: [
          { value: 'mixed', label: 'India and the world' },
          { value: 'india', label: 'India only' },
          { value: 'world', label: 'World only' },
        ],
        default: 'mixed',
      },
    ],
  },
};

export const CATALOG_ORDER: CatalogGameId[] = [
  'movie-blackout',
  'rebus',
  'tambola',
  'fastest-finger',
  'draw-guess',
  'mafia',
  'spy-grid',
  'npat',
  'two-truths',
  'last-one-standing',
  'would-you-rather',
  'foodie-map',
  'map-drop',
];

export function deckMeta(id: DeckGameId): GameMeta {
  return CATALOG[id];
}

export type Settings = Record<string, number | boolean | string | string[]>;

/** Validates raw settings against a game's descriptors; unknown keys are dropped. */
export function parseSettings(fields: SettingField[], raw: unknown): { ok: true; settings: Settings } | { ok: false; field: string } {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Settings = {};
  for (const f of fields) {
    const v = input[f.key];
    if (v === undefined || v === null || v === '') {
      out[f.key] = Array.isArray(f.default) ? [...f.default] : f.default;
      continue;
    }
    switch (f.type) {
      case 'number': {
        const n = typeof v === 'number' ? v : Number(v);
        if (!Number.isFinite(n) || n < f.min || n > f.max) return { ok: false, field: f.key };
        out[f.key] = Math.round(n);
        break;
      }
      case 'boolean':
        if (typeof v !== 'boolean') return { ok: false, field: f.key };
        out[f.key] = v;
        break;
      case 'select':
        if (typeof v !== 'string' || !f.options.some((o) => o.value === v)) return { ok: false, field: f.key };
        out[f.key] = v;
        break;
      case 'multi': {
        if (!Array.isArray(v)) return { ok: false, field: f.key };
        const vals = f.options.map((o) => o.value).filter((o) => v.includes(o));
        if (vals.length < f.min) return { ok: false, field: f.key };
        out[f.key] = vals;
        break;
      }
      case 'text':
        if (typeof v !== 'string' || v.length > f.maxLength) return { ok: false, field: f.key };
        out[f.key] = v;
        break;
    }
  }
  return { ok: true, settings: out };
}

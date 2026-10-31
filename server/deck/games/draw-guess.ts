import { DRAW_WORDS, parseWordList } from '../content/party.js';
import { answerKey } from '../../../src/lib/normalize.js';
import { GameError, activePlayers, award, cleanText, int, isActive, playerName, setPhase, shuffle, type BaseState, type Ctx, type GameModule, type GameStateBase } from '../engine.js';

const CHOOSE_MS = 15000;
const REVEAL_MS = 7000;
const MAX_POINTS_PER_TURN = 24000;
const DRAWER_POINTS = 25;

export type Stroke = { c: number; w: number; p: number[] };
type FeedItem = { id: number; pid: string | null; text: string | null; kind: 'guess' | 'correct' | 'close' | 'system' };

type DG = GameStateBase & {
  phase: 'choose' | 'draw' | 'reveal';
  turn: number;
  totalTurns: number;
  order: string[];
  drawer: string;
  choices: string[];
  word: string | null;
  hintOrder: number[];
  drawStart: number;
  guessed: Record<string, number>;
  feed: FeedItem[];
  feedSeq: number;
  strokes: Stroke[];
  strokePoints: number;
  pool: string[];
};

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

function addFeed(gs: DG, item: Omit<FeedItem, 'id'>) {
  gs.feedSeq += 1;
  gs.feed.push({ ...item, id: gs.feedSeq });
  if (gs.feed.length > 40) gs.feed.splice(0, gs.feed.length - 40);
}

function nextWords(gs: DG, rng: () => number): string[] {
  if (gs.pool.length < 3) gs.pool.push(...shuffle(DRAW_WORDS, rng));
  return gs.pool.splice(0, 3);
}

function startTurn(base: BaseState, gs: DG, ctx: Ctx, turn: number) {
  if (turn >= gs.totalTurns) {
    gs.over = true;
    gs.deadline = null;
    return;
  }
  // Rotate through players who are still in the game.
  let drawer: string | null = null;
  for (let k = 0; k < gs.order.length; k++) {
    const candidate = gs.order[(turn + k) % gs.order.length]!;
    if (isActive(base, candidate)) {
      drawer = candidate;
      break;
    }
  }
  if (!drawer) {
    gs.over = true;
    gs.deadline = null;
    return;
  }
  gs.turn = turn;
  gs.drawer = drawer;
  gs.choices = nextWords(gs, ctx.rng);
  gs.word = null;
  gs.guessed = {};
  gs.strokes = [];
  gs.strokePoints = 0;
  gs.phase = 'choose';
  addFeed(gs, { pid: null, text: `${playerName(base, drawer)} is choosing a word…`, kind: 'system' });
  setPhase(gs, ctx, CHOOSE_MS);
}

function beginDraw(base: BaseState, gs: DG, ctx: Ctx, word: string) {
  gs.word = word;
  gs.phase = 'draw';
  gs.drawStart = ctx.now;
  const letters = [...word].map((ch, i) => (/\p{L}|\p{N}/u.test(ch) ? i : -1)).filter((i) => i >= 0);
  gs.hintOrder = shuffle(letters, ctx.rng);
  setPhase(gs, ctx, Number(base.settings.drawSeconds) * 1000);
}

/** Underscores with a few letters revealed as time runs out. */
export function maskWord(word: string, hintOrder: number[], fractionElapsed: number): string {
  const letterCount = hintOrder.length;
  let reveal = 0;
  if (letterCount >= 4 && fractionElapsed >= 0.5) reveal = 1;
  if (letterCount >= 6 && fractionElapsed >= 0.75) reveal = 2;
  const shown = new Set(hintOrder.slice(0, reveal));
  return [...word].map((ch, i) => (ch === ' ' ? ' ' : shown.has(i) ? ch : /\p{L}|\p{N}/u.test(ch) ? '_' : ch)).join('');
}

function validStrokes(raw: unknown): Stroke[] {
  if (!Array.isArray(raw) || raw.length > 60) throw new GameError('invalid_action');
  return raw.map((s) => {
    const st = s as Record<string, unknown>;
    const p = st.p;
    if (!Array.isArray(p) || p.length < 2 || p.length > 600 || p.length % 2 !== 0) throw new GameError('invalid_action');
    if (!p.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000)) throw new GameError('invalid_action');
    return { c: int(st.c, 0, 15), w: int(st.w, 0, 3), p: p as number[] };
  });
}

export const drawGuess: GameModule<DG> = {
  id: 'draw-guess',
  start(base, ctx) {
    const custom = parseWordList(String(base.settings.custom ?? ''));
    const pool = shuffle([...custom, ...custom, ...shuffle(DRAW_WORDS, ctx.rng)], ctx.rng);
    const order = shuffle(
      activePlayers(base).map((p) => p.id),
      ctx.rng,
    );
    const gs: DG = {
      deadline: null,
      phaseMs: null,
      phase: 'choose',
      turn: 0,
      totalTurns: Number(base.settings.turns),
      order,
      drawer: order[0]!,
      choices: [],
      word: null,
      hintOrder: [],
      drawStart: ctx.now,
      guessed: {},
      feed: [],
      feedSeq: 0,
      strokes: [],
      strokePoints: 0,
      pool: [...new Set(pool.map((w) => w))],
    };
    startTurn(base, gs, ctx, 0);
    return gs;
  },
  onJoin(_base, gs, player) {
    if (!gs.order.includes(player.id)) gs.order.push(player.id);
  },
  onRemove(_base, gs, pid, ctx) {
    if (pid === gs.drawer && gs.phase !== 'reveal') gs.deadline = ctx.now;
  },
  onResume(gs, delta) {
    gs.drawStart += delta;
  },
  act(base, gs, pid, action, ctx) {
    switch (action.type) {
      case 'choose': {
        if (gs.phase !== 'choose' || pid !== gs.drawer) throw new GameError('not_your_turn');
        beginDraw(base, gs, ctx, gs.choices[int(action.index, 0, gs.choices.length - 1)]!);
        return;
      }
      case 'strokes': {
        if (gs.phase !== 'draw' || pid !== gs.drawer) throw new GameError('not_your_turn');
        const strokes = validStrokes(action.strokes);
        for (const s of strokes) {
          if (gs.strokePoints + s.p.length > MAX_POINTS_PER_TURN) break;
          gs.strokes.push(s);
          gs.strokePoints += s.p.length;
        }
        ctx.silent = true;
        return;
      }
      case 'clear':
      case 'undo': {
        if (gs.phase !== 'draw' || pid !== gs.drawer) throw new GameError('not_your_turn');
        if (action.type === 'clear') gs.strokes = [];
        else gs.strokes.pop();
        gs.strokePoints = gs.strokes.reduce((n, s) => n + s.p.length, 0);
        return;
      }
      case 'guess': {
        if (gs.phase !== 'draw') throw new GameError('too_late');
        if (pid === gs.drawer) throw new GameError('invalid_action');
        if (gs.guessed[pid] !== undefined) throw new GameError('already_done');
        const text = cleanText(action.text, 40);
        const key = answerKey(text);
        const wordKey = answerKey(gs.word!);
        if (key === wordKey) {
          const remaining = Math.max(0, (gs.deadline ?? ctx.now) - ctx.now);
          const pts = 50 + Math.round((100 * remaining) / (gs.phaseMs ?? 1));
          gs.guessed[pid] = pts;
          award(base, pid, pts);
          award(base, gs.drawer, DRAWER_POINTS);
          addFeed(gs, { pid, text: null, kind: 'correct' });
          const guessers = activePlayers(base).filter((p) => p.id !== gs.drawer);
          if (guessers.every((p) => gs.guessed[p.id] !== undefined)) gs.deadline = ctx.now;
        } else if (wordKey.length >= 4 && levenshtein(key, wordKey) === 1) {
          addFeed(gs, { pid, text, kind: 'close' });
        } else {
          addFeed(gs, { pid, text, kind: 'guess' });
        }
        return;
      }
      default:
        throw new GameError('invalid_action');
    }
  },
  advance(base, gs, ctx) {
    if (gs.phase === 'choose') {
      if (!isActive(base, gs.drawer)) return startTurn(base, gs, ctx, gs.turn + 1);
      beginDraw(base, gs, ctx, gs.choices[0]!);
      return;
    }
    if (gs.phase === 'draw') {
      gs.phase = 'reveal';
      addFeed(gs, { pid: null, text: `The word was “${gs.word}”.`, kind: 'system' });
      setPhase(gs, ctx, REVEAL_MS);
      return;
    }
    startTurn(base, gs, ctx, gs.turn + 1);
  },
  view(base, gs, viewer, ctx) {
    const me = viewer.role === 'player' ? viewer.id : null;
    const isDrawer = me === gs.drawer;
    const elapsed = gs.phase === 'draw' && gs.phaseMs ? Math.min(1, (ctx.now - gs.drawStart) / gs.phaseMs) : 0;
    const showWord = isDrawer || gs.phase === 'reveal' || viewer.role === 'host' || (me !== null && gs.guessed[me] !== undefined);
    return {
      phase: gs.phase,
      turn: gs.turn + 1,
      totalTurns: gs.totalTurns,
      drawerId: gs.drawer,
      drawerName: playerName(base, gs.drawer),
      isDrawer,
      choices: isDrawer && gs.phase === 'choose' ? gs.choices : null,
      word: gs.word && showWord ? gs.word : null,
      mask: gs.word ? maskWord(gs.word, gs.hintOrder, elapsed) : null,
      strokes: gs.phase === 'choose' ? [] : gs.strokes,
      guessed: Object.entries(gs.guessed).map(([id, points]) => ({ id, name: playerName(base, id), points })),
      iGuessed: me ? gs.guessed[me] !== undefined : false,
      feed: gs.feed
        .filter((f) => f.kind !== 'close' || f.pid === me)
        .slice(-25)
        .map((f) => ({ ...f, name: f.pid ? playerName(base, f.pid) : null })),
    };
  },
};

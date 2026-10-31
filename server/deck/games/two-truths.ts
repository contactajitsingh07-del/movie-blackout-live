import { GameError, activePlayers, award, cleanText, int, isActive, playerName, setPhase, shuffle, type GameModule, type GameStateBase } from '../engine.js';

const REVEAL_MS = 8000;
const SPOT_POINTS = 100;
const FOOL_POINTS = 50;

type Entry = { s: [string, string, string]; lie: number };
type TT = GameStateBase & {
  phase: 'write' | 'vote' | 'reveal';
  entries: Record<string, Entry>;
  order: string[];
  idx: number;
  perm: number[];
  votes: Record<string, number>;
  last: { author: string; liePos: number; votes: Record<string, number>; fooled: number } | null;
};

function startVote(base: Parameters<GameModule<TT>['view']>[0], gs: TT, ctx: { now: number; rng: () => number }, from: number): boolean {
  for (let i = from; i < gs.order.length; i++) {
    if (!isActive(base, gs.order[i]!)) continue;
    gs.idx = i;
    gs.perm = shuffle([0, 1, 2], ctx.rng);
    gs.votes = {};
    gs.phase = 'vote';
    gs.phaseMs = Number(base.settings.voteSeconds) * 1000;
    gs.deadline = ctx.now + gs.phaseMs;
    return true;
  }
  return false;
}

const voters = (base: Parameters<GameModule<TT>['view']>[0], gs: TT) => activePlayers(base).filter((p) => p.id !== gs.order[gs.idx]);

export const twoTruths: GameModule<TT> = {
  id: 'two-truths',
  start(base, ctx) {
    const gs: TT = { deadline: null, phaseMs: null, phase: 'write', entries: {}, order: [], idx: 0, perm: [0, 1, 2], votes: {}, last: null };
    setPhase(gs, ctx, Number(base.settings.writeSeconds) * 1000);
    return gs;
  },
  act(base, gs, pid, action, ctx) {
    if (action.type === 'submit') {
      if (gs.phase !== 'write') throw new GameError('too_late');
      const raw = action.statements;
      if (!Array.isArray(raw) || raw.length !== 3) throw new GameError('invalid_text');
      const s = raw.map((x) => cleanText(x, 140, 2)) as [string, string, string];
      gs.entries[pid] = { s, lie: int(action.lie, 0, 2) };
      if (activePlayers(base).every((p) => gs.entries[p.id])) gs.deadline = ctx.now;
      return;
    }
    if (action.type === 'vote') {
      if (gs.phase !== 'vote') throw new GameError('too_late');
      if (gs.order[gs.idx] === pid) throw new GameError('invalid_action');
      gs.votes[pid] = int(action.choice, 0, 2);
      if (voters(base, gs).every((p) => gs.votes[p.id] !== undefined)) gs.deadline = ctx.now;
      return;
    }
    throw new GameError('invalid_action');
  },
  advance(base, gs, ctx) {
    if (gs.phase === 'write') {
      gs.order = shuffle(activePlayers(base).filter((p) => gs.entries[p.id]).map((p) => p.id), ctx.rng);
      if (!startVote(base, gs, ctx, 0)) {
        gs.over = true;
        gs.deadline = null;
      }
      return;
    }
    if (gs.phase === 'vote') {
      const author = gs.order[gs.idx]!;
      const liePos = gs.perm.indexOf(gs.entries[author]!.lie);
      let fooled = 0;
      for (const [voter, choice] of Object.entries(gs.votes)) {
        if (!isActive(base, voter)) continue;
        if (choice === liePos) award(base, voter, SPOT_POINTS);
        else fooled += 1;
      }
      award(base, author, fooled * FOOL_POINTS);
      gs.last = { author, liePos, votes: { ...gs.votes }, fooled };
      gs.phase = 'reveal';
      setPhase(gs, ctx, REVEAL_MS);
      return;
    }
    if (!startVote(base, gs, ctx, gs.idx + 1)) {
      gs.over = true;
      gs.deadline = null;
    }
  },
  view(base, gs, viewer) {
    const me = viewer.role === 'player' ? viewer.id : null;
    const base1 = {
      phase: gs.phase,
      submitted: activePlayers(base).filter((p) => gs.entries[p.id]).map((p) => p.id),
      mine: me && gs.entries[me] ? gs.entries[me] : null,
    };
    if (gs.phase === 'write') return { ...base1, current: null };
    const author = gs.order[gs.idx]!;
    const entry = gs.entries[author]!;
    const statements = gs.perm.map((i) => entry.s[i]!);
    const revealing = gs.phase === 'reveal' && gs.last;
    return {
      ...base1,
      current: {
        index: gs.idx + 1,
        count: gs.order.length,
        authorId: author,
        authorName: playerName(base, author),
        isMe: me === author,
        statements,
        votedCount: Object.keys(gs.votes).length,
        voterCount: voters(base, gs).length,
        myVote: me ? (gs.votes[me] ?? null) : null,
        liePos: revealing || viewer.role === 'host' ? gs.perm.indexOf(entry.lie) : null,
        tally: revealing
          ? [0, 1, 2].map((pos) => Object.entries(gs.votes).filter(([, c]) => c === pos).map(([id]) => playerName(base, id)))
          : null,
        fooled: revealing ? gs.last!.fooled : null,
      },
    };
  },
};

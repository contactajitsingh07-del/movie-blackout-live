import { SPY_WORDS, parseWordList } from '../content/party.js';
import type { Team } from '../../../shared/deck/protocol.js';
import { GameError, activePlayers, award, cleanText, int, isActive, playerName, shuffle, type BaseState, type Ctx, type GameModule, type GameStateBase } from '../engine.js';

type Card = 'red' | 'blue' | 'neutral' | 'assassin';
type SG = GameStateBase & {
  words: string[];
  key: Card[];
  revealed: boolean[];
  first: Team;
  turn: Team;
  phase: 'clue' | 'guess';
  clue: { word: string; count: number; team: Team } | null;
  guessesLeft: number;
  spymasters: Record<Team, string>;
  votes: Record<string, number | 'end'>;
  winner: Team | null;
  reason: 'words' | 'assassin' | 'idle' | null;
  /** Consecutive turns that timed out with nothing played. */
  idle?: number;
  log: { team: Team; text: string }[];
};

const other = (t: Team): Team => (t === 'red' ? 'blue' : 'red');
const teamOf = (base: BaseState, id: string) => base.players.find((p) => p.id === id)?.team;
const operatives = (base: BaseState, gs: SG, team: Team) =>
  activePlayers(base).filter((p) => p.team === team && p.id !== gs.spymasters[team]);

function remaining(gs: SG, team: Team) {
  return gs.key.filter((k, i) => k === team && !gs.revealed[i]).length;
}

function endTurn(base: BaseState, gs: SG, ctx: Ctx) {
  gs.turn = other(gs.turn);
  gs.phase = 'clue';
  gs.clue = null;
  gs.votes = {};
  gs.phaseMs = Number(base.settings.clueSeconds) * 1000;
  gs.deadline = ctx.now + gs.phaseMs;
}

/** Timed-out turns in a row (both teams idle twice) before the game is called. */
export const IDLE_TURNS = 4;

function win(base: BaseState, gs: SG, team: Team | null, reason: SG['reason']) {
  gs.winner = team;
  gs.reason = reason;
  for (const p of activePlayers(base)) award(base, p.id, team && p.team === team ? 150 : 30);
  gs.over = true;
  gs.deadline = null;
}

function log(gs: SG, team: Team, text: string) {
  gs.log.push({ team, text });
  if (gs.log.length > 30) gs.log.shift();
}

function reveal(base: BaseState, gs: SG, i: number, ctx: Ctx) {
  gs.revealed[i] = true;
  gs.votes = {};
  const card = gs.key[i]!;
  const team = gs.turn;
  log(gs, team, `${team === 'red' ? 'Red' : 'Blue'} revealed ${gs.words[i]} (${card === 'neutral' ? 'bystander' : card})`);
  if (card === 'assassin') return win(base, gs, other(team), 'assassin');
  if (remaining(gs, 'red') === 0) return win(base, gs, 'red', 'words');
  if (remaining(gs, 'blue') === 0) return win(base, gs, 'blue', 'words');
  if (card === team) {
    gs.guessesLeft -= 1;
    if (gs.guessesLeft <= 0) endTurn(base, gs, ctx);
  } else {
    endTurn(base, gs, ctx);
  }
}

function ensureSpymaster(base: BaseState, gs: SG, team: Team) {
  if (isActive(base, gs.spymasters[team])) return;
  const next = activePlayers(base).find((p) => p.team === team);
  if (next) gs.spymasters[team] = next.id;
}

export const spyGrid: GameModule<SG> = {
  id: 'spy-grid',
  start(base, ctx) {
    const ids = shuffle(
      activePlayers(base).map((p) => p.id),
      ctx.rng,
    );
    ids.forEach((id, i) => {
      const p = base.players.find((x) => x.id === id)!;
      p.team = i % 2 === 0 ? 'red' : 'blue';
    });
    const red = ids.filter((_, i) => i % 2 === 0);
    const blue = ids.filter((_, i) => i % 2 === 1);
    const custom = parseWordList(String(base.settings.custom ?? ''), 20).map((w) => w.toUpperCase());
    const pool = custom.length >= 25 ? custom : SPY_WORDS;
    const words = shuffle(pool, ctx.rng).slice(0, 25);
    const first: Team = ctx.rng() < 0.5 ? 'red' : 'blue';
    const key = shuffle<Card>(
      [...Array<Card>(9).fill(first), ...Array<Card>(8).fill(other(first)), ...Array<Card>(7).fill('neutral'), 'assassin'],
      ctx.rng,
    );
    const gs: SG = {
      deadline: null,
      phaseMs: null,
      words,
      key,
      revealed: Array(25).fill(false),
      first,
      turn: first,
      phase: 'clue',
      clue: null,
      guessesLeft: 0,
      spymasters: { red: red[0]!, blue: blue[0]! },
      votes: {},
      winner: null,
      reason: null,
      log: [],
    };
    gs.phaseMs = Number(base.settings.clueSeconds) * 1000;
    gs.deadline = ctx.now + gs.phaseMs;
    return gs;
  },
  onJoin(base, _gs, player) {
    const red = activePlayers(base).filter((p) => p.team === 'red').length;
    const blue = activePlayers(base).filter((p) => p.team === 'blue').length;
    player.team = red <= blue ? 'red' : 'blue';
  },
  onRemove(base, gs) {
    ensureSpymaster(base, gs, 'red');
    ensureSpymaster(base, gs, 'blue');
  },
  act(base, gs, pid, action, ctx) {
    const team = teamOf(base, pid);
    if (!team) throw new GameError('invalid_action');
    if (action.type === 'clue') {
      if (gs.phase !== 'clue' || team !== gs.turn || gs.spymasters[team] !== pid) throw new GameError('not_your_turn');
      const word = cleanText(action.word, 30).toUpperCase();
      if (!/^[\p{L}\p{N}'-]+$/u.test(word)) throw new GameError('invalid_text');
      if (gs.words.some((w, i) => !gs.revealed[i] && w.toUpperCase() === word)) throw new GameError('invalid_text');
      const count = int(action.count, 0, 9);
      gs.idle = 0;
      gs.clue = { word, count, team };
      gs.guessesLeft = count === 0 ? 25 : count + 1;
      gs.phase = 'guess';
      gs.votes = {};
      log(gs, team, `${team === 'red' ? 'Red' : 'Blue'} spymaster: ${word} ${count}`);
      gs.phaseMs = Number(base.settings.guessSeconds) * 1000;
      gs.deadline = ctx.now + gs.phaseMs;
      return;
    }
    if (action.type === 'vote') {
      if (gs.phase !== 'guess' || team !== gs.turn || gs.spymasters[team] === pid) throw new GameError('not_your_turn');
      const t = action.target === 'end' ? 'end' : int(action.target, 0, 24);
      if (t !== 'end' && gs.revealed[t]) throw new GameError('invalid_action');
      if (gs.votes[pid] === t) delete gs.votes[pid];
      else gs.votes[pid] = t;
      const ops = operatives(base, gs, team);
      const need = Math.floor(ops.length / 2) + 1;
      const counts = new Map<number | 'end', number>();
      for (const op of ops) {
        const v = gs.votes[op.id];
        if (v !== undefined) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      for (const [target, n] of counts) {
        if (n >= need) {
          if (target === 'end') endTurn(base, gs, ctx);
          else reveal(base, gs, target, ctx);
          return;
        }
      }
      return;
    }
    throw new GameError('invalid_action');
  },
  advance(base, gs, ctx) {
    log(gs, gs.turn, `${gs.turn === 'red' ? 'Red' : 'Blue'} ran out of time.`);
    // Only a turn with no clue at all counts as idle.
    gs.idle = gs.phase === 'clue' ? (gs.idle ?? 0) + 1 : 0;
    if (gs.idle >= IDLE_TURNS) {
      // Called off: the team with fewer words left takes it, otherwise a draw.
      const r = remaining(gs, 'red');
      const b = remaining(gs, 'blue');
      return win(base, gs, r < b ? 'red' : b < r ? 'blue' : null, 'idle');
    }
    endTurn(base, gs, ctx);
  },
  view(base, gs, viewer) {
    const me = viewer.role === 'player' ? viewer.id : null;
    const myTeam = me ? (teamOf(base, me) ?? null) : null;
    const amSpymaster = me !== null && myTeam !== null && gs.spymasters[myTeam] === me;
    const seeKey = amSpymaster || viewer.role === 'host' || gs.over;
    const votesByCard: Record<string, string[]> = {};
    for (const [voter, t] of Object.entries(gs.votes)) (votesByCard[String(t)] ??= []).push(playerName(base, voter));
    return {
      cards: gs.words.map((word, i) => ({
        word,
        revealed: gs.revealed[i],
        color: gs.revealed[i] || seeKey ? gs.key[i] : null,
        votes: votesByCard[String(i)] ?? [],
      })),
      endVotes: votesByCard.end ?? [],
      turn: gs.turn,
      phase: gs.phase,
      clue: gs.clue,
      guessesLeft: gs.clue?.count === 0 ? null : gs.guessesLeft,
      myTeam,
      amSpymaster,
      myVote: me ? (gs.votes[me] ?? null) : null,
      spymasters: { red: playerName(base, gs.spymasters.red), blue: playerName(base, gs.spymasters.blue), redId: gs.spymasters.red, blueId: gs.spymasters.blue },
      remaining: { red: remaining(gs, 'red'), blue: remaining(gs, 'blue') },
      teams: {
        red: activePlayers(base).filter((p) => p.team === 'red').map((p) => ({ id: p.id, name: p.name })),
        blue: activePlayers(base).filter((p) => p.team === 'blue').map((p) => ({ id: p.id, name: p.name })),
      },
      needVotes: Math.floor(operatives(base, gs, gs.turn).length / 2) + 1,
      winner: gs.winner,
      reason: gs.reason,
      log: gs.log.slice(-8).reverse(),
    };
  },
};

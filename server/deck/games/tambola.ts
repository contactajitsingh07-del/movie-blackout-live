import { CALLS, PRIZE_LABEL, PRIZE_POINTS, prizeComplete, ticketNumbers, type TambolaPrize, type Ticket } from '../../../shared/deck/tambola.js';
import { GameError, award, int, playerName, shuffle, type BaseState, type Ctx, type GameModule, type GameStateBase } from '../engine.js';

const FIRST_CALL_MS = 5000;
const FINAL_WAIT_MS = 20000;
const MAX_STRIKES = 3;

/**
 * Generates a valid Tambola ticket: 3 rows × 9 columns, 5 numbers per row,
 * every column used at least once, column c holding numbers from its decade
 * (1–9, 10–19, … 80–90), sorted top to bottom.
 */
export function generateTicket(rng: () => number): Ticket {
  for (let attempt = 0; attempt < 500; attempt++) {
    // How many numbers each column gets (1–3, total 15).
    const counts = Array<number>(9).fill(1);
    let extra = 6;
    while (extra > 0) {
      const c = Math.floor(rng() * 9);
      if (counts[c]! < 3) {
        counts[c]! += 1;
        extra -= 1;
      }
    }
    // Choose which rows each column fills so every row ends with exactly 5.
    const grid: boolean[][] = [Array(9).fill(false), Array(9).fill(false), Array(9).fill(false)];
    const rowTotals = [0, 0, 0];
    const order = shuffle(
      counts.map((n, c) => ({ n, c })),
      rng,
    ).sort((a, b) => b.n - a.n);
    let ok = true;
    for (const { n, c } of order) {
      const rows = [0, 1, 2]
        .filter((r) => rowTotals[r]! < 5)
        .sort((a, b) => rowTotals[a]! - rowTotals[b]! || rng() - 0.5)
        .slice(0, n);
      if (rows.length < n) {
        ok = false;
        break;
      }
      for (const r of rows) {
        grid[r]![c] = true;
        rowTotals[r]! += 1;
      }
    }
    if (!ok || rowTotals.some((t) => t !== 5)) continue;
    const ticket: Ticket = [Array(9).fill(0), Array(9).fill(0), Array(9).fill(0)];
    for (let c = 0; c < 9; c++) {
      const lo = c === 0 ? 1 : c * 10;
      const hi = c === 8 ? 90 : c * 10 + 9;
      const range = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
      const nums = shuffle(range, rng).slice(0, counts[c]!).sort((a, b) => a - b);
      let k = 0;
      for (let r = 0; r < 3; r++) if (grid[r]![c]) ticket[r]![c] = nums[k++]!;
    }
    return ticket;
  }
  throw new Error('ticket generation failed');
}

type Feed = { at: number; text: string; kind: 'win' | 'bogus' | 'info' };
type TB = GameStateBase & {
  sequence: number[];
  called: number;
  callMs: number;
  tickets: Record<string, Ticket>;
  prizes: TambolaPrize[];
  winners: Partial<Record<TambolaPrize, { id: string; atCall: number }>>;
  strikes: Record<string, number>;
  lastClaim: Record<string, { prize: TambolaPrize; ok: boolean; at: number }>;
  feed: Feed[];
  finalWait: boolean;
};

function uniqueTicket(gs: TB, rng: () => number): Ticket {
  const existing = new Set(Object.values(gs.tickets).map((t) => ticketNumbers(t).join(',')));
  for (let i = 0; i < 50; i++) {
    const t = generateTicket(rng);
    if (!existing.has(ticketNumbers(t).join(','))) return t;
  }
  return generateTicket(rng);
}

function pushFeed(gs: TB, item: Feed) {
  gs.feed.push(item);
  if (gs.feed.length > 25) gs.feed.splice(0, gs.feed.length - 25);
}

function allClaimed(gs: TB) {
  return gs.prizes.every((p) => gs.winners[p]);
}

function schedule(gs: TB, ctx: Ctx, ms: number) {
  gs.phaseMs = ms;
  gs.deadline = ctx.now + ms;
}

export const tambola: GameModule<TB> = {
  id: 'tambola',
  start(base, ctx) {
    const gs: TB = {
      deadline: null,
      phaseMs: null,
      sequence: shuffle(
        Array.from({ length: 90 }, (_, i) => i + 1),
        ctx.rng,
      ),
      called: 0,
      callMs: Number(base.settings.callSeconds) * 1000,
      tickets: {},
      prizes: (base.settings.prizes as TambolaPrize[]) ?? [],
      winners: {},
      strikes: {},
      lastClaim: {},
      feed: [],
      finalWait: false,
    };
    for (const p of base.players) if (!p.removed) gs.tickets[p.id] = uniqueTicket(gs, ctx.rng);
    schedule(gs, ctx, FIRST_CALL_MS);
    return gs;
  },
  onJoin(_base, gs, player, ctx) {
    gs.tickets[player.id] ??= uniqueTicket(gs, ctx.rng);
  },
  act(base, gs, pid, action, ctx) {
    if (action.type !== 'claim') throw new GameError('invalid_action');
    const prize = action.prize as TambolaPrize;
    if (!gs.prizes.includes(prize)) throw new GameError('invalid_action');
    if (gs.winners[prize]) throw new GameError('too_late');
    if ((gs.strikes[pid] ?? 0) >= MAX_STRIKES) throw new GameError('invalid_action');
    const ticket = gs.tickets[pid];
    if (!ticket) throw new GameError('invalid_action');
    const called = new Set(gs.sequence.slice(0, gs.called));
    const ok = prizeComplete(prize, ticket, called);
    gs.lastClaim[pid] = { prize, ok, at: ctx.now };
    if (ok) {
      gs.winners[prize] = { id: pid, atCall: gs.called };
      award(base, pid, PRIZE_POINTS[prize]);
      pushFeed(gs, { at: ctx.now, kind: 'win', text: `${playerName(base, pid)} claimed ${PRIZE_LABEL[prize]}!` });
      if (prize === 'fullHouse' || allClaimed(gs)) {
        gs.over = true;
        gs.deadline = null;
      }
    } else {
      gs.strikes[pid] = (gs.strikes[pid] ?? 0) + 1;
      pushFeed(gs, { at: ctx.now, kind: 'bogus', text: `Bogus claim! ${playerName(base, pid)} doesn’t have ${PRIZE_LABEL[prize]} yet.` });
    }
  },
  hostAct(_base, gs, action, ctx) {
    if (action.type === 'speed') {
      gs.callMs = int(action.seconds, 3, 20) * 1000;
      if (gs.deadline !== null && !gs.finalWait) schedule(gs, ctx, gs.callMs);
      return;
    }
    throw new GameError('invalid_action');
  },
  advance(_base, gs, ctx) {
    if (gs.finalWait || gs.called >= 90) {
      gs.over = true;
      gs.deadline = null;
      return;
    }
    gs.called += 1;
    if (gs.called >= 90) {
      gs.finalWait = true;
      schedule(gs, ctx, FINAL_WAIT_MS);
      pushFeed(gs, { at: ctx.now, kind: 'info', text: 'All 90 numbers are out. Last chance to claim!' });
    } else {
      schedule(gs, ctx, gs.callMs);
    }
  },
  view(base: BaseState, gs, viewer) {
    const me = viewer.role === 'player' ? viewer.id : null;
    const calledList = gs.sequence.slice(0, gs.called);
    const last = calledList.at(-1) ?? null;
    return {
      called: calledList,
      last,
      lastPhrase: last ? (CALLS[last] ?? null) : null,
      callSeconds: gs.callMs / 1000,
      finalWait: gs.finalWait,
      prizes: gs.prizes.map((p) => ({
        id: p,
        label: PRIZE_LABEL[p],
        points: PRIZE_POINTS[p],
        winner: gs.winners[p] ? playerName(base, gs.winners[p]!.id) : null,
        winnerId: gs.winners[p]?.id ?? null,
      })),
      ticket: me ? (gs.tickets[me] ?? null) : null,
      strikes: me ? (gs.strikes[me] ?? 0) : null,
      maxStrikes: MAX_STRIKES,
      lastClaim: me ? (gs.lastClaim[me] ?? null) : null,
      feed: gs.feed.slice(-8).reverse(),
    };
  },
};

import { DILEMMAS, parseDilemmas } from '../content/party.js';
import { GameError, activePlayers, award, setPhase, shuffle, type GameModule, type GameStateBase } from '../engine.js';

const REVEAL_MS = 6000;

type WYR = GameStateBase & {
  phase: 'question' | 'reveal';
  round: number;
  prompts: [string, string][];
  picks: Record<string, 'a' | 'b'>;
  last: { a: string[]; b: string[]; majority: 'a' | 'b' | 'tie' | null } | null;
};

export const wouldYouRather: GameModule<WYR> = {
  id: 'would-you-rather',
  start(base, ctx) {
    const custom = String(base.settings.custom ?? '').trim();
    const pool = custom ? parseDilemmas(custom) : shuffle(DILEMMAS, ctx.rng);
    if (!pool.length) throw new GameError('invalid_settings');
    const prompts = pool.slice(0, Number(base.settings.rounds)).map(([a, b]) => (ctx.rng() < 0.5 ? [a, b] : [b, a]) as [string, string]);
    const gs: WYR = { deadline: null, phaseMs: null, phase: 'question', round: 0, prompts, picks: {}, last: null };
    setPhase(gs, ctx, Number(base.settings.seconds) * 1000);
    return gs;
  },
  act(base, gs, pid, action, ctx) {
    if (action.type !== 'pick') throw new GameError('invalid_action');
    if (gs.phase !== 'question') throw new GameError('too_late');
    if (action.side !== 'a' && action.side !== 'b') throw new GameError('invalid_action');
    gs.picks[pid] = action.side;
    if (activePlayers(base).every((p) => gs.picks[p.id])) gs.deadline = ctx.now;
  },
  advance(base, gs, ctx) {
    if (gs.phase === 'question') {
      const a = activePlayers(base).filter((p) => gs.picks[p.id] === 'a').map((p) => p.id);
      const b = activePlayers(base).filter((p) => gs.picks[p.id] === 'b').map((p) => p.id);
      let majority: 'a' | 'b' | 'tie' | null = null;
      if (a.length + b.length > 0) majority = a.length > b.length ? 'a' : b.length > a.length ? 'b' : 'tie';
      if (majority === 'tie') [...a, ...b].forEach((id) => award(base, id, 50));
      else if (majority) (majority === 'a' ? a : b).forEach((id) => award(base, id, 100));
      gs.last = { a, b, majority };
      gs.phase = 'reveal';
      setPhase(gs, ctx, REVEAL_MS);
      return;
    }
    // Keep `round` on the last item when the game ends so views stay valid.
    if (gs.round + 1 >= gs.prompts.length) {
      gs.over = true;
      gs.deadline = null;
      return;
    }
    gs.round += 1;
    gs.phase = 'question';
    gs.picks = {};
    setPhase(gs, ctx, Number(base.settings.seconds) * 1000);
  },
  view(base, gs, viewer) {
    const me = viewer.role === 'player' ? viewer.id : null;
    const [a, b] = gs.prompts[gs.round]!;
    const names = (ids: string[]) => ids.map((id) => base.players.find((p) => p.id === id)?.name ?? 'Player');
    return {
      phase: gs.phase,
      round: gs.round + 1,
      total: gs.prompts.length,
      a,
      b,
      picked: Object.keys(gs.picks).length,
      myPick: me ? (gs.picks[me] ?? null) : null,
      reveal: gs.phase === 'reveal' && gs.last ? { a: names(gs.last.a), b: names(gs.last.b), majority: gs.last.majority } : null,
    };
  },
};

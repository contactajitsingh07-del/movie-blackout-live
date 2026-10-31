import { DISHES } from '../content/places.js';
import { TILE_BY_CODE } from '../../../shared/deck/india-tiles.js';
import { GameError, activePlayers, award, setPhase, shuffle, type GameModule, type GameStateBase } from '../engine.js';

const REVEAL_MS = 7000;

type FM = GameStateBase & {
  phase: 'question' | 'reveal';
  round: number;
  dishes: { dish: string; clue: string; state: string }[];
  picks: Record<string, string>;
  last: { state: string; picks: Record<string, string>; points: Record<string, number> } | null;
};

export const foodieMap: GameModule<FM> = {
  id: 'foodie-map',
  start(base, ctx) {
    // At most one dish per state first, so rounds cover more of the map.
    const shuffled = shuffle(DISHES, ctx.rng);
    const seen = new Set<string>();
    const first = shuffled.filter((d) => (seen.has(d.state) ? false : (seen.add(d.state), true)));
    const rest = shuffled.filter((d) => !first.includes(d));
    const dishes = [...first, ...rest].slice(0, Number(base.settings.rounds));
    const gs: FM = { deadline: null, phaseMs: null, phase: 'question', round: 0, dishes, picks: {}, last: null };
    setPhase(gs, ctx, Number(base.settings.seconds) * 1000);
    return gs;
  },
  act(base, gs, pid, action, ctx) {
    if (action.type !== 'pick') throw new GameError('invalid_action');
    if (gs.phase !== 'question') throw new GameError('too_late');
    if (typeof action.state !== 'string' || !TILE_BY_CODE.has(action.state)) throw new GameError('invalid_action');
    gs.picks[pid] = action.state;
    if (activePlayers(base).every((p) => gs.picks[p.id])) gs.deadline = ctx.now;
  },
  advance(base, gs, ctx) {
    if (gs.phase === 'question') {
      const answer = gs.dishes[gs.round]!.state;
      const region = TILE_BY_CODE.get(answer)!.region;
      const points: Record<string, number> = {};
      for (const p of activePlayers(base)) {
        const pick = gs.picks[p.id];
        const pts = !pick ? 0 : pick === answer ? 100 : TILE_BY_CODE.get(pick)?.region === region ? 40 : 0;
        points[p.id] = pts;
        award(base, p.id, pts);
      }
      gs.last = { state: answer, picks: { ...gs.picks }, points };
      gs.phase = 'reveal';
      setPhase(gs, ctx, REVEAL_MS);
      return;
    }
    // Keep `round` on the last item when the game ends so views stay valid.
    if (gs.round + 1 >= gs.dishes.length) {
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
    const d = gs.dishes[gs.round]!;
    const name = (id: string) => base.players.find((p) => p.id === id)?.name ?? 'Player';
    return {
      phase: gs.phase,
      round: gs.round + 1,
      total: gs.dishes.length,
      dish: d.dish,
      clue: d.clue,
      picked: Object.keys(gs.picks).length,
      myPick: me ? (gs.picks[me] ?? null) : null,
      answerKey: viewer.role === 'host' ? d.state : null,
      reveal:
        gs.phase === 'reveal' && gs.last
          ? {
              state: gs.last.state,
              picks: Object.entries(gs.last.picks).map(([id, state]) => ({ id, name: name(id), state, points: gs.last!.points[id] ?? 0 })),
              myPoints: me ? (gs.last.points[me] ?? 0) : null,
            }
          : null,
    };
  },
};

import { PLACES, type Place } from '../content/places.js';
import { GameError, activePlayers, award, setPhase, shuffle, type GameModule, type GameStateBase } from '../engine.js';

const REVEAL_MS = 8000;
const MAX_POINTS = 200;
const SCALE_KM = { world: 1500, india: 300 } as const;

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function dropPoints(km: number, scope: Place['scope']) {
  return Math.round(MAX_POINTS * Math.exp(-km / SCALE_KM[scope]));
}

type Pin = { lat: number; lon: number };
type MD = GameStateBase & {
  phase: 'question' | 'reveal';
  round: number;
  places: Place[];
  pins: Record<string, Pin>;
  last: { results: { id: string; lat: number; lon: number; km: number; points: number }[] } | null;
};

export const mapDrop: GameModule<MD> = {
  id: 'map-drop',
  start(base, ctx) {
    const region = String(base.settings.region);
    let pool = PLACES.filter((p) => region === 'mixed' || p.scope === region);
    pool = shuffle(pool, ctx.rng);
    if (region === 'mixed') {
      // Alternate India and world places.
      const india = pool.filter((p) => p.scope === 'india');
      const world = pool.filter((p) => p.scope === 'world');
      pool = [];
      while (india.length || world.length) {
        if (world.length) pool.push(world.shift()!);
        if (india.length) pool.push(india.shift()!);
      }
    }
    const gs: MD = { deadline: null, phaseMs: null, phase: 'question', round: 0, places: pool.slice(0, Number(base.settings.rounds)), pins: {}, last: null };
    setPhase(gs, ctx, Number(base.settings.seconds) * 1000);
    return gs;
  },
  act(base, gs, pid, action, ctx) {
    if (action.type !== 'drop') throw new GameError('invalid_action');
    if (gs.phase !== 'question') throw new GameError('too_late');
    const lat = Number(action.lat);
    const lon = Number(action.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new GameError('invalid_action');
    gs.pins[pid] = { lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000 };
    if (activePlayers(base).every((p) => gs.pins[p.id])) gs.deadline = ctx.now;
  },
  advance(base, gs, ctx) {
    if (gs.phase === 'question') {
      const place = gs.places[gs.round]!;
      const results = activePlayers(base)
        .filter((p) => gs.pins[p.id])
        .map((p) => {
          const pin = gs.pins[p.id]!;
          const km = Math.round(haversineKm(pin, place));
          const points = dropPoints(km, place.scope);
          award(base, p.id, points);
          return { id: p.id, lat: pin.lat, lon: pin.lon, km, points };
        })
        .sort((a, b) => a.km - b.km);
      gs.last = { results };
      gs.phase = 'reveal';
      setPhase(gs, ctx, REVEAL_MS);
      return;
    }
    // Keep `round` on the last item when the game ends so views stay valid.
    if (gs.round + 1 >= gs.places.length) {
      gs.over = true;
      gs.deadline = null;
      return;
    }
    gs.round += 1;
    gs.phase = 'question';
    gs.pins = {};
    setPhase(gs, ctx, Number(base.settings.seconds) * 1000);
  },
  view(base, gs, viewer) {
    const me = viewer.role === 'player' ? viewer.id : null;
    const p = gs.places[gs.round]!;
    const name = (id: string) => base.players.find((x) => x.id === id)?.name ?? 'Player';
    const revealing = gs.phase === 'reveal' && gs.last;
    return {
      phase: gs.phase,
      round: gs.round + 1,
      total: gs.places.length,
      place: p.name,
      hint: p.hint,
      scope: p.scope,
      dropped: Object.keys(gs.pins).length,
      myPin: me ? (gs.pins[me] ?? null) : null,
      answer: revealing || viewer.role === 'host' ? { lat: p.lat, lon: p.lon } : null,
      reveal: revealing ? { results: gs.last!.results.map((r) => ({ ...r, name: name(r.id) })), mine: me ? gs.last!.results.find((r) => r.id === me) ?? null : null } : null,
    };
  },
};

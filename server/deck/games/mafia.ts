import { GameError, activePlayers, award, isActive, playerName, plurality, setPhase, shuffle, type BaseState, type Ctx, type GameModule, type GameStateBase } from '../engine.js';

export type Role = 'mafia' | 'doctor' | 'detective' | 'villager';
const ROLES_MS = 15000;
const DAWN_MS = 9000;
const VERDICT_MS = 9000;

type MF = GameStateBase & {
  phase: 'roles' | 'night' | 'dawn' | 'discuss' | 'vote' | 'verdict';
  day: number;
  roles: Record<string, Role>;
  alive: Record<string, boolean>;
  kills: Record<string, string>;
  save: string | null;
  lastSave: string | null;
  inspected: boolean;
  inspections: { target: string; isMafia: boolean; day: number }[];
  saves: number;
  votes: Record<string, string>;
  dawn: { victim: string | null; saved: boolean } | null;
  verdict: { out: string | null; tally: Record<string, number>; skips: number } | null;
  winner: 'town' | 'mafia' | null;
  /** Consecutive cycles without an elimination. */
  quiet?: number;
};

export function roleCounts(n: number) {
  return {
    mafia: n >= 16 ? 4 : n >= 11 ? 3 : n >= 7 ? 2 : 1,
    doctor: n >= 5 ? 1 : 0,
    detective: n >= 6 ? 1 : 0,
  };
}

const isAlive = (base: BaseState, gs: MF, id: string) => Boolean(gs.alive[id]) && isActive(base, id);
const living = (base: BaseState, gs: MF) => activePlayers(base).filter((p) => isAlive(base, gs, p.id));
const livingWith = (base: BaseState, gs: MF, role: Role) => living(base, gs).filter((p) => gs.roles[p.id] === role);

function checkWinner(base: BaseState, gs: MF): MF['winner'] {
  const mafia = livingWith(base, gs, 'mafia').length;
  const town = living(base, gs).length - mafia;
  if (mafia === 0) return 'town';
  if (mafia >= town) return 'mafia';
  return null;
}

/** Consecutive full day cycles with nobody eliminated before the game is called a stalemate. */
export const STALEMATE_CYCLES = 3;

function endGame(base: BaseState, gs: MF, winner: 'town' | 'mafia' | null) {
  gs.winner = winner;
  for (const p of activePlayers(base)) {
    const onMafia = gs.roles[p.id] === 'mafia';
    if (winner && (winner === 'mafia') === onMafia) award(base, p.id, 150);
    if (isAlive(base, gs, p.id)) award(base, p.id, 50);
  }
  const detective = Object.keys(gs.roles).find((id) => gs.roles[id] === 'detective');
  if (detective) award(base, detective, 20 * new Set(gs.inspections.filter((i) => i.isMafia).map((i) => i.target)).size);
  const doctor = Object.keys(gs.roles).find((id) => gs.roles[id] === 'doctor');
  if (doctor) award(base, doctor, 30 * gs.saves);
  gs.over = true;
  gs.deadline = null;
}

function nightDone(base: BaseState, gs: MF) {
  const mafiaVoted = livingWith(base, gs, 'mafia').every((p) => gs.kills[p.id]);
  const doctorDone = livingWith(base, gs, 'doctor').length === 0 || gs.save !== null;
  const detectiveDone = livingWith(base, gs, 'detective').length === 0 || gs.inspected;
  return mafiaVoted && doctorDone && detectiveDone;
}

function startNight(base: BaseState, gs: MF, ctx: Ctx) {
  gs.phase = 'night';
  gs.kills = {};
  gs.save = null;
  gs.inspected = false;
  setPhase(gs, ctx, Number(base.settings.nightSeconds) * 1000);
}

function target(base: BaseState, gs: MF, raw: unknown): string {
  const id = String(raw ?? '');
  if (!isAlive(base, gs, id)) throw new GameError('invalid_action');
  return id;
}

export const mafia: GameModule<MF> = {
  id: 'mafia',
  start(base, ctx) {
    const ids = shuffle(
      activePlayers(base).map((p) => p.id),
      ctx.rng,
    );
    const counts = roleCounts(ids.length);
    const roles: Record<string, Role> = {};
    ids.forEach((id, i) => {
      roles[id] = i < counts.mafia ? 'mafia' : i < counts.mafia + counts.doctor ? 'doctor' : i < counts.mafia + counts.doctor + counts.detective ? 'detective' : 'villager';
    });
    const alive: Record<string, boolean> = {};
    for (const id of ids) alive[id] = true;
    const gs: MF = {
      deadline: null,
      phaseMs: null,
      phase: 'roles',
      day: 1,
      roles,
      alive,
      kills: {},
      save: null,
      lastSave: null,
      inspected: false,
      inspections: [],
      saves: 0,
      votes: {},
      dawn: null,
      verdict: null,
      winner: null,
    };
    setPhase(gs, ctx, ROLES_MS);
    return gs;
  },
  onRemove(base, gs, pid, ctx) {
    gs.alive[pid] = false;
    const w = checkWinner(base, gs);
    if (w) endGame(base, gs, w);
    else if (gs.phase === 'night' && nightDone(base, gs)) gs.deadline = ctx.now;
  },
  act(base, gs, pid, action, ctx) {
    if (!isAlive(base, gs, pid)) throw new GameError('invalid_action');
    const role = gs.roles[pid];
    switch (action.type) {
      case 'kill': {
        if (gs.phase !== 'night' || role !== 'mafia') throw new GameError('invalid_action');
        const t = target(base, gs, action.target);
        if (gs.roles[t] === 'mafia') throw new GameError('invalid_action');
        gs.kills[pid] = t;
        break;
      }
      case 'save': {
        if (gs.phase !== 'night' || role !== 'doctor') throw new GameError('invalid_action');
        const t = target(base, gs, action.target);
        if (t === gs.lastSave) throw new GameError('invalid_action');
        gs.save = t;
        break;
      }
      case 'inspect': {
        if (gs.phase !== 'night' || role !== 'detective' || gs.inspected) throw new GameError('invalid_action');
        const t = target(base, gs, action.target);
        if (t === pid) throw new GameError('invalid_action');
        gs.inspected = true;
        gs.inspections.push({ target: t, isMafia: gs.roles[t] === 'mafia', day: gs.day });
        break;
      }
      case 'vote': {
        if (gs.phase !== 'vote') throw new GameError('too_late');
        const t = action.target === 'skip' ? 'skip' : target(base, gs, action.target);
        if (t === pid) throw new GameError('invalid_action');
        gs.votes[pid] = t;
        if (living(base, gs).every((p) => gs.votes[p.id])) gs.deadline = ctx.now;
        return;
      }
      default:
        throw new GameError('invalid_action');
    }
    if (nightDone(base, gs)) gs.deadline = ctx.now;
  },
  advance(base, gs, ctx) {
    switch (gs.phase) {
      case 'roles':
        startNight(base, gs, ctx);
        return;
      case 'night': {
        const liveKills: Record<string, string> = {};
        for (const [m, t] of Object.entries(gs.kills)) if (isAlive(base, gs, m) && isAlive(base, gs, t)) liveKills[m] = t;
        const victim = plurality(liveKills, ctx.rng, true);
        let saved = false;
        if (victim && victim === gs.save) {
          saved = true;
          gs.saves += 1;
        } else if (victim) {
          gs.alive[victim] = false;
        }
        gs.lastSave = gs.save;
        gs.dawn = { victim: saved ? null : victim, saved };
        gs.phase = 'dawn';
        const w = checkWinner(base, gs);
        if (w) return endGame(base, gs, w);
        setPhase(gs, ctx, DAWN_MS);
        return;
      }
      case 'dawn':
        gs.phase = 'discuss';
        setPhase(gs, ctx, Number(base.settings.discussSeconds) * 1000);
        return;
      case 'discuss':
        gs.phase = 'vote';
        gs.votes = {};
        setPhase(gs, ctx, Number(base.settings.voteSeconds) * 1000);
        return;
      case 'vote': {
        const tally: Record<string, number> = {};
        let skips = 0;
        for (const [voter, t] of Object.entries(gs.votes)) {
          if (!isAlive(base, gs, voter)) continue;
          if (t === 'skip') skips += 1;
          else tally[t] = (tally[t] ?? 0) + 1;
        }
        const top = plurality(Object.fromEntries(Object.entries(gs.votes).filter(([v, t]) => t !== 'skip' && isAlive(base, gs, v))));
        const out = top && (tally[top] ?? 0) > skips ? top : null;
        if (out) gs.alive[out] = false;
        gs.verdict = { out, tally, skips };
        gs.phase = 'verdict';
        const w = checkWinner(base, gs);
        if (w) return endGame(base, gs, w);
        setPhase(gs, ctx, VERDICT_MS);
        return;
      }
      case 'verdict':
        // A table that stops playing (nobody dies, nobody is voted out)
        // must not run forever.
        gs.quiet = !gs.dawn?.victim && !gs.verdict?.out ? (gs.quiet ?? 0) + 1 : 0;
        if (gs.quiet >= STALEMATE_CYCLES) return endGame(base, gs, null);
        gs.day += 1;
        startNight(base, gs, ctx);
        return;
    }
  },
  view(base, gs, viewer) {
    const me = viewer.role === 'player' ? viewer.id : null;
    const myRole = me ? (gs.roles[me] ?? null) : null;
    const reveal = gs.over || viewer.role === 'host';
    const revealRoles = Boolean(base.settings.revealRoles);
    const roleIfShown = (id: string | null) => (id && (reveal || revealRoles) ? gs.roles[id] : null);
    const isMafia = myRole === 'mafia';
    return {
      phase: gs.phase,
      day: gs.day,
      myRole,
      amAlive: me ? isAlive(base, gs, me) : null,
      players: activePlayers(base).map((p) => ({
        id: p.id,
        name: p.name,
        alive: isAlive(base, gs, p.id),
        role: reveal ? gs.roles[p.id] : !isAlive(base, gs, p.id) && revealRoles ? gs.roles[p.id] : isMafia && gs.roles[p.id] === 'mafia' ? 'mafia' : null,
      })),
      mafiaKills: isMafia || viewer.role === 'host' ? Object.entries(gs.kills).map(([m, t]) => ({ by: playerName(base, m), target: t })) : null,
      myAction:
        me && gs.phase === 'night'
          ? myRole === 'mafia'
            ? (gs.kills[me] ?? null)
            : myRole === 'doctor'
              ? gs.save
              : myRole === 'detective'
                ? (gs.inspections.find((i) => i.day === gs.day)?.target ?? null)
                : null
          : null,
      lastSave: myRole === 'doctor' || viewer.role === 'host' ? gs.lastSave : null,
      inspections: myRole === 'detective' || viewer.role === 'host' ? gs.inspections.map((i) => ({ ...i, name: playerName(base, i.target) })) : null,
      nightStatus:
        viewer.role === 'host' && gs.phase === 'night'
          ? { mafia: livingWith(base, gs, 'mafia').every((p) => gs.kills[p.id]), doctor: gs.save !== null || !livingWith(base, gs, 'doctor').length, detective: gs.inspected || !livingWith(base, gs, 'detective').length }
          : null,
      votes: gs.phase === 'vote' || gs.phase === 'verdict' ? Object.entries(gs.votes).map(([v, t]) => ({ voter: playerName(base, v), voterId: v, target: t })) : null,
      myVote: me ? (gs.votes[me] ?? null) : null,
      dawn: gs.dawn && gs.phase !== 'roles' && gs.phase !== 'night' ? { ...gs.dawn, victimName: gs.dawn.victim ? playerName(base, gs.dawn.victim) : null, victimRole: roleIfShown(gs.dawn.victim) } : null,
      verdict: gs.verdict && (gs.phase === 'verdict' || gs.over) ? { ...gs.verdict, outName: gs.verdict.out ? playerName(base, gs.verdict.out) : null, outRole: roleIfShown(gs.verdict.out) } : null,
      winner: gs.winner,
      counts: { mafia: Object.values(gs.roles).filter((r) => r === 'mafia').length, alive: living(base, gs).length },
    };
  },
};

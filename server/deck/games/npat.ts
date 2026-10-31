import { answerKey } from '../../../src/lib/normalize.js';
import { GameError, activePlayers, award, isActive, playerName, setPhase, shuffle, type BaseState, type GameModule, type GameStateBase } from '../engine.js';

const LETTERS = 'ABCDEFGHIJKLMNOPRSTUVW'.split('');
const RESULT_MS = 9000;
const STOP_GRACE_MS = 10000;

type Sheet = Record<string, string>;
type NP = GameStateBase & {
  phase: 'fill' | 'review' | 'result';
  round: number;
  total: number;
  letters: string[];
  categories: string[];
  sheets: Record<string, Sheet>;
  stoppedBy: string | null;
  rejects: Record<string, string[]>;
  hostRejects: Record<string, boolean>;
  last: { points: Record<string, Record<string, number>>; invalid: Record<string, boolean> } | null;
};

const cellKey = (pid: string, cat: string) => `${pid}|${cat}`;

export function startsWithLetter(answer: string, letter: string) {
  const first = answer
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/^[^A-Za-z]+/, '')
    .charAt(0)
    .toUpperCase();
  return first === letter;
}

function rejectThreshold(base: BaseState) {
  return Math.max(2, Math.ceil((activePlayers(base).length - 1) / 2));
}

function isInvalid(base: BaseState, gs: NP, pid: string, cat: string): boolean {
  const ans = (gs.sheets[pid]?.[cat] ?? '').trim();
  if (!ans || !startsWithLetter(ans, gs.letters[gs.round]!)) return true;
  if (gs.hostRejects[cellKey(pid, cat)]) return true;
  const votes = (gs.rejects[cellKey(pid, cat)] ?? []).filter((v) => isActive(base, v));
  return votes.length >= rejectThreshold(base);
}

function openFill(base: BaseState, gs: NP, ctx: { now: number }) {
  gs.phase = 'fill';
  gs.sheets = {};
  gs.rejects = {};
  gs.hostRejects = {};
  gs.stoppedBy = null;
  gs.phaseMs = Number(base.settings.seconds) * 1000;
  gs.deadline = ctx.now + gs.phaseMs;
}

export const npat: GameModule<NP> = {
  id: 'npat',
  start(base, ctx) {
    const total = Number(base.settings.rounds);
    const gs: NP = {
      deadline: null,
      phaseMs: null,
      phase: 'fill',
      round: 0,
      total,
      letters: shuffle(LETTERS, ctx.rng).slice(0, total),
      categories: base.settings.categories as string[],
      sheets: {},
      stoppedBy: null,
      rejects: {},
      hostRejects: {},
      last: null,
    };
    openFill(base, gs, ctx);
    return gs;
  },
  act(_base, gs, pid, action, ctx) {
    if (action.type === 'sheet' || action.type === 'stop') {
      if (gs.phase !== 'fill') throw new GameError('too_late');
      const values = (action.values ?? {}) as Record<string, unknown>;
      const sheet: Sheet = {};
      for (const cat of gs.categories) {
        const v = values[cat];
        // eslint-disable-next-line no-control-regex
        sheet[cat] = typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
      }
      gs.sheets[pid] = sheet;
      if (action.type === 'sheet') {
        ctx.silent = true;
        return;
      }
      const letter = gs.letters[gs.round]!;
      if (!gs.categories.every((c) => sheet[c] && startsWithLetter(sheet[c]!, letter))) throw new GameError('invalid_action');
      if (!gs.stoppedBy) {
        gs.stoppedBy = pid;
        gs.deadline = Math.min(gs.deadline ?? ctx.now, ctx.now + STOP_GRACE_MS);
      }
      return;
    }
    if (action.type === 'reject') {
      if (gs.phase !== 'review') throw new GameError('too_late');
      const target = String(action.target ?? '');
      const cat = String(action.category ?? '');
      if (target === pid || !gs.categories.includes(cat) || !gs.sheets[target]) throw new GameError('invalid_action');
      const key = cellKey(target, cat);
      const list = new Set(gs.rejects[key] ?? []);
      if (action.on) list.add(pid);
      else list.delete(pid);
      gs.rejects[key] = [...list];
      return;
    }
    throw new GameError('invalid_action');
  },
  hostAct(_base, gs, action) {
    if (action.type !== 'reject' || gs.phase !== 'review') throw new GameError('invalid_action');
    const key = cellKey(String(action.target), String(action.category));
    if (action.on) gs.hostRejects[key] = true;
    else delete gs.hostRejects[key];
  },
  advance(base, gs, ctx) {
    if (gs.phase === 'fill') {
      gs.phase = 'review';
      setPhase(gs, ctx, Number(base.settings.reviewSeconds) * 1000);
      return;
    }
    if (gs.phase === 'review') {
      const points: Record<string, Record<string, number>> = {};
      const invalid: Record<string, boolean> = {};
      const players = activePlayers(base).filter((p) => gs.sheets[p.id]);
      for (const p of players) points[p.id] = {};
      for (const cat of gs.categories) {
        const valid = players.filter((p) => {
          const bad = isInvalid(base, gs, p.id, cat);
          if (bad) invalid[cellKey(p.id, cat)] = true;
          return !bad;
        });
        const groups = new Map<string, number>();
        for (const p of valid) {
          const k = answerKey(gs.sheets[p.id]![cat]!);
          groups.set(k, (groups.get(k) ?? 0) + 1);
        }
        for (const p of players) {
          let pts = 0;
          if (!invalid[cellKey(p.id, cat)]) {
            const n = groups.get(answerKey(gs.sheets[p.id]![cat]!)) ?? 0;
            pts = valid.length === 1 ? 15 : n > 1 ? 5 : 10;
          }
          points[p.id]![cat] = pts;
          award(base, p.id, pts);
        }
      }
      gs.last = { points, invalid };
      gs.phase = 'result';
      setPhase(gs, ctx, RESULT_MS);
      return;
    }
    gs.round += 1;
    if (gs.round >= gs.total) {
      gs.over = true;
      gs.deadline = null;
      return;
    }
    openFill(base, gs, ctx);
  },
  view(base, gs, viewer) {
    const me = viewer.role === 'player' ? viewer.id : null;
    const letter = gs.letters[gs.round]!;
    const filled = activePlayers(base).map((p) => ({
      id: p.id,
      name: p.name,
      count: gs.categories.filter((c) => gs.sheets[p.id]?.[c]).length,
    }));
    const showAll = gs.phase !== 'fill';
    const threshold = rejectThreshold(base);
    return {
      phase: gs.phase,
      round: gs.round + 1,
      total: gs.total,
      letter,
      categories: gs.categories,
      stoppedBy: gs.stoppedBy ? playerName(base, gs.stoppedBy) : null,
      progress: filled,
      mySheet: me ? (gs.sheets[me] ?? null) : null,
      threshold,
      sheets: showAll
        ? activePlayers(base)
            .filter((p) => gs.sheets[p.id])
            .map((p) => ({
              id: p.id,
              name: p.name,
              answers: gs.categories.map((cat) => {
                const value = gs.sheets[p.id]![cat] ?? '';
                const key = cellKey(p.id, cat);
                const rejects = (gs.rejects[key] ?? []).filter((v) => isActive(base, v));
                return {
                  category: cat,
                  value,
                  autoValid: Boolean(value) && startsWithLetter(value, letter),
                  rejects: rejects.length,
                  rejectedByMe: me ? rejects.includes(me) : false,
                  hostRejected: Boolean(gs.hostRejects[key]),
                  points: gs.phase === 'result' ? (gs.last?.points[p.id]?.[cat] ?? 0) : null,
                };
              }),
              roundTotal: gs.phase === 'result' ? Object.values(gs.last?.points[p.id] ?? {}).reduce((a, b) => a + b, 0) : null,
            }))
        : null,
    };
  },
};

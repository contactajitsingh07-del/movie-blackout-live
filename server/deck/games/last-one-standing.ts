import { GameError, activePlayers, award, int, setPhase, type GameModule, type GameStateBase } from '../engine.js';
import { buildQuestions, type MCQ } from './quiz-common.js';

const REVEAL_MS = 6000;
const CORRECT_POINTS = 10;
const SURVIVOR_BONUS = 200;

type LOS = GameStateBase & {
  phase: 'question' | 'reveal';
  round: number;
  questions: MCQ[];
  answers: Record<string, number>;
  lives: Record<string, number>;
  outRound: Record<string, number>;
  last: { correct: number; out: string[]; everyoneMissed: boolean; choices: Record<string, number | null> } | null;
};

const alive = (base: Parameters<GameModule<LOS>['view']>[0], gs: LOS) =>
  activePlayers(base).filter((p) => (gs.lives[p.id] ?? 0) > 0);

function open(gs: LOS, seconds: number, ctx: { now: number }) {
  gs.phase = 'question';
  gs.answers = {};
  gs.phaseMs = seconds * 1000;
  gs.deadline = ctx.now + gs.phaseMs;
}

export const lastOneStanding: GameModule<LOS> = {
  id: 'last-one-standing',
  start(base, ctx) {
    const questions = buildQuestions(base, ctx.rng, 80);
    if (!questions.length) throw new GameError('invalid_settings');
    const lives: Record<string, number> = {};
    for (const p of activePlayers(base)) lives[p.id] = Number(base.settings.lives);
    const gs: LOS = { deadline: null, phaseMs: null, phase: 'question', round: 0, questions, answers: {}, lives, outRound: {}, last: null };
    open(gs, Number(base.settings.seconds), ctx);
    return gs;
  },
  act(base, gs, pid, action, ctx) {
    if (action.type !== 'answer') throw new GameError('invalid_action');
    if (gs.phase !== 'question') throw new GameError('too_late');
    if (!((gs.lives[pid] ?? 0) > 0)) throw new GameError('invalid_action');
    if (gs.answers[pid] !== undefined) throw new GameError('already_done');
    gs.answers[pid] = int(action.choice, 0, gs.questions[gs.round]!.options.length - 1);
    if (alive(base, gs).every((p) => gs.answers[p.id] !== undefined)) gs.deadline = ctx.now;
  },
  advance(base, gs, ctx) {
    if (gs.phase === 'question') {
      const q = gs.questions[gs.round]!;
      const living = alive(base, gs);
      const wrong = living.filter((p) => gs.answers[p.id] !== q.correct);
      const everyoneMissed = wrong.length === living.length && living.length > 0;
      const out: string[] = [];
      for (const p of living) {
        if (gs.answers[p.id] === q.correct) award(base, p.id, CORRECT_POINTS);
      }
      if (!everyoneMissed) {
        for (const p of wrong) {
          gs.lives[p.id] = (gs.lives[p.id] ?? 1) - 1;
          if (gs.lives[p.id]! <= 0) {
            gs.outRound[p.id] = gs.round + 1;
            out.push(p.id);
          }
        }
      }
      const choices: Record<string, number | null> = {};
      for (const p of living) choices[p.id] = gs.answers[p.id] ?? null;
      gs.last = { correct: q.correct, out, everyoneMissed, choices };
      gs.phase = 'reveal';
      setPhase(gs, ctx, REVEAL_MS);
      return;
    }
    const living = alive(base, gs);
    if (living.length <= 1 || gs.round + 1 >= gs.questions.length) {
      for (const p of living) award(base, p.id, SURVIVOR_BONUS);
      gs.over = true;
      gs.deadline = null;
      return;
    }
    gs.round += 1;
    open(gs, Number(base.settings.seconds), ctx);
  },
  view(base, gs, viewer) {
    const q = gs.questions[gs.round]!;
    const me = viewer.role === 'player' ? viewer.id : null;
    const players = activePlayers(base).map((p) => ({
      id: p.id,
      name: p.name,
      lives: gs.lives[p.id] ?? 0,
      outRound: gs.outRound[p.id] ?? null,
      answered: gs.answers[p.id] !== undefined,
    }));
    return {
      phase: gs.phase,
      round: gs.round + 1,
      question: q.q,
      options: q.options,
      players,
      aliveCount: players.filter((p) => p.lives > 0).length,
      myLives: me ? gs.lives[me] ?? 0 : null,
      myChoice: me ? (gs.answers[me] ?? null) : null,
      answerKey: viewer.role === 'host' ? q.correct : null,
      reveal: gs.phase === 'reveal' && gs.last ? { correct: gs.last.correct, out: gs.last.out, everyoneMissed: gs.last.everyoneMissed, myChoice: me ? gs.last.choices[me] ?? null : null } : null,
    };
  },
};

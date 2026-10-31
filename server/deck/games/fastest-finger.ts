import { GameError, activePlayers, award, int, playerName, setPhase, type GameModule, type GameStateBase } from '../engine.js';
import { buildQuestions, type MCQ } from './quiz-common.js';

const REVEAL_MS = 6000;
const PLACE_POINTS = [100, 75, 60];
const OTHER_CORRECT = 40;

type Result = { id: string; name: string; choice: number | null; ms: number | null; correct: boolean; points: number };
type FF = GameStateBase & {
  phase: 'question' | 'reveal';
  round: number;
  total: number;
  questions: MCQ[];
  answers: Record<string, { choice: number; ms: number }>;
  roundStart: number;
  last: { correct: number; results: Result[] } | null;
};

function openQuestion(gs: FF, seconds: number, now: number) {
  gs.phase = 'question';
  gs.answers = {};
  gs.roundStart = now;
  gs.phaseMs = seconds * 1000;
  gs.deadline = now + gs.phaseMs;
}

export const fastestFinger: GameModule<FF> = {
  id: 'fastest-finger',
  start(base, ctx) {
    const rounds = Number(base.settings.rounds);
    const questions = buildQuestions(base, ctx.rng, rounds);
    if (!questions.length) throw new GameError('invalid_settings');
    const gs: FF = { deadline: null, phaseMs: null, phase: 'question', round: 0, total: questions.length, questions, answers: {}, roundStart: ctx.now, last: null };
    openQuestion(gs, Number(base.settings.seconds), ctx.now);
    return gs;
  },
  act(base, gs, pid, action, ctx) {
    if (action.type !== 'answer') throw new GameError('invalid_action');
    if (gs.phase !== 'question') throw new GameError('too_late');
    if (gs.answers[pid]) throw new GameError('already_done');
    const q = gs.questions[gs.round]!;
    const choice = int(action.choice, 0, q.options.length - 1);
    gs.answers[pid] = { choice, ms: Math.max(0, ctx.now - gs.roundStart) };
    if (activePlayers(base).every((p) => gs.answers[p.id])) gs.deadline = ctx.now;
  },
  advance(base, gs, ctx) {
    if (gs.phase === 'question') {
      const q = gs.questions[gs.round]!;
      const correct = activePlayers(base)
        .filter((p) => gs.answers[p.id]?.choice === q.correct)
        .sort((a, b) => gs.answers[a.id]!.ms - gs.answers[b.id]!.ms);
      const results: Result[] = activePlayers(base).map((p) => {
        const a = gs.answers[p.id];
        const place = correct.findIndex((c) => c.id === p.id);
        const points = place < 0 ? 0 : (PLACE_POINTS[place] ?? OTHER_CORRECT);
        award(base, p.id, points);
        return { id: p.id, name: p.name, choice: a?.choice ?? null, ms: a?.ms ?? null, correct: place >= 0, points };
      });
      results.sort((a, b) => b.points - a.points || (a.ms ?? 1e12) - (b.ms ?? 1e12));
      gs.last = { correct: q.correct, results };
      gs.phase = 'reveal';
      setPhase(gs, ctx, REVEAL_MS);
      return;
    }
    // Keep `round` on the last item when the game ends so views stay valid.
    if (gs.round + 1 >= gs.total) {
      gs.over = true;
      gs.deadline = null;
      return;
    }
    gs.round += 1;
    openQuestion(gs, Number(base.settings.seconds), ctx.now);
  },
  onResume(gs, delta) {
    gs.roundStart += delta;
  },
  view(base, gs, viewer) {
    const q = gs.questions[gs.round]!;
    const me = viewer.role === 'player' ? viewer.id : null;
    return {
      phase: gs.phase,
      round: gs.round + 1,
      total: gs.total,
      question: q.q,
      options: q.options,
      answered: Object.keys(gs.answers).length,
      myChoice: me ? (gs.answers[me]?.choice ?? null) : null,
      answerKey: viewer.role === 'host' ? q.correct : null,
      reveal:
        gs.phase === 'reveal' && gs.last
          ? { correct: gs.last.correct, results: gs.last.results, mine: me ? gs.last.results.find((r) => r.id === me) ?? null : null }
          : null,
      fastest: gs.phase === 'reveal' && gs.last?.results[0]?.correct ? playerName(base, gs.last.results[0].id) : null,
    };
  },
};

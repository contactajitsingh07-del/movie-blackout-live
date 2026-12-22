import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import confetti from 'canvas-confetti';
import { CheckCircle2, Clock, Lightbulb, Loader2, PauseCircle, Send, UserX, WifiOff, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { describeError, errorCode } from '@/lib/errors';
import { hintedPoints } from '@/lib/scoring';
import { cn } from '@/lib/cn';
import { useAuth } from '@/hooks/useAuth';
import { useGameSync } from '@/hooks/useGameSync';
import { useCountdown } from '@/hooks/useCountdown';
import type { GameState, RoundState } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { ConfirmDialog } from '@/components/ui/dialog';
import { FullPageSpinner, StatusScreen } from '@/components/ui/status-screen';
import { Brand } from '@/components/layout/brand';
import { answerPlaceholder, QuestionStage, questionCounter } from '@/components/game/question-stage';
import { CountdownRing, TimerBar } from '@/components/game/countdown';
import { Leaderboard } from '@/components/game/leaderboard';
import { ConnectionPill } from '@/components/game/connection-pill';
import { BlackoutReveal } from '@/components/game/blackout-reveal';
import { Avatar } from '@/components/game/badges';

export default function Play() {
  const { gameId } = useParams<{ gameId: string }>();
  const auth = useAuth();
  const sync = useGameSync(auth.session ? gameId : undefined, 'player');
  const { state, error, connection } = sync;

  if (auth.loading) return <FullPageSpinner />;
  if (!auth.session) return <Navigate to="/join" replace />;

  const code = errorCode(error);
  if (code === 'removed_from_game')
    return (
      <StatusScreen icon={<UserX className="size-7" />} title="You were removed" tone="error" actions={<Button asChild><Link to="/">Go home</Link></Button>}>
        The host removed you from this game. If that was a mistake, ask them to check the lobby.
      </StatusScreen>
    );
  if (code === 'game_not_found' || code === 'not_authenticated')
    return (
      <StatusScreen icon={<UserX className="size-7" />} title="You’re not in this game" tone="error" actions={<Button asChild><Link to="/join">Join with a code</Link></Button>}>
        Join with the room code first. If you joined on another device or browser, continue there.
      </StatusScreen>
    );
  if (!state)
    return error ? (
      <StatusScreen icon={<WifiOff className="size-7" />} title="Reconnecting" tone="error">
        {describeError(error)} Your answers and points are safe on the server.
      </StatusScreen>
    ) : (
      <FullPageSpinner label="Joining the game" />
    );
  if (state.role === 'host') return <Navigate to={`/host/games/${gameId}/control`} replace />;
  if (state.game.status === 'completed') return <Navigate to={`/results/${gameId}`} replace />;
  if (state.game.status === 'cancelled')
    return (
      <StatusScreen icon={<UserX className="size-7" />} title="Game cancelled" actions={<Button asChild><Link to="/">Go home</Link></Button>}>
        The host cancelled this game before it started.
      </StatusScreen>
    );

  return (
    <div className="min-h-[100dvh] pb-32 sm:pb-12">
      <header className="sticky top-0 z-20 border-b border-white/8 bg-night/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <Brand className="text-xl" />
          <div className="flex items-center gap-2">
            {state.me && (
              <span className="hidden text-sm text-mist sm:inline" data-testid="me-name">
                {state.me.display_name}
              </span>
            )}
            {state.me && state.game.status !== 'lobby' && (
              <span className="flex items-baseline gap-1 rounded-lg bg-amber/10 px-2.5 py-1 ring-1 ring-amber/30" data-testid="my-score">
                <span className="display tabular text-xl font-black text-amber">{state.me.total}</span>
                <span className="text-xs text-amber/80">pts{state.me.rank && state.leaderboard.some((r) => r.scored_rounds > 0) ? `, #${state.me.rank}` : ''}</span>
              </span>
            )}
            <ConnectionPill status={connection} />
            {state.round && ['open', 'paused'].includes(state.round.status) && state.game.status !== 'lobby' && <HeaderTimer round={state.round} offsetMs={sync.offsetMs} />}
          </div>
        </div>
        {state.round && ['open', 'paused'].includes(state.round.status) && state.game.status !== 'lobby' && <HeaderTimerBar round={state.round} offsetMs={sync.offsetMs} />}
      </header>
      {!state.game.host_online && state.game.status !== 'lobby' && (
        <p className="mx-auto max-w-6xl px-4 pt-3 text-sm text-amber" role="status">
          The host seems disconnected. The timer keeps running and your answers still count.
        </p>
      )}
      <main className="mx-auto max-w-6xl px-4 pt-4">
        {state.game.status === 'lobby' || !state.round ? <Waiting state={state} /> : <RoundView state={state} sync={sync} />}
      </main>
    </div>
  );
}

// The countdown lives in the sticky header so it stays visible while reading clues.
function HeaderTimer({ round, offsetMs }: { round: RoundState; offsetMs: number }) {
  const remaining = useCountdown(round, offsetMs);
  return <CountdownRing remainingMs={remaining} durationMs={round.duration_ms} status={round.status} size={46} />;
}
function HeaderTimerBar({ round, offsetMs }: { round: RoundState; offsetMs: number }) {
  const remaining = useCountdown(round, offsetMs);
  return (
    <div className="mx-auto max-w-6xl px-4 pb-2">
      <TimerBar remainingMs={remaining} durationMs={round.duration_ms} status={round.status} />
    </div>
  );
}

function Waiting({ state }: { state: GameState }) {
  return (
    <div className="grid gap-6 pt-6">
      <div>
        <p className="text-mist">You’re in, {state.me?.display_name}.</p>
        <h1 className="display text-5xl font-black sm:text-6xl">{state.game.title}</h1>
        {state.game.description && <p className="mt-2 max-w-prose text-mist">{state.game.description}</p>}
      </div>
      <Panel className="flex items-center gap-4 p-5" role="status">
        <Loader2 className="size-6 animate-spin text-cyan" aria-hidden />
        <div>
          <p className="font-semibold">Waiting for the host to start</p>
          <p className="text-sm text-mist">
            {state.game.question_count} questions, {state.game.settings.default_timer_seconds} seconds each. Keep this screen open.
          </p>
        </div>
      </Panel>
      <section aria-labelledby="who" className="grid gap-3">
        <h2 id="who" className="display text-3xl font-extrabold">
          In the room <span className="text-amber">{state.players.length}</span>
        </h2>
        <ul className="flex flex-wrap gap-2">
          {state.players.map((p) => (
            <li key={p.id} className={cn('flex items-center gap-2 rounded-xl bg-white/[0.04] py-1.5 pr-3 pl-1.5 ring-1', p.id === state.me?.participant_id ? 'ring-cyan/50' : 'ring-white/10')}>
              <Avatar name={p.display_name} size={30} online={p.online} />
              <span className="text-sm font-semibold">{p.display_name}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function RoundView({ state, sync }: { state: GameState; sync: ReturnType<typeof useGameSync<'player'>> }) {
  const round = state.round!;
  const remaining = useCountdown(round, sync.offsetMs);
  const open = round.status === 'open' && remaining > 0;
  const settings = state.game.settings;

  const answering = round.status === 'open' || round.status === 'paused';
  const stage = (
    <QuestionStage key={round.id} question={round.question} total={state.game.question_count} gameId={state.game.id} hint={round.my_hint} split>
      {round.status === 'paused' && (
        <Panel className="flex items-center gap-3 p-4 text-amber" role="status">
          <PauseCircle className="size-6" aria-hidden /> The host paused the game. The timer is frozen.
        </Panel>
      )}
      {answering && (
        <AnswerBox key={round.id} round={round} canSubmit={open} allowChange={settings.allow_answer_change} hintsEnabled={settings.hints_enabled} hintPenalty={settings.hint_penalty_percent} refetch={sync.refetch} />
      )}
    </QuestionStage>
  );

  return (
    <div className="grid gap-5">
      {/* After time is up the outcome comes first; the case stays below for reference. */}
      {round.status === 'revealed' && <Revealed state={state} round={round} />}
      {round.status === 'closed' && (
        <Panel className="grid gap-2 p-5" role="status">
          <p className="flex items-center gap-2 font-semibold"><Clock className="size-5 text-cyan" aria-hidden /> Time’s up</p>
          <p className="text-mist">{round.my_submission ? `You answered “${round.my_submission.answer}”.` : 'You didn’t answer this one.'} Waiting for the host to reveal the answer.</p>
          <BlackoutReveal title={null} />
        </Panel>
      )}

      {stage}
    </div>
  );
}

function AnswerBox({
  round,
  canSubmit,
  allowChange,
  hintsEnabled,
  hintPenalty,
  refetch,
}: {
  round: RoundState;
  canSubmit: boolean;
  allowChange: boolean;
  hintsEnabled: boolean;
  hintPenalty: number;
  refetch: () => Promise<void>;
}) {
  const mine = round.my_submission;
  const [answer, setAnswer] = useState(mine?.answer ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirmHint, setConfirmHint] = useState(false);
  const locked = !!mine && (!allowChange || mine.locked);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = useMutation({
    mutationFn: () => api.submitAnswer(round.id, answer.trim()),
    onSuccess: () => {
      setError(null);
      return refetch();
    },
    onError: (e) => {
      setError(describeError(e));
      refetch();
    },
  });
  const hint = useMutation({
    mutationFn: () => api.useHint(round.id),
    onSuccess: () => {
      setConfirmHint(false);
      refetch();
    },
    onError: (e) => {
      setConfirmHint(false);
      setError(describeError(e));
    },
  });

  const unchanged = mine && mine.answer === answer.trim();
  const rebus = round.question.industry === 'Rebus';
  const showHint = hintsEnabled && round.question.has_hint && !round.my_hint && !locked;
  const incorrect = mine?.is_correct === false;
  const SubmissionIcon = incorrect ? XCircle : CheckCircle2;
  let submissionMessage: string | undefined;
  if (mine?.is_correct === true) submissionMessage = `Correct! “${mine.answer}”`;
  else if (mine?.is_correct === false) {
    submissionMessage = `“${mine.answer}” is incorrect.${canSubmit && !locked ? ' Try again.' : ''}`;
  } else if (mine) {
    submissionMessage = locked ? `Locked in: “${mine.answer}”. Wait for the reveal.` : `Sent “${mine.answer}”. You can change it until time runs out.`;
  }

  return (
    <Panel className="fixed inset-x-0 bottom-0 z-30 grid gap-2 rounded-none rounded-t-2xl border-t border-white/10 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:!bg-[#10162d] sm:static sm:rounded-[var(--radius-panel)] sm:p-5">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!answer.trim() || locked || !canSubmit || unchanged || submit.isPending) return;
          submit.mutate();
        }}
      >
        <label htmlFor="answer" className="sr-only">{rebus ? 'Word or phrase' : 'Movie title'}</label>
        <Input
          ref={inputRef}
          id="answer"
          placeholder={answerPlaceholder(round.question.industry)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          maxLength={120}
          value={answer}
          disabled={locked || !canSubmit}
          onChange={(e) => {
            setAnswer(e.target.value);
            setError(null);
          }}
          className="h-12 text-lg"
          aria-describedby="answer-status"
          data-testid="answer-input"
        />
        <Button type="submit" size="lg" className="h-12 px-5" loading={submit.isPending} disabled={locked || !canSubmit || !answer.trim() || !!unchanged} data-testid="submit-answer">
          <Send className="size-5" aria-hidden />
          <span className="hidden sm:inline">{mine ? 'Update' : 'Submit'}</span>
        </Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id="answer-status" className={cn('text-sm', error || incorrect ? 'text-wrong' : mine ? 'text-correct' : 'text-fog')} role={error ? 'alert' : 'status'} data-testid="answer-status">
          {error ? (
            error
          ) : submissionMessage ? (
            <span className="inline-flex items-center gap-1.5">
              <SubmissionIcon className="size-4 shrink-0" aria-hidden />
              {submissionMessage}
            </span>
          ) : canSubmit ? (
            'Your last answer before the deadline counts.'
          ) : round.status === 'paused' ? (
            'Answers are paused.'
          ) : (
            'Time’s up.'
          )}
        </p>
        {showHint && canSubmit && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmHint(true)} className="text-amber">
            <Lightbulb className="size-4" aria-hidden /> Use a hint
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirmHint}
        onOpenChange={setConfirmHint}
        title="Use a hint?"
        description={`A correct answer will earn ${hintedPoints(round.question.points, hintPenalty)} points instead of ${round.question.points}. This can’t be undone.`}
        confirmLabel="Show the hint"
        loading={hint.isPending}
        onConfirm={() => hint.mutate()}
      />
    </Panel>
  );
}

function Revealed({ state, round }: { state: GameState; round: RoundState }) {
  const result = round.my_result;
  const fired = useRef<string | null>(null);
  useEffect(() => {
    if (!result?.is_correct || fired.current === round.id) return;
    fired.current = round.id;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const streak = state.me?.current_streak ?? 0;
    void confetti({
      particleCount: streak >= 3 ? 110 : 45,
      spread: streak >= 3 ? 90 : 60,
      startVelocity: 32,
      origin: { y: 0.75 },
      colors: ['#3fd8f2', '#8b6cff', '#ffb547'],
      disableForReducedMotion: true,
    });
  }, [result?.is_correct, round.id, state.me?.current_streak]);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <Panel className={cn('p-5 ring-1', result?.is_correct ? 'ring-correct/50' : 'ring-wrong/30')}>
        <BlackoutReveal title={round.reveal?.movie_title ?? null} explanation={round.reveal?.explanation} verdict={result} answerLabel={round.question.industry === 'Rebus' ? 'The answer was' : undefined} />
        {round.my_submission && !result?.is_correct && <p className="mt-2 text-sm text-fog">You answered “{round.my_submission.answer}”.</p>}
        {(state.me?.current_streak ?? 0) >= 2 && (
          <p className="mt-3 font-semibold text-amber">{state.me!.current_streak} correct in a row</p>
        )}
      </Panel>
      <Panel className="p-5">
        <Leaderboard rows={state.leaderboard} meId={state.me?.participant_id} final={false} limit={5} compact />
      </Panel>
      <p className="text-sm text-fog lg:col-span-2" role="status">
        {round.position >= state.game.question_count
          ? 'That was the last question. Final results are on the way.'
          : state.game.settings.advance_mode === 'auto'
            ? `Next question in a few seconds (${questionCounter(round.position + 1, state.game.question_count).toLowerCase()}).`
            : 'Waiting for the host to start the next question.'}
      </p>
    </div>
  );
}

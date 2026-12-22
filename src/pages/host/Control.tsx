import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Award, CheckCircle2, Eye, Flag, Lock, MonitorPlay, Pause, Play, SkipForward, SlidersHorizontal, Square, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { formatDuration } from '@/lib/time';
import { cn } from '@/lib/cn';
import { useGameSync } from '@/hooks/useGameSync';
import { useCountdown } from '@/hooks/useCountdown';
import type { HostState } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { FullPageSpinner, StatusScreen } from '@/components/ui/status-screen';
import { TopBar } from '@/components/layout/top-bar';
import { QuestionStage, questionCounter } from '@/components/game/question-stage';
import { CountdownRing, TimerBar } from '@/components/game/countdown';
import { Leaderboard } from '@/components/game/leaderboard';
import { ConnectionPill } from '@/components/game/connection-pill';
import { BlackoutReveal } from '@/components/game/blackout-reveal';

export default function Control() {
  const { gameId } = useParams<{ gameId: string }>();
  const { state, error, connection, offsetMs, refetch } = useGameSync(gameId, 'host');
  const remaining = useCountdown(state?.round, offsetMs);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);

  const act = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => void refetch(),
    onError: (e) => {
      toast.error(describeError(e));
      void refetch();
    },
  });

  if (error && !state)
    return (
      <StatusScreen icon={<AlertTriangle className="size-7" />} title="Can’t open the control room" tone="error" actions={<Button asChild><Link to="/host">Your games</Link></Button>}>
        {describeError(error)}
      </StatusScreen>
    );
  if (!state) return <FullPageSpinner label="Opening control room" />;
  if (state.game.status === 'lobby') return <Navigate to={`/host/games/${gameId}/lobby`} replace />;
  if (state.game.status === 'draft') return <Navigate to={`/host/games/${gameId}/edit`} replace />;
  if (state.game.status === 'completed' || state.game.status === 'cancelled') return <Navigate to={`/results/${gameId}`} replace />;

  const { game, round } = state;
  const host = state.host;
  const total = game.question_count;
  const players = state.players.length;
  const online = state.players.filter((p) => p.online).length;
  const submitted = round?.submission_count ?? 0;
  const pct = players ? Math.round((submitted / players) * 100) : 0;
  const isLast = round?.position === total;
  const busy = act.isPending;
  const run = (fn: () => Promise<unknown>) => act.mutate(fn);

  return (
    <div className="min-h-[100dvh]">
      <TopBar brandTo="/host">
        <ConnectionPill status={connection} />
        <span className="hidden items-center gap-1.5 text-sm text-fog sm:flex"><Lock className="size-4" aria-hidden /> Questions and scoring locked</span>
        <Button asChild variant="secondary" size="sm">
          <a href={`/display/${gameId}`} target="_blank" rel="noreferrer"><MonitorPlay className="size-4" aria-hidden /> Audience screen</a>
        </Button>
      </TopBar>

      <main className="mx-auto grid max-w-[96rem] gap-5 px-4 pb-16 sm:px-6 xl:grid-cols-[1.35fr_1fr_0.95fr]">
        {/* Question + answer key */}
        <div className="grid content-start gap-5">
          {round ? (
            <Panel className="p-5">
              <QuestionStage question={round.question} total={total} gameId={gameId} />
            </Panel>
          ) : (
            <Panel className="p-6 text-mist">Waiting for the first question…</Panel>
          )}
          {host.answer_key && round && (
            <Panel solid className="grid gap-3 p-5" aria-label="Answer key, host only">
              <div className="flex items-center justify-between">
                <h2 className="display text-2xl font-extrabold">Answer key</h2>
                <span className="text-xs font-semibold text-amber">Host only. Don’t screen-share this window.</span>
              </div>
              <p className="display text-4xl font-black text-ink" data-testid="answer-key">{host.answer_key.movie_title}</p>
              {host.answer_key.accepted_answers.length > 0 && (
                <p className="text-sm text-mist"><span className="text-fog">Also accepted:</span> {host.answer_key.accepted_answers.join(', ')}</p>
              )}
              {host.answer_key.hint && <p className="text-sm text-mist"><span className="text-fog">Hint:</span> {host.answer_key.hint}</p>}
              {host.answer_key.explanation && <p className="text-sm text-mist"><span className="text-fog">Clue chain:</span> {host.answer_key.explanation}</p>}
            </Panel>
          )}
        </div>

        {/* Live controls */}
        <div className="grid content-start gap-5">
          <Panel className="grid gap-5 p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="display tabular whitespace-nowrap text-2xl font-black sm:text-3xl" data-testid="control-counter">{round ? questionCounter(round.position, total) : '—'}</p>
                <p className="text-sm text-mist" aria-live="polite" data-testid="round-status">
                  {!round ? '' : round.status === 'open' ? 'Answers open' : round.status === 'paused' ? 'Paused' : round.status === 'closed' ? 'Answers closed. Reveal when ready.' : 'Answer revealed'}
                </p>
              </div>
              {round && <CountdownRing remainingMs={remaining} durationMs={round.duration_ms} status={round.status} size={104} />}
            </div>
            {round && <TimerBar remainingMs={remaining} durationMs={round.duration_ms} status={round.status} />}

            <div className="grid grid-cols-3 gap-3 text-center">
              <Stat label="Answered" value={`${submitted}/${players}`} testId="submission-count" />
              <Stat label="Submitted" value={`${pct}%`} />
              <Stat label="Online" value={`${online}`} />
            </div>

            <div className="grid gap-2">
              {round?.status === 'open' && (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="amber" onClick={() => run(() => api.pauseRound(gameId!))} loading={busy}><Pause className="size-4" aria-hidden /> Pause</Button>
                  <Button variant="secondary" onClick={() => run(() => api.closeRound(gameId!))} disabled={busy}><Square className="size-4" aria-hidden /> Close answers</Button>
                </div>
              )}
              {round?.status === 'paused' && (
                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={() => run(() => api.resumeRound(gameId!))} loading={busy}><Play className="size-4" aria-hidden /> Resume</Button>
                  <Button variant="secondary" onClick={() => run(() => api.closeRound(gameId!))} disabled={busy}><Square className="size-4" aria-hidden /> Close answers</Button>
                </div>
              )}
              {round?.status === 'closed' && (
                <Button size="lg" variant="violet" onClick={() => run(() => api.revealRound(gameId!))} loading={busy} data-testid="reveal-answer">
                  <Eye className="size-5" aria-hidden /> Reveal the answer
                </Button>
              )}
              {round && ['closed', 'revealed'].includes(round.status) && (
                <Button size="lg" onClick={() => run(() => api.advance(gameId!, round.position))} loading={busy && round.status === 'revealed'} disabled={busy} data-testid="next-question">
                  {isLast ? <Flag className="size-5" aria-hidden /> : <SkipForward className="size-5" aria-hidden />}
                  {isLast ? 'Finish and show results' : 'Next question'}
                </Button>
              )}
              {round?.status === 'revealed' && game.settings.advance_mode === 'auto' && !isLast && (
                <p className="text-center text-sm text-fog">Moving on automatically after {game.settings.auto_advance_delay_seconds}s.</p>
              )}
              <div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3">
                <Button variant="ghost" size="sm" onClick={() => setAdjustOpen(true)}><SlidersHorizontal className="size-4" aria-hidden /> Correct a score</Button>
                <Button variant="danger" size="sm" onClick={() => setConfirmEnd(true)}>End game</Button>
              </div>
            </div>
          </Panel>

          {round && (round.status === 'revealed' || round.status === 'closed') && (
            <Panel solid className="p-5">
              <BlackoutReveal title={round.reveal?.movie_title ?? null} explanation={round.reveal?.explanation} answerLabel={round.question.industry === 'Rebus' ? 'The answer was' : undefined} />
            </Panel>
          )}

          <Submissions state={state} gameId={gameId!} onAward={(pid) => round && run(() => api.awardBonus(gameId!, round.id, pid))} />
        </div>

        {/* Leaderboard */}
        <Panel className="content-start p-5">
          <Leaderboard rows={state.leaderboard} final={false} compact />
        </Panel>
      </main>

      <ConfirmDialog
        open={confirmEnd}
        onOpenChange={setConfirmEnd}
        title="End the game now?"
        description="Everyone goes to the results screen. Only questions that have already closed count; the current question is discarded if it’s still open."
        confirmLabel="End game"
        destructive
        loading={busy}
        onConfirm={() => {
          setConfirmEnd(false);
          run(() => api.endGame(gameId!));
        }}
      />
      <AdjustScoreDialog open={adjustOpen} onOpenChange={setAdjustOpen} state={state} gameId={gameId!} />
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
      <p className="display tabular text-3xl font-black" data-testid={testId}>{value}</p>
      <p className="text-xs text-fog">{label}</p>
    </div>
  );
}

function Submissions({ state, onAward }: { state: HostState; gameId: string; onAward: (participantId: string) => void }) {
  const subs = state.host.submissions ?? [];
  const round = state.round;
  const closed = round && ['closed', 'revealed'].includes(round.status);
  const bonusOn = state.game.settings.explanation_bonus_enabled && (round?.question.explanation_bonus_points ?? 0) > 0;
  const waiting = state.players.filter((p) => !subs.some((s) => s.participant_id === p.id));
  return (
    <Panel solid className="grid gap-3 p-5">
      <h2 className="display text-2xl font-extrabold">Answers</h2>
      {subs.length === 0 ? (
        <p className="text-sm text-fog">No answers yet.</p>
      ) : (
        <ul className="grid gap-1.5" data-testid="host-submissions">
          {subs.map((s) => (
            <li key={s.participant_id} className="grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-lg bg-white/[0.03] px-3 py-2">
              {s.is_correct ? <CheckCircle2 className="size-4 text-correct" aria-label="correct" /> : <XCircle className="size-4 text-wrong" aria-label="incorrect" />}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{s.display_name}</p>
                <p className="truncate text-sm text-mist">“{s.answer}”{s.hint_used && <span className="text-amber"> with hint</span>}</p>
              </div>
              <div className="flex items-center gap-2 text-right">
                <span className="tabular text-xs text-fog">{formatDuration(s.response_ms)}</span>
                {closed && s.awarded_points !== null && <span className="tabular text-sm font-semibold text-amber">+{s.awarded_points}</span>}
                {closed && bonusOn && s.is_correct && (
                  <Button
                    size="sm"
                    variant={s.bonus_awarded ? 'ghost' : 'secondary'}
                    disabled={s.bonus_awarded}
                    onClick={() => onAward(s.participant_id)}
                    aria-label={s.bonus_awarded ? `Explanation bonus awarded to ${s.display_name}` : `Award explanation bonus to ${s.display_name}`}
                  >
                    <Award className={cn('size-4', s.bonus_awarded && 'text-amber')} aria-hidden />
                    {s.bonus_awarded ? 'Bonus' : `+${round?.question.explanation_bonus_points}`}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {round?.status === 'open' && waiting.length > 0 && (
        <p className="text-sm text-fog">Still thinking: {waiting.map((p) => p.display_name).join(', ')}</p>
      )}
    </Panel>
  );
}

function AdjustScoreDialog({ open, onOpenChange, state, gameId }: { open: boolean; onOpenChange: (v: boolean) => void; state: HostState; gameId: string }) {
  const [pid, setPid] = useState('');
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const m = useMutation({
    mutationFn: () => api.adjustScore(gameId, pid, Number(delta), reason),
    onSuccess: (r) => {
      toast.success(`Score updated. New total: ${r.total}`);
      setDelta('');
      setReason('');
      onOpenChange(false);
    },
    onError: (e) => toast.error(describeError(e)),
  });
  const n = Number(delta);
  const valid = pid && Number.isInteger(n) && n !== 0 && Math.abs(n) <= 1000 && reason.trim().length >= 3;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Correct a score" description="Every correction is recorded in the audit log with your reason.">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) m.mutate();
        }}
      >
        <Field label="Player" htmlFor="adj-player">
          <Select id="adj-player" value={pid} onChange={(e) => setPid(e.target.value)}>
            <option value="">Choose a player</option>
            {state.leaderboard.map((r) => (
              <option key={r.participant_id} value={r.participant_id}>{r.display_name} ({r.total} pts)</option>
            ))}
          </Select>
        </Field>
        <Field label="Points to add or remove" htmlFor="adj-delta" hint="Use a minus sign to remove points, e.g. -20.">
          <Input id="adj-delta" inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="20" />
        </Field>
        <Field label="Reason" htmlFor="adj-reason" hint="Required, at least 3 characters.">
          <Input id="adj-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Accepted an alternate spelling" />
        </Field>
        {state.host.corrections.length > 0 && (
          <details className="text-sm text-mist">
            <summary className="cursor-pointer">Earlier host adjustments ({state.host.corrections.length})</summary>
            <ul className="mt-2 grid gap-1">
              {state.host.corrections.map((c, i) => (
                <li key={i}>
                  {state.leaderboard.find((r) => r.participant_id === c.participant_id)?.display_name ?? 'Player'}: {c.delta > 0 ? '+' : ''}{c.delta}, {c.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
        <Button type="submit" disabled={!valid} loading={m.isPending}>Apply correction</Button>
      </form>
    </Dialog>
  );
}

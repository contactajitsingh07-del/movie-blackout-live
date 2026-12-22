import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import confetti from 'canvas-confetti';
import { AlertTriangle, CheckCircle2, Download, Hourglass, Lightbulb, MinusCircle, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { describeError, errorCode } from '@/lib/errors';
import { downloadText, resultsCsv } from '@/lib/csv';
import { formatDuration } from '@/lib/time';
import { cn } from '@/lib/cn';
import type { Results as ResultsT, ResultsPlayer } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { FullPageSpinner, StatusScreen } from '@/components/ui/status-screen';
import { TopBar } from '@/components/layout/top-bar';
import { Podium } from '@/components/game/podium';
import { Avatar, IndustryBadge } from '@/components/game/badges';

export default function Results() {
  const { gameId } = useParams<{ gameId: string }>();
  const q = useQuery({
    queryKey: ['results', gameId],
    queryFn: () => api.results(gameId!),
    retry: (n, e) => errorCode(e) === 'results_not_ready' && n < 100,
    retryDelay: 2000,
  });

  if (q.isLoading) return <FullPageSpinner label="Tallying the final scores" />;
  if (q.isError) {
    const code = errorCode(q.error);
    return (
      <StatusScreen
        icon={code === 'results_not_ready' ? <Hourglass className="size-7" /> : <AlertTriangle className="size-7" />}
        title={code === 'results_not_ready' ? 'Game still running' : 'Results unavailable'}
        tone={code === 'results_not_ready' ? 'neutral' : 'error'}
        actions={<Button asChild><Link to={code === 'results_not_ready' ? `/play/${gameId}` : '/'}>{code === 'results_not_ready' ? 'Back to the game' : 'Go home'}</Link></Button>}
      >
        {describeError(q.error)}
      </StatusScreen>
    );
  }
  return <ResultsView r={q.data!} />;
}

function pct(n: number, d: number) {
  return d ? `${Math.round((100 * n) / d)}%` : '—';
}

function ResultsView({ r }: { r: ResultsT }) {
  const winner = r.players.find((p) => p.rank === 1 && p.total > 0);
  const me = r.players.find((p) => p.participant_id === r.me);
  const showMovieStats = r.questions.some((q) => q.industry !== 'Rebus');
  const fired = useRef(false);

  useEffect(() => {
    if (!winner || fired.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    fired.current = true;
    const end = Date.now() + 1600;
    const frame = () => {
      void confetti({ particleCount: 4, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors: ['#ffb547', '#3fd8f2', '#8b6cff'], disableForReducedMotion: true });
      void confetti({ particleCount: 4, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors: ['#ffb547', '#3fd8f2', '#8b6cff'], disableForReducedMotion: true });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  }, [winner]);

  return (
    <div className="min-h-[100dvh]">
      <TopBar brandTo={r.role === 'host' ? '/host' : '/'}>
        {r.role === 'host' && (
          <>
            <Button variant="secondary" size="sm" onClick={() => downloadText(`${r.game.title.replace(/[^\w-]+/g, '-').toLowerCase()}-results.csv`, resultsCsv(r))} data-testid="export-csv">
              <Download className="size-4" aria-hidden /> Export CSV
            </Button>
            <Button asChild variant="ghost" size="sm"><Link to="/host">Your games</Link></Button>
          </>
        )}
      </TopBar>
      <main className="mx-auto grid max-w-6xl gap-8 px-4 pb-20 sm:px-6">
        <header className="grid gap-2 text-center">
          <p className="text-mist">
            {r.game.title}. {r.game.scored_count} of {r.game.question_count} questions scored
            {r.game.end_reason === 'ended_by_host' ? ' (the host ended the game early)' : ''}.
          </p>
          <h1 className="display text-6xl font-black sm:text-7xl" data-testid="winner">
            {winner ? `${winner.display_name} takes it` : 'No winner this time'}
          </h1>
          {r.players.filter((p) => p.rank === 1).length > 1 && <p className="text-amber">It’s a shared first place.</p>}
        </header>

        {r.players.length > 0 && <Podium rows={r.players} />}

        {me && <MySummary me={me} r={r} showMovieStats={showMovieStats} />}

        <Panel className="overflow-hidden p-0">
          <h2 className="display px-5 pt-5 text-3xl font-extrabold">Final leaderboard</h2>
          <div className="overflow-x-auto p-2 sm:p-4">
            <table className="w-full min-w-[46rem] text-left text-sm" data-testid="results-table">
              <thead className="text-fog">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">Rank</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Player</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Points</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Correct</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Accuracy</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Avg time</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Best streak</th>
                  {showMovieStats && <>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Hollywood</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Bollywood</th>
                  </>}
                </tr>
              </thead>
              <tbody>
                {r.players.map((p) => (
                  <tr key={p.participant_id} className={cn('border-t border-white/6', p.participant_id === r.me && 'bg-cyan/10')}>
                    <td className="display tabular px-3 py-2.5 text-xl font-black text-mist">{p.rank}</td>
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-2 font-semibold"><Avatar name={p.display_name} size={28} /> {p.display_name}</span>
                    </td>
                    <td className="display tabular px-3 py-2.5 text-right text-xl font-black text-amber">{p.total}</td>
                    <td className="tabular px-3 py-2.5 text-right">{p.correct}</td>
                    <td className="tabular px-3 py-2.5 text-right">{p.accuracy === null ? '—' : `${Math.round(p.accuracy)}%`}</td>
                    <td className="tabular px-3 py-2.5 text-right">{formatDuration(p.avg_correct_ms)}</td>
                    <td className="tabular px-3 py-2.5 text-right">{p.best_streak}</td>
                    {showMovieStats && <>
                      <td className="tabular px-3 py-2.5 text-right">{pct(p.hollywood_correct, p.hollywood_total)}</td>
                      <td className="tabular px-3 py-2.5 text-right">{pct(p.bollywood_correct, p.bollywood_total)}</td>
                    </>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel className="grid content-start gap-3 p-5">
            <h2 className="display text-3xl font-extrabold">Toughest questions</h2>
            <ol className="grid gap-2">
              {r.hardest.map((q) => (
                <li key={q.position} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-xl bg-white/[0.03] p-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{q.position}. {q.movie_title}</p>
                    <p className="truncate text-sm text-fog">{q.meme_format}</p>
                  </div>
                  <span className="tabular text-right text-sm"><span className="display text-2xl font-black text-wrong">{Math.round(q.correct_rate)}%</span> solved</span>
                </li>
              ))}
            </ol>
          </Panel>
          <Panel className="grid content-start gap-3 p-5">
            <h2 className="display text-3xl font-extrabold">Every question</h2>
            <ul className="grid max-h-[28rem] gap-1.5 overflow-y-auto pr-1">
              {r.questions.map((q) => (
                <li key={q.position} className="grid grid-cols-[2rem_1fr_auto] items-center gap-2 text-sm">
                  <span className="display tabular text-lg font-black text-fog">{q.position}</span>
                  <span className="truncate">{q.movie_title} <span className="text-fog">({q.industry})</span></span>
                  <span className="tabular text-mist">{q.correct}/{q.players}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </main>
    </div>
  );
}

function MySummary({ me, r, showMovieStats }: { me: ResultsPlayer; r: ResultsT; showMovieStats: boolean }) {
  return (
    <Panel className="grid gap-5 p-5 sm:p-6" data-testid="my-summary">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="display text-4xl font-black">Your game</h2>
        <p className="display tabular text-5xl font-black text-amber">#{me.rank} <span className="text-3xl text-ink">{me.total} pts</span></p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Correct', `${me.correct} of ${me.scored_rounds}`],
          ['Accuracy', me.accuracy === null ? '—' : `${Math.round(me.accuracy)}%`],
          ['Avg correct time', formatDuration(me.avg_correct_ms)],
          ['Best streak', String(me.best_streak)],
          ...(showMovieStats ? [
            ['Hollywood', pct(me.hollywood_correct, me.hollywood_total)],
            ['Bollywood', pct(me.bollywood_correct, me.bollywood_total)],
          ] : []),
          ['Hints used', String(me.hints_used)],
          ['Bonus points', String(me.bonus)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-white/[0.04] p-3">
            <dt className="text-xs text-fog">{k}</dt>
            <dd className="display tabular text-2xl font-black">{v}</dd>
          </div>
        ))}
      </dl>
      {r.my_questions && (
        <ol className="grid gap-1.5" aria-label="Your answers, question by question">
          {r.my_questions.map((q) => (
            <li key={q.position} className="grid grid-cols-[2rem_auto_1fr_auto] items-center gap-2.5 rounded-lg bg-white/[0.03] px-3 py-2 text-sm">
              <span className="display tabular text-lg font-black text-fog">{q.position}</span>
              {q.is_correct ? <CheckCircle2 className="size-4 text-correct" aria-label="correct" /> : q.answered ? <XCircle className="size-4 text-wrong" aria-label="incorrect" /> : <MinusCircle className="size-4 text-fog" aria-label="no answer" />}
              <span className="min-w-0">
                <span className="block truncate font-semibold">{q.movie_title}</span>
                {!q.is_correct && q.answer && <span className="block truncate text-fog">You said “{q.answer}”</span>}
              </span>
              <span className="flex items-center gap-2">
                {q.hint_used && <Lightbulb className="size-4 text-amber" aria-label="hint used" />}
                <span className="scale-75 origin-right max-sm:hidden"><IndustryBadge industry={q.industry} /></span>
                <span className="tabular w-10 text-right font-semibold text-amber">+{q.points}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

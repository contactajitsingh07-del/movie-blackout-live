import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, PauseCircle } from 'lucide-react';
import { env } from '@/lib/env';
import { describeError } from '@/lib/errors';
import { useGameSync } from '@/hooks/useGameSync';
import { useCountdown } from '@/hooks/useCountdown';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { FullPageSpinner, StatusScreen } from '@/components/ui/status-screen';
import { Brand } from '@/components/layout/brand';
import { QuestionStage } from '@/components/game/question-stage';
import { CountdownRing, TimerBar } from '@/components/game/countdown';
import { Leaderboard } from '@/components/game/leaderboard';
import { Podium } from '@/components/game/podium';
import { BlackoutReveal } from '@/components/game/blackout-reveal';
import { Avatar } from '@/components/game/badges';
import { ConnectionPill } from '@/components/game/connection-pill';

/**
 * Audience screen for screen-sharing. It uses the public state payload only
 * (no answer key), so it is safe to put on a projector.
 */
export default function Display() {
  const { gameId } = useParams<{ gameId: string }>();
  const { state, error, offsetMs, connection } = useGameSync(gameId, 'display');
  const remaining = useCountdown(state?.round, offsetMs);

  if (error && !state)
    return (
      <StatusScreen icon={<AlertTriangle className="size-7" />} title="Can’t show this game" tone="error" actions={<Button asChild><Link to="/host">Your games</Link></Button>}>
        {describeError(error)}
      </StatusScreen>
    );
  if (!state) return <FullPageSpinner />;

  const { game, round } = state;
  const url = `${env.publicOrigin}/join?code=${game.room_code}`;

  return (
    <div className="min-h-[100dvh] px-6 py-5 lg:px-10">
      <header className="mb-6 flex items-center justify-between gap-4">
        <Brand className="text-3xl" />
        <div className="flex items-center gap-4">
          <span className="display tabular text-3xl font-black tracking-[0.15em] text-cyan">{game.room_code}</span>
          <ConnectionPill status={connection} />
        </div>
      </header>

      {game.status === 'lobby' || game.status === 'draft' ? (
        <div className="grid gap-10 lg:grid-cols-[auto_1fr] lg:items-center">
          <Panel className="grid justify-items-center gap-5 p-8">
            <div className="rounded-2xl bg-white p-4">
              <QRCodeSVG value={url} size={280} level="M" aria-label={`QR code for ${url}`} />
            </div>
            <p className="text-xl text-mist">{env.publicOrigin.replace(/^https?:\/\//, '')}/join</p>
            <p className="display tabular text-8xl font-black tracking-[0.12em] text-cyan">{game.room_code}</p>
          </Panel>
          <div className="grid gap-6">
            <h1 className="display text-7xl font-black">{game.title}</h1>
            <p className="display text-4xl font-extrabold text-amber">{state.players.length} player{state.players.length === 1 ? '' : 's'} in</p>
            <ul className="flex flex-wrap gap-3">
              {state.players.map((p) => (
                <li key={p.id} className="flex items-center gap-2 rounded-xl bg-white/[0.05] py-2 pr-4 pl-2 text-xl font-semibold ring-1 ring-white/10">
                  <Avatar name={p.display_name} size={40} /> {p.display_name}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : game.status === 'completed' || game.status === 'cancelled' ? (
        <div className="grid gap-10">
          <h1 className="display text-center text-7xl font-black">Final standings</h1>
          <Podium rows={state.leaderboard} />
          <div className="mx-auto w-full max-w-3xl">
            <Leaderboard rows={state.leaderboard} final limit={10} />
          </div>
        </div>
      ) : round ? (
        <div className="grid gap-8 xl:grid-cols-[1fr_24rem]">
          <div className="grid content-start gap-6">
            <div className="flex items-center gap-6">
              <div className="flex-1"><TimerBar remainingMs={remaining} durationMs={round.duration_ms} status={round.status} /></div>
              <CountdownRing remainingMs={remaining} durationMs={round.duration_ms} status={round.status} size={140} />
            </div>
            <QuestionStage question={round.question} total={game.question_count} gameId={game.id} large />
            {round.status === 'paused' && (
              <p className="flex items-center gap-3 text-3xl text-amber"><PauseCircle className="size-9" aria-hidden /> Paused</p>
            )}
            {(round.status === 'closed' || round.status === 'revealed') && (
              <Panel className="p-6">
                <BlackoutReveal title={round.reveal?.movie_title ?? null} explanation={round.reveal?.explanation} answerLabel={round.question.industry === 'Rebus' ? 'The answer was' : undefined} large />
              </Panel>
            )}
          </div>
          <aside className="grid content-start gap-6">
            <Panel className="p-6 text-center">
              <p className="display tabular text-7xl font-black text-amber">{round.submission_count}<span className="text-4xl text-fog">/{state.players.length}</span></p>
              <p className="text-xl text-mist">answers in</p>
            </Panel>
            <Panel className="p-5">
              <Leaderboard rows={state.leaderboard} final={false} limit={8} compact showStats={false} />
            </Panel>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

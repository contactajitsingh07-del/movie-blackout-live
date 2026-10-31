import { Link, useParams } from 'react-router-dom';
import { Trophy, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { FullPageSpinner } from '@/components/ui/status-screen';
import { ConnectionPill } from '@/components/game/connection-pill';
import { Avatar } from '@/components/game/badges';
import { Brand } from '@/components/layout/brand';
import { CATALOG } from '@shared/deck/catalog';
import { useDeck, usePhaseClock } from '@/deck/useDeck';
import { Note, ScoreList } from '@/deck/components/kit';
import { FinalResults, GameBadge, PausedBanner, SessionError, Stage } from '@/deck/components/session';

export default function PlaySession() {
  const { id } = useParams<{ id: string }>();
  const deck = useDeck(id, 'player');
  const clock = usePhaseClock(deck.view, deck.offsetMs);
  if (deck.error && !deck.view) return <SessionError error={deck.error} home="/join" />;
  const view = deck.view;
  if (!view) return <FullPageSpinner label="Joining" />;
  const meta = CATALOG[view.gameId];
  const mine = view.scores.find((s) => s.id === view.me?.id);

  return (
    <div className="min-h-[100dvh]">
      <header className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
        <Brand className="text-xl" />
        <div className="flex items-center gap-2">
          {view.status === 'playing' && mine && (
            <span className="display tabular rounded-lg bg-amber/10 px-2.5 py-1 text-xl font-black text-amber" aria-label={`${mine.score} points`} data-testid="my-score">
              {mine.score}
            </span>
          )}
          <ConnectionPill status={deck.connection} />
        </div>
      </header>
      <main className="mx-auto grid max-w-3xl gap-4 px-4 pb-16">
        <div className="flex items-center justify-between gap-3">
          <GameBadge view={view} />
          {view.me && (
            <span className="flex items-center gap-2 text-sm text-mist">
              <Avatar name={view.me.name} size={24} /> {view.me.name}
            </span>
          )}
        </div>
        {!view.hostOnline && view.status !== 'finished' && (
          <Note tone="warn">
            <WifiOff className="mr-1.5 inline size-4" aria-hidden /> The host’s screen looks disconnected. The game keeps its timing; hang tight.
          </Note>
        )}

        {view.status === 'lobby' && (
          <Panel className="grid gap-5 p-6" data-testid="player-lobby">
            <div>
              <p className="text-sm text-fog">You’re in!</p>
              <h1 className="display text-5xl font-black">{view.title}</h1>
            </div>
            <div className="flex items-center gap-3">
              <span className="size-3 animate-ping rounded-full bg-cyan" aria-hidden />
              <p className="text-mist">Waiting for the host to start · {view.players.length} joined</p>
            </div>
            <div className="grid gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-fog">How to play</h2>
              <ol className="grid list-decimal gap-1.5 pl-5 text-mist">
                {meta.howToPlay.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
          </Panel>
        )}

        {view.status === 'playing' && !!view.game && (
          <Panel className="grid gap-5 p-4 sm:p-6">
            {view.paused && <PausedBanner />}
            <Stage view={view as never} role="player" act={deck.act} host={async () => undefined} clock={clock} />
          </Panel>
        )}

        {view.status === 'playing' && (
          <details className="rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/10">
            <summary className="cursor-pointer font-semibold">Scores</summary>
            <div className="mt-3">
              <ScoreList rows={view.scores} meId={view.me?.id} limit={8} />
            </div>
          </details>
        )}

        {(view.status === 'finished' || view.status === 'cancelled') && (
          <Panel className="grid gap-6 p-6">
            {mine && (
              <div className="text-center" data-testid="my-result">
                <Trophy className="mx-auto size-8 text-amber" aria-hidden />
                <p className="display mt-2 text-6xl font-black">#{mine.rank}</p>
                <p className="text-mist">
                  {mine.score} points · {view.players.length} players
                </p>
              </div>
            )}
            {!!view.game && (view.gameId === 'mafia' || view.gameId === 'spy-grid') && (
              <Stage view={view as never} role="player" act={deck.act} host={async () => undefined} clock={clock} />
            )}
            <FinalResults view={view} meId={view.me?.id} />
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link to="/join">Join the next game</Link>
              </Button>
              <Button asChild variant="ghost">
                <Link to="/league">Lunch League</Link>
              </Button>
            </div>
          </Panel>
        )}
      </main>
    </div>
  );
}

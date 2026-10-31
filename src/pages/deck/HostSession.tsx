import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FastForward, MonitorPlay, Pause, Play, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { ConfirmDialog } from '@/components/ui/dialog';
import { FullPageSpinner } from '@/components/ui/status-screen';
import { TopBar } from '@/components/layout/top-bar';
import { ConnectionPill } from '@/components/game/connection-pill';
import { CATALOG, CATALOG_ORDER } from '@shared/deck/catalog';
import { useDeck, usePhaseClock } from '@/deck/useDeck';
import { ScoreList, errorText } from '@/deck/components/kit';
import { FinalResults, GameBadge, JoinCard, LobbyPlayers, PausedBanner, SessionError, Stage } from '@/deck/components/session';
import { GameCard } from '@/deck/components/GameCard';
import { hostPath } from './GameInfo';

export default function HostSession() {
  const { id } = useParams<{ id: string }>();
  const deck = useDeck(id, 'host');
  const clock = usePhaseClock(deck.view, deck.offsetMs);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [kick, setKick] = useState<{ id: string; name: string } | null>(null);

  if (deck.error && !deck.view) return <SessionError error={deck.error} home="/host" />;
  const view = deck.view;
  if (!view) return <FullPageSpinner label="Opening the room" />;
  const meta = CATALOG[view.gameId];

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const enough = view.players.length >= meta.minPlayers;
  const display = (
    <Button asChild variant="secondary" size="sm">
      <a href={`/display/deck/${view.id}`} target="_blank" rel="noreferrer" data-testid="open-display">
        <MonitorPlay className="size-4" aria-hidden /> Big screen
      </a>
    </Button>
  );

  return (
    <div className="min-h-[100dvh]">
      <TopBar brandTo="/host">
        <ConnectionPill status={deck.connection} />
        {display}
      </TopBar>
      <main className="mx-auto grid max-w-7xl gap-6 px-4 pb-16 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <GameBadge view={view} size="lg" />
            <h1 className="display text-4xl font-black sm:text-5xl">{view.title}</h1>
          </div>
          {view.status === 'playing' && (
            <div className="flex flex-wrap gap-2" data-testid="host-controls">
              {view.paused ? (
                <Button onClick={() => run('resume', () => deck.host({ type: 'resume' }))} loading={busy === 'resume'}>
                  <Play className="size-4" aria-hidden /> Resume
                </Button>
              ) : (
                <Button variant="amber" onClick={() => run('pause', () => deck.host({ type: 'pause' }))} loading={busy === 'pause'}>
                  <Pause className="size-4" aria-hidden /> Pause
                </Button>
              )}
              <Button variant="secondary" disabled={view.paused} onClick={() => run('skip', () => deck.host({ type: 'skip' }))} loading={busy === 'skip'} data-testid="host-skip">
                <FastForward className="size-4" aria-hidden /> Next
              </Button>
              <Button variant="danger" onClick={() => setConfirmEnd(true)}>
                <Square className="size-4" aria-hidden /> End game
              </Button>
            </div>
          )}
        </div>

        {view.status === 'lobby' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel className="grid min-w-0 content-start gap-6 p-6 sm:p-8">
              <JoinCard code={view.code} />
              <div className="grid gap-2">
                <Button size="lg" disabled={!enough} loading={busy === 'start'} onClick={() => run('start', () => deck.host({ type: 'start' }))} data-testid="start-session">
                  <Play className="size-5" aria-hidden /> Start {meta.name}
                </Button>
                <p className="text-sm text-mist">
                  {enough ? `${view.players.length} player${view.players.length === 1 ? '' : 's'} ready.` : `Needs at least ${meta.minPlayers} player${meta.minPlayers === 1 ? '' : 's'} to start.`}{' '}
                  {meta.lateJoin ? 'Latecomers can still join after you start.' : 'Nobody can join once it starts.'}
                </p>
              </div>
            </Panel>
            <Panel className="min-w-0 p-6 sm:p-8">
              <LobbyPlayers view={view} onKick={(pid, name) => setKick({ id: pid, name })} />
            </Panel>
          </div>
        )}

        {view.status === 'playing' && !!view.game && (
          <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
            <Panel className="grid content-start gap-5 p-5 sm:p-7">
              {view.paused && <PausedBanner />}
              <Stage view={view as never} role="host" act={async () => undefined} host={deck.host} clock={clock} />
            </Panel>
            <div className="grid content-start gap-4">
              <Panel solid className="p-5">
                <ScoreList rows={view.scores} limit={10} />
              </Panel>
              <Panel solid className="grid gap-3 p-5">
                <p className="text-sm text-mist">
                  Room code <span className="display tabular text-xl font-black tracking-[0.15em] text-cyan">{view.code}</span>
                </p>
                <LobbyPlayers view={view} onKick={(pid, name) => setKick({ id: pid, name })} />
              </Panel>
            </div>
          </div>
        )}

        {(view.status === 'finished' || view.status === 'cancelled') && (
          <div className="grid gap-10">
            <Panel className="p-6 sm:p-10">
              <FinalResults view={view} />
            </Panel>
            <section className="grid gap-4">
              <h2 className="display text-4xl font-black">Play something else</h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {CATALOG_ORDER.filter((g) => g !== view.gameId)
                  .slice(0, 4)
                  .map((g) => (
                    <li key={g} className="grid">
                      <GameCard meta={CATALOG[g]} to={hostPath(CATALOG[g])} />
                    </li>
                  ))}
              </ul>
              <Button asChild variant="ghost" className="w-fit">
                <Link to="/host">See the full deck</Link>
              </Button>
            </section>
          </div>
        )}
      </main>
      <ConfirmDialog
        open={confirmEnd}
        onOpenChange={setConfirmEnd}
        title="End the game now?"
        description="Scores are frozen as they are and the results screen opens for everyone."
        confirmLabel="End game"
        destructive
        loading={busy === 'end'}
        onConfirm={() => run('end', () => deck.host({ type: 'end' })).then(() => setConfirmEnd(false))}
      />
      <ConfirmDialog
        open={!!kick}
        onOpenChange={(o) => !o && setKick(null)}
        title={`Remove ${kick?.name}?`}
        description="They’ll be taken out of this game and can’t rejoin it."
        confirmLabel="Remove player"
        destructive
        loading={busy === 'kick'}
        onConfirm={() => kick && run('kick', () => deck.host({ type: 'kick', playerId: kick.id })).then(() => setKick(null))}
      />
    </div>
  );
}

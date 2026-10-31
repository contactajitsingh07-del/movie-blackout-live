import { useParams } from 'react-router-dom';
import { Maximize } from 'lucide-react';
import { FullPageSpinner } from '@/components/ui/status-screen';
import { Panel } from '@/components/ui/panel';
import { Brand } from '@/components/layout/brand';
import { ConnectionPill } from '@/components/game/connection-pill';
import { CATALOG } from '@shared/deck/catalog';
import { useDeck, usePhaseClock } from '@/deck/useDeck';
import { ScoreList } from '@/deck/components/kit';
import { FinalResults, GameBadge, JoinCard, LobbyPlayers, PausedBanner, SessionError, Stage } from '@/deck/components/session';

/** The screen the host shares on the call or the TV. Never shows secrets. */
export default function DisplaySession() {
  const { id } = useParams<{ id: string }>();
  const deck = useDeck(id, 'display');
  const clock = usePhaseClock(deck.view, deck.offsetMs);
  if (deck.error && !deck.view) return <SessionError error={deck.error} home="/host" />;
  const view = deck.view;
  if (!view) return <FullPageSpinner label="Loading the big screen" />;
  const meta = CATALOG[view.gameId];
  const sideScores = view.status === 'playing' && !['mafia', 'tambola'].includes(view.gameId);

  return (
    <div className="min-h-[100dvh]">
      <header className="flex items-center justify-between gap-3 px-6 py-4">
        <div className="flex items-center gap-5">
          <Brand />
          <GameBadge view={view} size="lg" />
        </div>
        <div className="flex items-center gap-3">
          {view.status !== 'lobby' && (
            <span className="text-mist">
              Join with <span className="display tabular text-2xl font-black tracking-[0.15em] text-cyan">{view.code}</span>
            </span>
          )}
          <ConnectionPill status={deck.connection} />
          <button type="button" className="rounded-lg p-2 text-mist hover:bg-white/10 hover:text-ink" aria-label="Full screen" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}>
            <Maximize className="size-5" aria-hidden />
          </button>
        </div>
      </header>
      <main className="grid gap-6 px-6 pb-10">
        {view.status === 'lobby' && (
          <div className="mx-auto grid w-full max-w-7xl gap-8 lg:grid-cols-[1.1fr_1fr]">
            <Panel className="grid min-w-0 content-start gap-8 p-8">
              <h1 className="display text-7xl font-black">{meta.name}</h1>
              <JoinCard code={view.code} compact />
              <ol className="grid gap-2 text-xl text-mist">
                {meta.howToPlay.map((s, i) => (
                  <li key={s} className="flex gap-3">
                    <span className="display font-black" style={{ color: meta.accent }}>
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
            </Panel>
            <Panel className="min-w-0 p-8">
              <LobbyPlayers view={view} />
            </Panel>
          </div>
        )}
        {view.status === 'playing' && !!view.game && (
          <div className={sideScores ? 'grid gap-6 2xl:grid-cols-[1fr_22rem]' : 'grid'}>
            <Panel className="grid content-start gap-5 p-6 sm:p-8">
              {view.paused && <PausedBanner />}
              <Stage view={view as never} role="display" act={async () => undefined} host={async () => undefined} clock={clock} />
            </Panel>
            {sideScores && (
              <Panel solid className="hidden content-start p-6 2xl:grid">
                <ScoreList rows={view.scores} limit={10} />
              </Panel>
            )}
          </div>
        )}
        {(view.status === 'finished' || view.status === 'cancelled') && (
          <Panel className="mx-auto w-full max-w-5xl p-10">
            <h1 className="display mb-8 text-center text-6xl font-black">{view.title}</h1>
            <FinalResults view={view}>
              {!!view.game && (view.gameId === 'mafia' || view.gameId === 'spy-grid') && <Stage view={view as never} role="display" act={async () => undefined} host={async () => undefined} clock={clock} />}
            </FinalResults>
          </Panel>
        )}
      </main>
    </div>
  );
}

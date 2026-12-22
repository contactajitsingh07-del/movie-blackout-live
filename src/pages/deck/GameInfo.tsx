import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { TopBar } from '@/components/layout/top-bar';
import { CATALOG, type GameMeta } from '@shared/deck/catalog';
import { GameIcon } from '@/deck/components/kit';
import NotFound from '@/pages/NotFound';

export function hostPath(meta: GameMeta) {
  if (meta.id === 'movie-blackout') return '/host/games/new';
  if (meta.id === 'rebus') return '/host/games/new/rebus';
  return `/host/deck/new/${meta.id}`;
}

export default function GameInfo() {
  const { gameId } = useParams<{ gameId: string }>();
  const meta = CATALOG[gameId as keyof typeof CATALOG];
  if (!meta) return <NotFound />;
  return (
    <div className="min-h-[100dvh]">
      <TopBar />
      <main className="mx-auto grid max-w-4xl gap-8 px-4 pt-4 pb-20 sm:px-6">
        <Link to="/" className="flex w-fit items-center gap-1 text-sm text-mist hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden /> All games
        </Link>
        <div className="flex flex-wrap items-center gap-5">
          <span className="grid size-20 place-items-center rounded-3xl" style={{ background: `${meta.accent}26`, color: meta.accent, boxShadow: `inset 0 0 0 1px ${meta.accent}77` }}>
            <GameIcon name={meta.icon} className="size-10" />
          </span>
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-fog">{meta.category}</p>
            <h1 className="display text-6xl font-black sm:text-7xl">{meta.name}</h1>
          </div>
        </div>
        <p className="max-w-2xl text-xl text-mist">{meta.description}</p>
        <p className="flex flex-wrap gap-x-6 gap-y-2 text-mist">
          <span className="flex items-center gap-2">
            <Users className="size-5 text-cyan" aria-hidden /> {meta.minPlayers}–{meta.maxPlayers} players{meta.teams ? ', two teams' : ''}
          </span>
          <span className="flex items-center gap-2">
            <Clock className="size-5 text-cyan" aria-hidden /> About {meta.minutes} minutes
          </span>
        </p>
        <Panel className="grid gap-4 p-6">
          <h2 className="display text-3xl font-extrabold">How to play</h2>
          <ol className="grid gap-3">
            {meta.howToPlay.map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="display w-6 shrink-0 text-2xl font-black" style={{ color: meta.accent }}>
                  {i + 1}
                </span>
                <span className="text-mist">{s}</span>
              </li>
            ))}
          </ol>
        </Panel>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to={hostPath(meta)} data-testid="host-this-game">
              Host {meta.name}
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link to="/join">I have a room code</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}

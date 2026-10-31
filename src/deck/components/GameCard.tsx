import { Link } from 'react-router-dom';
import { Clock, Users } from 'lucide-react';
import type { GameMeta } from '@shared/deck/catalog';
import { GameIcon } from './kit';

export function GameCard({ meta, to }: { meta: GameMeta; to: string }) {
  return (
    <Link
      to={to}
      data-testid={`game-card-${meta.id}`}
      className="group relative grid gap-4 overflow-hidden rounded-[var(--radius-panel)] bg-[#12182d] p-5 ring-1 ring-white/[0.07] transition hover:-translate-y-0.5 hover:ring-white/20 focus-visible:ring-cyan"
    >
      <span aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-44 rounded-full opacity-20 blur-2xl transition group-hover:opacity-35" style={{ background: meta.accent }} />
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-12 place-items-center rounded-2xl" style={{ background: `${meta.accent}22`, color: meta.accent, boxShadow: `inset 0 0 0 1px ${meta.accent}66` }}>
          <GameIcon name={meta.icon} className="size-6" />
        </span>
        <span className="rounded-md px-2 py-0.5 text-xs font-semibold text-mist ring-1 ring-white/15">{meta.category}</span>
      </div>
      <div>
        <h3 className="display text-3xl font-black">{meta.name}</h3>
        <p className="mt-1 text-mist">{meta.tagline}</p>
      </div>
      <p className="mt-auto flex flex-wrap gap-x-4 gap-y-1 text-sm text-fog">
        <span className="flex items-center gap-1.5">
          <Users className="size-4" aria-hidden /> {meta.minPlayers}–{meta.maxPlayers}
        </span>
        <span className="flex items-center gap-1.5">
          <Clock className="size-4" aria-hidden /> {meta.minutes} min
        </span>
        {meta.teams && <span>Teams</span>}
      </p>
    </Link>
  );
}

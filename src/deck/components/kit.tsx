import { useState, type CSSProperties, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Brush,
  Check,
  Clapperboard,
  Crown,
  Gamepad2,
  Grid3x3,
  MapPin,
  Moon,
  Pause,
  PencilLine,
  Puzzle,
  Skull,
  Split,
  Ticket,
  Trophy,
  UtensilsCrossed,
  VenetianMask,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { describeError } from '@/lib/errors';
import { type HostAction, type ScoreRow, type SessionView } from '@shared/deck/protocol';
import { Avatar } from '@/components/game/badges';

// ---------------------------------------------------------------------------
// Shared contract for every game's stage component.

export type StageProps<G = any> = {
  view: SessionView<G> & { game: G };
  /** Who is looking: a phone, the host's control room, or the big screen. */
  role: 'player' | 'host' | 'display';
  act: (action: Record<string, unknown>) => Promise<unknown>;
  host: (action: HostAction) => Promise<unknown>;
  clock: { remaining: number; total: number; active: boolean; paused: boolean };
};

export function errorText(e: unknown): string {
  return describeError(e);
}

/** Wraps an action with a pending flag and a toast on failure. */
export function useSend(fn: (a: Record<string, unknown>) => Promise<unknown>) {
  const [pending, setPending] = useState(false);
  const send = async (action: Record<string, unknown>, opts: { quiet?: boolean } = {}) => {
    setPending(true);
    try {
      await fn(action);
      return true;
    } catch (e) {
      if (!opts.quiet) toast.error(errorText(e));
      return false;
    } finally {
      setPending(false);
    }
  };
  return { send, pending };
}

// Explicit map keeps the bundle to the icons the catalog actually uses.
const GAME_ICONS: Record<string, LucideIcon> = { Brush, Clapperboard, Grid3x3, MapPin, Moon, PencilLine, Puzzle, Skull, Split, Ticket, UtensilsCrossed, VenetianMask, Zap };

export function GameIcon({ name, className, style }: { name: string; className?: string; style?: CSSProperties }) {
  const Icon = GAME_ICONS[name] ?? Gamepad2;
  return <Icon className={className} style={style} aria-hidden />;
}

// ---------------------------------------------------------------------------
// Timer

export function PhaseTimer({ clock, size = 84, label }: { clock: StageProps['clock']; size?: number; label?: string }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const frac = clock.total > 0 ? Math.min(1, Math.max(0, clock.remaining / clock.total)) : 0;
  const secs = Math.ceil(clock.remaining / 1000);
  const warn = clock.active && clock.remaining <= 5000;
  const color = clock.paused ? 'stroke-amber' : warn ? 'stroke-wrong' : 'stroke-cyan';
  return (
    <div
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={clock.paused ? `Paused, ${secs} seconds left` : `${secs} seconds left${label ? ` to ${label}` : ''}`}
      data-testid="phase-timer"
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} className="fill-night/60 stroke-white/10" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          className={cn(color, 'transition-[stroke-dashoffset] duration-300 ease-linear')}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
        />
      </svg>
      <span aria-hidden className={cn('display tabular relative font-black', warn ? 'text-wrong' : clock.paused ? 'text-amber' : 'text-ink')} style={{ fontSize: size * 0.38 }}>
        {clock.paused ? <Pause className="size-[0.8em]" /> : secs}
      </span>
    </div>
  );
}

export function TimerStrip({ clock }: { clock: StageProps['clock'] }) {
  const frac = clock.total > 0 ? Math.min(1, Math.max(0, clock.remaining / clock.total)) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8" aria-hidden>
      <div
        className={cn('h-full rounded-full transition-[width] duration-300 ease-linear', clock.paused ? 'bg-amber' : clock.remaining <= 5000 ? 'bg-wrong' : 'bg-cyan')}
        style={{ width: `${frac * 100}%` }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout helpers

export function StageHeader({ kicker, title, clock, right }: { kicker?: ReactNode; title?: ReactNode; clock?: StageProps['clock']; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        {kicker && <p className="text-sm font-semibold uppercase tracking-[0.14em] text-fog">{kicker}</p>}
        {title && <h2 className="display mt-1 text-[clamp(2rem,6vw,3.6rem)] font-black leading-[0.95] text-balance">{title}</h2>}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {right}
        {clock && clock.total > 0 && <PhaseTimer clock={clock} />}
      </div>
    </div>
  );
}

export function Note({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'good' | 'bad' | 'warn'; className?: string }) {
  const cls = {
    neutral: 'bg-white/[0.05] text-mist ring-white/10',
    good: 'bg-correct/10 text-correct ring-correct/30',
    bad: 'bg-wrong/10 text-wrong ring-wrong/30',
    warn: 'bg-amber/10 text-amber ring-amber/30',
  }[tone];
  return <div className={cn('rounded-xl px-4 py-3 ring-1', cls, className)}>{children}</div>;
}

export function Waiting({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 py-10 text-center">
      <span className="size-3 animate-ping rounded-full bg-cyan" aria-hidden />
      <p className="display text-3xl font-extrabold">{title}</p>
      {children && <div className="max-w-md text-mist">{children}</div>}
    </div>
  );
}

/** Progress dots: "7 of 13 answered". */
export function Tally({ done, total, label = 'answered' }: { done: number; total: number; label?: string }) {
  return (
    <p className="tabular text-sm font-semibold text-mist" aria-live="polite">
      <span className="text-ink">{done}</span> of {total} {label}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Multiple choice

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function OptionGrid({
  options,
  chosen,
  correct,
  disabled,
  onPick,
  big,
}: {
  options: string[];
  chosen: number | null;
  correct: number | null;
  disabled?: boolean;
  onPick?: (i: number) => void;
  big?: boolean;
}) {
  return (
    <div className={cn('grid gap-3', options.length > 2 && 'sm:grid-cols-2')} role="group" aria-label="Answer options">
      {options.map((o, i) => {
        const isChosen = chosen === i;
        const isCorrect = correct === i;
        const isWrong = correct !== null && isChosen && !isCorrect;
        return (
          <button
            key={`${i}-${o}`}
            type="button"
            disabled={disabled || !onPick}
            onClick={() => onPick?.(i)}
            aria-pressed={isChosen}
            data-testid={`option-${i}`}
            className={cn(
              'group flex min-h-16 items-center gap-4 rounded-2xl px-4 py-3 text-left ring-1 transition',
              big ? 'text-2xl' : 'text-lg',
              isCorrect
                ? 'bg-correct/15 text-ink ring-correct/60'
                : isWrong
                  ? 'bg-wrong/15 text-ink ring-wrong/60'
                  : isChosen
                    ? 'bg-cyan/15 ring-cyan/70'
                    : 'bg-white/[0.05] ring-white/12 enabled:hover:bg-white/[0.09]',
              (disabled || !onPick) && !isChosen && !isCorrect && 'opacity-80',
            )}
          >
            <span
              className={cn(
                'display grid size-10 shrink-0 place-items-center rounded-xl text-xl font-black',
                isCorrect ? 'bg-correct text-night' : isWrong ? 'bg-wrong text-night' : isChosen ? 'bg-cyan text-night' : 'bg-white/10 text-mist',
              )}
              aria-hidden
            >
              {isCorrect ? <Check className="size-5" /> : LETTERS[i]}
            </span>
            <span className="font-semibold">{o}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scores

export function ScoreList({ rows, meId, limit, title = 'Scores', final }: { rows: ScoreRow[]; meId?: string | null; limit?: number; title?: string; final?: boolean }) {
  const reduce = useReducedMotion();
  const shown = limit ? rows.slice(0, limit) : rows;
  const me = meId ? rows.find((r) => r.id === meId) : undefined;
  return (
    <section className="grid gap-3" aria-label={title} data-testid="scores">
      <div className="flex items-baseline justify-between">
        <h3 className="display text-2xl font-extrabold">{title}</h3>
        {final !== undefined && (
          <span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold ring-1', final ? 'text-amber ring-amber/40' : 'text-fog ring-white/15')}>{final ? 'Final' : 'Live'}</span>
        )}
      </div>
      <ol className="grid gap-1.5">
        {shown.map((r) => (
          <motion.li
            layout={!reduce}
            key={r.id}
            className={cn('flex items-center gap-3 rounded-xl px-3 py-2', r.id === meId ? 'bg-cyan/12 ring-1 ring-cyan/40' : 'bg-white/[0.03]')}
          >
            <span className="display tabular w-7 text-center text-xl font-black text-fog">{r.rank}</span>
            <Avatar name={r.name} size={30} />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {r.name}
              {r.id === meId && <span className="ml-1.5 text-xs text-cyan">(you)</span>}
            </span>
            {r.team && <TeamDot team={r.team} />}
            <span className="display tabular text-2xl font-black text-amber">{r.score}</span>
          </motion.li>
        ))}
      </ol>
      {me && limit && !shown.includes(me) && (
        <p className="rounded-xl bg-cyan/10 px-3 py-2 text-sm text-cyan">
          You’re #{me.rank} with {me.score} points
        </p>
      )}
    </section>
  );
}

export function TeamDot({ team }: { team: 'red' | 'blue' }) {
  return <span className={cn('size-2.5 rounded-full', team === 'red' ? 'bg-[#ff5d6c]' : 'bg-[#4f7cff]')} aria-label={`${team} team`} />;
}

export function DeckPodium({ rows }: { rows: ScoreRow[] }) {
  const reduce = useReducedMotion();
  const top = rows.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean) as ScoreRow[];
  const heights: Record<number, string> = { 0: 'h-40 sm:h-52', 1: 'h-28 sm:h-36', 2: 'h-20 sm:h-28' };
  return (
    <div className="flex items-end justify-center gap-3 sm:gap-5" data-testid="podium" aria-label="Top three">
      {order.map((r, i) => {
        const place = top.indexOf(r);
        return (
          <motion.div
            key={r.id}
            initial={reduce ? false : { opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduce ? 0 : [0.4, 0.9, 0.15][i], type: 'spring', stiffness: 200, damping: 22 }}
            className="grid w-28 justify-items-center gap-2 sm:w-40"
          >
            {place === 0 && <Trophy className="size-8 text-amber" aria-hidden />}
            <Avatar name={r.name} size={place === 0 ? 64 : 48} />
            <p className="max-w-full truncate text-center font-semibold">{r.name}</p>
            <p className="display tabular text-3xl font-black text-amber">{r.score}</p>
            <div className={cn('glass grid w-full place-items-start justify-center rounded-t-2xl pt-3', heights[place])}>
              <span className="display text-4xl font-black text-mist">{r.rank}</span>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export function PlayerChips({ players, highlight, dim, className }: { players: { id: string; name: string; online?: boolean }[]; highlight?: Set<string>; dim?: Set<string>; className?: string }) {
  return (
    <ul className={cn('flex flex-wrap gap-2', className)}>
      {players.map((p) => (
        <li
          key={p.id}
          className={cn(
            'flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm ring-1',
            highlight?.has(p.id) ? 'bg-correct/12 ring-correct/40' : 'bg-white/[0.04] ring-white/10',
            dim?.has(p.id) && 'opacity-40',
          )}
        >
          <Avatar name={p.name} size={24} />
          <span className="max-w-[10rem] truncate">{p.name}</span>
          {highlight?.has(p.id) && <Check className="size-3.5 text-correct" aria-label="done" />}
        </li>
      ))}
    </ul>
  );
}

export function WinnerBanner({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-2xl bg-amber/10 px-6 py-6 text-center ring-1 ring-amber/30">
      <Crown className="size-9 text-amber" aria-hidden />
      <p className="display text-4xl font-black">{title}</p>
      {children && <div className="text-mist">{children}</div>}
    </div>
  );
}

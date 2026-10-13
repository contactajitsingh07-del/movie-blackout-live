import { Pause } from 'lucide-react';
import { cn } from '@/lib/cn';
import { WARNING_THRESHOLD_MS, formatSeconds } from '@/lib/time';

/** Accessible countdown ring derived from the server deadline. */
export function CountdownRing({
  remainingMs,
  durationMs,
  status,
  size = 96,
}: {
  remainingMs: number;
  durationMs: number;
  status: 'open' | 'paused' | 'closed' | 'revealed' | 'void';
  size?: number;
}) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const frac = durationMs > 0 ? Math.min(1, Math.max(0, remainingMs / durationMs)) : 0;
  const warning = status === 'open' && remainingMs <= WARNING_THRESHOLD_MS;
  const done = status === 'closed' || status === 'revealed' || status === 'void' || (status === 'open' && remainingMs <= 0);
  const secs = Math.ceil(remainingMs / 1000);
  const label = status === 'paused' ? `Paused with ${secs} seconds left` : done ? 'Time is up' : `${secs} seconds left`;
  const color = done ? 'stroke-fog' : warning ? 'stroke-wrong' : status === 'paused' ? 'stroke-amber' : 'stroke-cyan';

  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="timer" aria-label={label} data-testid="countdown">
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
      <span
        aria-hidden
        className={cn(
          'display tabular relative font-black',
          warning ? 'text-wrong' : status === 'paused' ? 'text-amber' : 'text-ink',
        )}
        style={{ fontSize: size * 0.38 }}
      >
        {status === 'paused' ? <Pause className="size-[0.8em]" /> : done ? '0' : formatSeconds(remainingMs)}
      </span>
      {/* Announce only milestones so screen readers aren't flooded. */}
      <span className="sr-only" aria-live="polite">
        {[30, 10, 5].includes(secs) && status === 'open' ? `${secs} seconds left` : done ? 'Time is up' : ''}
      </span>
    </div>
  );
}

export function TimerBar({ remainingMs, durationMs, status }: { remainingMs: number; durationMs: number; status: string }) {
  const frac = durationMs > 0 ? Math.min(1, Math.max(0, remainingMs / durationMs)) : 0;
  const warning = status === 'open' && remainingMs <= WARNING_THRESHOLD_MS;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8" aria-hidden>
      <div
        className={cn('h-full rounded-full transition-[width] duration-300 ease-linear', warning ? 'bg-wrong' : status === 'paused' ? 'bg-amber' : 'bg-cyan')}
        style={{ width: `${frac * 100}%` }}
      />
    </div>
  );
}

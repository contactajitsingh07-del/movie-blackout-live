import { Clapperboard, Sparkles } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Difficulty, Industry } from '@/lib/types';

export function IndustryBadge({ industry, size = 'md' }: { industry: Industry; size?: 'md' | 'lg' }) {
  const holly = industry === 'Hollywood';
  return (
    <span
      data-testid="industry-badge"
      className={cn(
        'display inline-flex items-center gap-2 rounded-lg font-black uppercase tracking-[0.08em] ring-1',
        size === 'lg' ? 'px-4 py-2 text-2xl' : 'px-3 py-1.5 text-lg',
        holly ? 'bg-cyan/12 text-cyan ring-cyan/40' : 'bg-bollywood/12 text-bollywood ring-bollywood/45',
      )}
    >
      {holly ? <Clapperboard className="size-[0.9em]" aria-hidden /> : <Sparkles className="size-[0.9em]" aria-hidden />}
      {industry}
    </span>
  );
}

const DIFF: Record<Difficulty, string> = {
  Easy: 'text-correct ring-correct/35',
  Medium: 'text-amber ring-amber/35',
  Hard: 'text-violet ring-violet/45',
  Expert: 'text-wrong ring-wrong/45',
};

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  return (
    <span className={cn('inline-flex items-center rounded-lg bg-white/5 px-2.5 py-1 text-sm font-semibold ring-1', DIFF[difficulty])}>
      {difficulty}
    </span>
  );
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? '';
  if (parts.length === 1) return (first + (parts[0]?.[1] ?? '')).toUpperCase();
  const last = parts.at(-1)!;
  // "Player 07" → "P7", "Asha Kumar" → "AK"
  const second = /^\d+$/.test(last) ? String(Number(last)).slice(-2) : last[0];
  return (first + second).toUpperCase();
}

const HUES = [190, 255, 35, 150, 320, 210, 280, 15];
export function Avatar({ name, online, size = 40 }: { name: string; online?: boolean; size?: number }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length];
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <span
        aria-hidden
        className="display grid size-full place-items-center rounded-xl text-[0.95em] font-extrabold text-night"
        style={{ background: `hsl(${hue} 85% 68%)`, fontSize: size * 0.42 }}
      >
        {initials(name)}
      </span>
      {online !== undefined && (
        <span
          className={cn(
            'absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-night',
            online ? 'bg-correct' : 'bg-fog',
          )}
          aria-label={online ? 'online' : 'offline'}
        />
      )}
    </span>
  );
}

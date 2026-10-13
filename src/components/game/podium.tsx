import { motion, useReducedMotion } from 'framer-motion';
import { Trophy } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { LeaderboardRow } from '@/lib/types';
import { Avatar } from './badges';

export function Podium({ rows }: { rows: LeaderboardRow[] }) {
  const reduce = useReducedMotion();
  const top = rows.filter((r) => r.rank <= 3).slice(0, 3);
  // Visual order: 2nd, 1st, 3rd.
  const order = [top[1], top[0], top[2]].filter(Boolean) as LeaderboardRow[];
  const heights: Record<number, string> = { 1: 'h-40 sm:h-52', 2: 'h-28 sm:h-36', 3: 'h-20 sm:h-28' };
  return (
    <div className="flex items-end justify-center gap-3 sm:gap-5" data-testid="podium" aria-label="Top three players">
      {order.map((r, i) => (
        <motion.div
          key={r.participant_id}
          initial={reduce ? false : { opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: reduce ? 0 : [0.4, 0.9, 0.15][i], type: 'spring', stiffness: 200, damping: 22 }}
          className="grid w-28 justify-items-center gap-2 sm:w-40"
        >
          {r.rank === 1 && <Trophy className="size-8 text-amber" aria-hidden />}
          <Avatar name={r.display_name} size={r.rank === 1 ? 64 : 48} />
          <p className="max-w-full truncate text-center font-semibold">{r.display_name}</p>
          <p className="display tabular text-3xl font-black text-amber">{r.total}</p>
          <div
            className={cn(
              'glass grid w-full place-items-start justify-center rounded-t-2xl pt-3',
              heights[r.rank] ?? 'h-20',
              r.rank === 1 && 'ring-1 ring-amber/50',
            )}
          >
            <span className={cn('display text-5xl font-black', r.rank === 1 ? 'text-amber' : 'text-mist')}>{r.rank}</span>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

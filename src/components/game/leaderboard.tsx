import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { Crown, Flame } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatDuration } from '@/lib/time';
import type { LeaderboardRow } from '@/lib/types';
import { Avatar } from './badges';

export function Leaderboard({
  rows,
  meId,
  final,
  limit,
  compact,
  showStats = true,
  title = 'Leaderboard',
}: {
  rows: LeaderboardRow[];
  meId?: string | null;
  final: boolean;
  limit?: number;
  compact?: boolean;
  showStats?: boolean;
  title?: string;
}) {
  const reduce = useReducedMotion();
  const visible = limit ? rows.slice(0, limit) : rows;
  const me = meId ? rows.find((r) => r.participant_id === meId) : undefined;
  const meHidden = me && !visible.includes(me);
  const anyScored = rows.some((r) => r.scored_rounds > 0);

  return (
    <section aria-labelledby="lb-title" className="grid gap-3" data-testid="leaderboard">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="lb-title" className="display text-3xl font-extrabold">
          {title}
        </h2>
        <span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold ring-1', final ? 'text-amber ring-amber/40' : 'text-fog ring-white/15')}>
          {final ? 'Final' : 'Provisional'}
        </span>
      </div>
      {!anyScored && rows.length > 0 && <p className="text-sm text-fog">Scores appear after the first question closes.</p>}
      {rows.length === 0 && <p className="text-sm text-fog">No players yet.</p>}
      <LayoutGroup>
        <ol className="grid gap-1.5">
          {visible.map((r) => (
            <Row key={r.participant_id} row={r} me={r.participant_id === meId} compact={compact} showStats={showStats} animate={!reduce} />
          ))}
          {meHidden && me && (
            <>
              <li aria-hidden className="text-center text-fog">⋯</li>
              <Row row={me} me compact={compact} showStats={showStats} animate={false} />
            </>
          )}
        </ol>
      </LayoutGroup>
    </section>
  );
}

function Row({ row, me, compact, showStats, animate }: { row: LeaderboardRow; me: boolean; compact?: boolean; showStats: boolean; animate: boolean }) {
  const leader = row.rank === 1 && row.total > 0;
  return (
    <motion.li
      layout={animate ? 'position' : false}
      transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      className={cn(
        'grid grid-cols-[2.25rem_auto_1fr_auto] items-center gap-3 rounded-xl px-3',
        compact ? 'py-1.5' : 'py-2.5',
        me ? 'bg-cyan/12 ring-1 ring-cyan/45' : 'bg-white/[0.035]',
        leader && !me && 'ring-1 ring-amber/35',
      )}
      aria-current={me ? 'true' : undefined}
      data-testid="leaderboard-row"
    >
      <span className={cn('display tabular text-center text-2xl font-black', leader ? 'text-amber' : 'text-mist')}>
        {leader ? <Crown className="mx-auto size-5" aria-label="Rank 1" /> : row.rank}
      </span>
      <Avatar name={row.display_name} size={compact ? 30 : 36} />
      <div className="min-w-0">
        <p className="truncate font-semibold">
          {row.display_name}
          {me && <span className="ml-2 text-xs font-semibold text-cyan">You</span>}
        </p>
        {showStats && !compact && (
          <p className="truncate text-xs text-fog">
            {row.correct} correct
            {row.accuracy !== null && <>, {Math.round(row.accuracy)}% accuracy</>}
            {row.avg_correct_ms !== null && <>, avg {formatDuration(row.avg_correct_ms)}</>}
            {row.bonus > 0 && <>, +{row.bonus} bonus</>}
          </p>
        )}
      </div>
      <div className="flex items-center gap-3">
        {row.current_streak >= 2 && (
          <span className="inline-flex items-center gap-0.5 text-sm font-semibold text-amber" title={`${row.current_streak} in a row`}>
            <Flame className="size-4" aria-hidden />
            {row.current_streak}
            <span className="sr-only"> correct in a row</span>
          </span>
        )}
        <span className="display tabular text-2xl font-black text-amber">{row.total}</span>
      </div>
    </motion.li>
  );
}

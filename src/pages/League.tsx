import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Medal, Trophy } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Panel } from '@/components/ui/panel';
import { TopBar } from '@/components/layout/top-bar';
import { FullPageSpinner } from '@/components/ui/status-screen';
import { Avatar } from '@/components/game/badges';
import { ensurePlayerSession } from '@/lib/supabase';
import { deckApi } from '@/deck/api';
import { errorText } from '@/deck/components/kit';

const RANGES = [
  { days: 7, label: 'This week' },
  { days: 30, label: '30 days' },
  { days: 365, label: 'This year' },
];

export default function League() {
  const [days, setDays] = useState(30);
  const q = useQuery({
    queryKey: ['league', days],
    queryFn: async () => {
      await ensurePlayerSession();
      return deckApi.league(days);
    },
  });
  return (
    <div className="min-h-[100dvh]">
      <TopBar />
      <main className="mx-auto grid max-w-3xl gap-6 px-4 pt-4 pb-20 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="display flex items-center gap-3 text-6xl font-black">
              <Trophy className="size-12 text-amber" aria-hidden /> Lunch League
            </h1>
            <p className="mt-2 text-mist">Points from every game on the deck, Movie Blackout included. Same phone, same player.</p>
          </div>
          <div className="flex gap-1.5" role="tablist" aria-label="Time range">
            {RANGES.map((r) => (
              <button
                key={r.days}
                type="button"
                role="tab"
                aria-selected={days === r.days}
                onClick={() => setDays(r.days)}
                className={cn('rounded-full px-3 py-1.5 text-sm font-semibold ring-1', days === r.days ? 'bg-ink text-night ring-ink' : 'text-mist ring-white/15 hover:text-ink')}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
        {q.isLoading && <FullPageSpinner label="Tallying points" />}
        {q.isError && <p className="text-wrong">{errorText(q.error)}</p>}
        {q.data && q.data.length === 0 && (
          <Panel className="p-8 text-center text-mist">No finished games in this range yet. Play one and the table fills up.</Panel>
        )}
        {q.data && q.data.length > 0 && (
          <Panel solid className="p-3 sm:p-5">
            <ol className="grid gap-1.5" data-testid="league">
              {q.data.map((r, i) => (
                <li key={`${r.name}-${i}`} className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5', r.me ? 'bg-cyan/12 ring-1 ring-cyan/40' : 'bg-white/[0.03]')}>
                  <span className="display tabular w-8 text-center text-2xl font-black text-fog">{r.rank <= 3 ? <Medal className={cn('mx-auto size-6', ['text-amber', 'text-mist', 'text-[#c98a5a]'][r.rank - 1])} aria-label={`Rank ${r.rank}`} /> : r.rank}</span>
                  <Avatar name={r.name} size={34} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {r.name} {r.me && <span className="text-xs text-cyan">(you)</span>}
                    </span>
                    <span className="text-xs text-fog">
                      {r.games} game{r.games === 1 ? '' : 's'}
                      {r.wins ? ` · ${r.wins} win${r.wins === 1 ? '' : 's'}` : ''}
                    </span>
                  </span>
                  <span className="display tabular text-3xl font-black text-amber">{r.points}</span>
                </li>
              ))}
            </ol>
          </Panel>
        )}
      </main>
    </div>
  );
}

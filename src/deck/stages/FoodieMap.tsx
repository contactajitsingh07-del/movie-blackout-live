import { cn } from '@/lib/cn';
import { GRID_COLS, GRID_ROWS, INDIA_TILES, TILE_BY_CODE } from '@shared/deck/india-tiles';
import { Note, StageHeader, Tally, useSend, type StageProps } from '../components/kit';

type G = {
  phase: 'question' | 'reveal';
  round: number;
  total: number;
  dish: string;
  clue: string;
  picked: number;
  myPick: string | null;
  answerKey: string | null;
  reveal: { state: string; picks: { id: string; name: string; state: string; points: number }[]; myPoints: number | null } | null;
};

export default function FoodieMap({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const open = g.phase === 'question';
  const answer = g.reveal?.state ?? (role === 'host' ? g.answerKey : null);
  const answerRegion = answer ? TILE_BY_CODE.get(answer)?.region : null;
  const counts = new Map<string, number>();
  for (const p of g.reveal?.picks ?? []) counts.set(p.state, (counts.get(p.state) ?? 0) + 1);
  return (
    <div className="grid gap-6">
      <StageHeader kicker={`Dish ${g.round} of ${g.total}`} title={g.dish} clock={open ? clock : undefined} />
      <p className="-mt-3 max-w-2xl text-lg text-mist">{g.clue}</p>
      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <div
          className="grid gap-1 sm:gap-1.5"
          style={{ gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${GRID_ROWS}, auto)` }}
          role="group"
          aria-label="Pick a state"
        >
          {INDIA_TILES.map((t) => {
            const mine = g.myPick === t.code;
            const isAnswer = answer === t.code;
            const near = Boolean(g.reveal && answerRegion === t.region && !isAnswer);
            const n = counts.get(t.code) ?? 0;
            return (
              <button
                key={t.code}
                type="button"
                title={t.name}
                aria-label={t.name}
                aria-pressed={mine}
                data-testid={`tile-${t.code}`}
                disabled={role !== 'player' || !open || pending}
                onClick={() => void send({ type: 'pick', state: t.code })}
                style={{ gridColumn: t.col + 1, gridRow: t.row + 1 }}
                className={cn(
                  'relative grid aspect-square place-items-center rounded-lg text-center ring-1 transition sm:rounded-xl',
                  isAnswer
                    ? 'bg-correct text-night ring-correct'
                    : mine
                      ? 'bg-[#ff7eb6] text-night ring-[#ff7eb6]'
                      : near
                        ? 'bg-amber/20 ring-amber/40'
                        : 'bg-white/[0.06] ring-white/12 enabled:hover:bg-white/[0.12]',
                )}
              >
                <span className="display text-sm font-black sm:text-lg">{t.code}</span>
                {n > 0 && <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-ink text-[10px] font-bold text-night">{n}</span>}
              </button>
            );
          })}
        </div>
        <div className="grid content-start gap-3">
          {g.myPick && role === 'player' && open && <Note>You picked {TILE_BY_CODE.get(g.myPick)?.name}. Tap another state to change.</Note>}
          {open && role !== 'player' && <Tally done={g.picked} total={view.players.length} label="picked" />}
          {g.reveal && (
            <>
              <Note tone="good">
                <span className="font-semibold">{TILE_BY_CODE.get(g.reveal.state)?.name}</span> — exact state +100, anywhere in the {answerRegion} +40
              </Note>
              {role === 'player' && g.reveal.myPoints !== null && (
                <Note tone={g.reveal.myPoints >= 100 ? 'good' : g.reveal.myPoints > 0 ? 'warn' : 'neutral'}>
                  {g.reveal.myPoints >= 100 ? 'Spot on! +100' : g.reveal.myPoints > 0 ? 'Right region. +40' : g.myPick ? 'Not quite.' : 'No pick this time.'}
                </Note>
              )}
              {role !== 'player' && (
                <ul className="grid gap-1 text-sm">
                  {[...g.reveal.picks]
                    .sort((a, b) => b.points - a.points)
                    .map((p) => (
                      <li key={p.id} className="flex justify-between rounded-lg bg-white/[0.04] px-3 py-1.5">
                        <span>{p.name}</span>
                        <span className="text-mist">
                          {p.state} {p.points ? <span className="text-amber">+{p.points}</span> : null}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </>
          )}
          <p className="text-xs text-fog">Tile map: one square per state, placed roughly by location. Not to scale.</p>
        </div>
      </div>
    </div>
  );
}

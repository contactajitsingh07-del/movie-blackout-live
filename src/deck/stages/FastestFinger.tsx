import { Zap } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Note, OptionGrid, StageHeader, Tally, useSend, type StageProps } from '../components/kit';

type G = {
  phase: 'question' | 'reveal';
  round: number;
  total: number;
  question: string;
  options: string[];
  answered: number;
  myChoice: number | null;
  answerKey: number | null;
  reveal: {
    correct: number;
    results: { id: string; name: string; choice: number | null; ms: number | null; correct: boolean; points: number }[];
    mine: { correct: boolean; points: number; ms: number | null } | null;
  } | null;
  fastest: string | null;
};

export default function FastestFinger({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const open = g.phase === 'question';
  const correct = g.reveal?.correct ?? (role === 'host' ? g.answerKey : null);
  return (
    <div className="grid gap-6">
      <StageHeader kicker={`Question ${g.round} of ${g.total}`} title={g.question} clock={open ? clock : undefined} />
      <OptionGrid
        options={g.options}
        chosen={role === 'player' ? g.myChoice : null}
        correct={correct}
        big={role !== 'player'}
        disabled={!open || pending || g.myChoice !== null}
        onPick={role === 'player' ? (i) => void send({ type: 'answer', choice: i }) : undefined}
      />
      {open && role === 'player' && g.myChoice !== null && <Note>Locked in. Waiting for the rest of the room…</Note>}
      {open && role !== 'player' && <Tally done={g.answered} total={view.players.length} />}
      {g.reveal && role === 'player' && g.reveal.mine && (
        <Note tone={g.reveal.mine.correct ? 'good' : 'bad'}>
          {g.reveal.mine.correct
            ? `Correct in ${((g.reveal.mine.ms ?? 0) / 1000).toFixed(2)}s — +${g.reveal.mine.points}`
            : g.myChoice === null
              ? 'No answer this time.'
              : 'Not this one.'}
        </Note>
      )}
      {g.reveal && role !== 'player' && (
        <div className="grid gap-3">
          {g.fastest && (
            <p className="flex items-center gap-2 text-xl font-semibold">
              <Zap className="size-5 text-amber" aria-hidden /> Fastest finger: <span className="text-amber">{g.fastest}</span>
            </p>
          )}
          <ol className="grid gap-1.5 sm:grid-cols-2">
            {g.reveal.results
              .filter((r) => r.correct)
              .slice(0, 8)
              .map((r, i) => (
                <li key={r.id} className={cn('flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2', i === 0 && 'ring-1 ring-amber/40')}>
                  <span className="font-semibold">
                    {i + 1}. {r.name}
                  </span>
                  <span className="tabular text-mist">
                    {((r.ms ?? 0) / 1000).toFixed(2)}s · <span className="text-amber">+{r.points}</span>
                  </span>
                </li>
              ))}
          </ol>
          {!g.reveal.results.some((r) => r.correct) && <Note>Nobody got this one.</Note>}
        </div>
      )}
    </div>
  );
}

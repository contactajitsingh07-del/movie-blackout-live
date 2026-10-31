import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { Avatar } from '@/components/game/badges';
import { Note, PlayerChips, StageHeader, Tally, Waiting, useSend, type StageProps } from '../components/kit';

type G = {
  phase: 'write' | 'vote' | 'reveal';
  submitted: string[];
  mine: { s: string[]; lie: number } | null;
  current: {
    index: number;
    count: number;
    authorId: string;
    authorName: string;
    isMe: boolean;
    statements: string[];
    votedCount: number;
    voterCount: number;
    myVote: number | null;
    liePos: number | null;
    tally: string[][] | null;
    fooled: number | null;
  } | null;
};

export default function TwoTruths(props: StageProps<G>) {
  return props.view.game.phase === 'write' ? <Write {...props} /> : <Vote {...props} />;
}

function Write({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const [s, setS] = useState<string[]>(g.mine?.s ?? ['', '', '']);
  const [lie, setLie] = useState<number | null>(g.mine?.lie ?? null);
  const done = new Set(g.submitted);
  const ok = s.every((x) => x.trim().length >= 3) && lie !== null;
  return (
    <div className="grid gap-6">
      <StageHeader kicker="Writing time" title={role === 'player' ? 'Two truths and one lie about you' : 'Everyone is writing…'} clock={clock} />
      {role === 'player' ? (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (ok) void send({ type: 'submit', statements: s.map((x) => x.trim()), lie });
          }}
        >
          {s.map((value, i) => (
            <div key={i} className={cn('grid gap-2 rounded-2xl p-3 ring-1', lie === i ? 'bg-wrong/8 ring-wrong/40' : 'bg-white/[0.03] ring-white/10')}>
              <label htmlFor={`st-${i}`} className="text-sm font-semibold text-mist">
                Statement {i + 1}
              </label>
              <Textarea
                id={`st-${i}`}
                maxLength={140}
                rows={2}
                value={value}
                placeholder={['I once met a famous cricketer', 'I can cook biryani for 20', 'I have never seen the sea'][i]}
                onChange={(e) => setS((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="lie" className="size-4 accent-[var(--color-wrong)]" checked={lie === i} onChange={() => setLie(i)} />
                This one is the lie
              </label>
            </div>
          ))}
          <Button type="submit" size="lg" loading={pending} disabled={!ok}>
            {g.mine ? 'Update my statements' : 'Lock them in'}
          </Button>
          {g.mine && <Note tone="good">Saved. You can still edit until time runs out.</Note>}
          <p className="text-sm text-fog">Statements are shown in a shuffled order. Nobody sees which one you marked.</p>
        </form>
      ) : (
        <div className="grid gap-4">
          <Tally done={g.submitted.length} total={view.players.length} label="ready" />
          <PlayerChips players={view.players} highlight={done} />
        </div>
      )}
    </div>
  );
}

function Vote({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const c = g.current;
  const { send, pending } = useSend(act);
  if (!c) return <Waiting title="Shuffling statements…" />;
  const revealing = g.phase === 'reveal';
  return (
    <div className="grid gap-6">
      <StageHeader
        kicker={`Player ${c.index} of ${c.count}`}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={c.authorName} size={48} /> {c.isMe ? 'Your statements' : c.authorName}
          </span>
        }
        clock={!revealing ? clock : undefined}
      />
      <p className="text-mist">{revealing ? 'The lie was…' : c.isMe ? 'Sit tight while everyone guesses.' : 'Which one is the lie?'}</p>
      <div className="grid gap-3">
        {c.statements.map((st, i) => {
          const isLie = c.liePos === i;
          const mine = c.myVote === i;
          return (
            <button
              key={i}
              type="button"
              data-testid={`statement-${i}`}
              disabled={role !== 'player' || c.isMe || revealing || pending}
              onClick={() => void send({ type: 'vote', choice: i })}
              aria-pressed={mine}
              className={cn(
                'flex items-start gap-4 rounded-2xl p-4 text-left ring-1 transition',
                revealing && isLie ? 'bg-wrong/15 ring-wrong/60' : revealing ? 'bg-correct/8 ring-correct/30' : mine ? 'bg-violet/20 ring-violet/70' : 'bg-white/[0.05] ring-white/12 enabled:hover:bg-white/[0.09]',
                role === 'host' && !revealing && isLie && 'ring-2 ring-wrong/60',
              )}
            >
              <span className="display grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-xl font-black">
                {revealing ? isLie ? <X className="size-5 text-wrong" /> : <Check className="size-5 text-correct" /> : i + 1}
              </span>
              <span className="grid gap-1">
                <span className={cn('font-semibold', role === 'player' ? 'text-lg' : 'text-2xl')}>{st}</span>
                {revealing && c.tally && <span className="text-sm text-mist">{c.tally[i]!.length ? c.tally[i]!.join(', ') : 'No votes'}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {!revealing && <Tally done={c.votedCount} total={c.voterCount} label="voted" />}
      {revealing && c.fooled !== null && (
        <Note tone={c.fooled > 0 ? 'warn' : 'good'}>
          {c.fooled > 0 ? `${c.authorName} fooled ${c.fooled} player${c.fooled === 1 ? '' : 's'}.` : `Nobody was fooled by ${c.authorName}.`}
        </Note>
      )}
    </div>
  );
}

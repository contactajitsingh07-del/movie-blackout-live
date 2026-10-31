import { useEffect, useRef, useState } from 'react';
import { Hand, ThumbsDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Note, StageHeader, useSend, type StageProps } from '../components/kit';

type Cell = { category: string; value: string; autoValid: boolean; rejects: number; rejectedByMe: boolean; hostRejected: boolean; points: number | null };
type G = {
  phase: 'fill' | 'review' | 'result';
  round: number;
  total: number;
  letter: string;
  categories: string[];
  stoppedBy: string | null;
  progress: { id: string; name: string; count: number }[];
  mySheet: Record<string, string> | null;
  threshold: number;
  sheets: { id: string; name: string; answers: Cell[]; roundTotal: number | null }[] | null;
};

const starts = (v: string, letter: string) => v.trim().replace(/^[^\p{L}\p{N}]+/u, '').normalize('NFD').toUpperCase().startsWith(letter);

export default function Npat(props: StageProps<G>) {
  const g = props.view.game;
  return (
    <div className="grid gap-6">
      <StageHeader
        kicker={`Round ${g.round} of ${g.total} · ${g.phase === 'fill' ? 'Fill in' : g.phase === 'review' ? 'Check answers' : 'Scores'}`}
        title={
          <span className="flex items-center gap-4">
            <span className="display grid size-20 place-items-center rounded-2xl bg-[#f2d13f] text-6xl font-black text-night" aria-label={`Letter ${g.letter}`}>
              {g.letter}
            </span>
            {g.stoppedBy && g.phase === 'fill' && <span className="text-2xl text-wrong">{g.stoppedBy} hit STOP!</span>}
          </span>
        }
        clock={g.phase !== 'result' ? props.clock : undefined}
      />
      {g.phase === 'fill' ? props.role === 'player' ? <Fill {...props} /> : <FillProgress g={g} /> : <Review {...props} />}
    </div>
  );
}

function Fill({ view, act, clock }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(g.categories.map((c) => [c, g.mySheet?.[c] ?? ''])));
  const dirty = useRef(false);
  const latest = useRef(values);
  latest.current = values;

  // Autosave quietly so a dropped connection never loses the sheet.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (!dirty.current) return;
      dirty.current = false;
      void send({ type: 'sheet', values: latest.current }, { quiet: true });
    }, 2500);
    return () => {
      window.clearInterval(t);
      if (dirty.current) void act({ type: 'sheet', values: latest.current }).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Last-second save before the server closes the sheet.
  const closing = clock.active && clock.remaining < 2200;
  useEffect(() => {
    if (closing && dirty.current) {
      dirty.current = false;
      void send({ type: 'sheet', values: latest.current }, { quiet: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing, values]);

  const complete = g.categories.every((c) => values[c] && starts(values[c]!, g.letter));
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (complete) void send({ type: 'stop', values });
      }}
    >
      {g.categories.map((c) => {
        const v = values[c] ?? '';
        const bad = v.trim() !== '' && !starts(v, g.letter);
        return (
          <label key={c} className="grid gap-1">
            <span className="text-sm font-semibold text-mist">{c}</span>
            <Input
              value={v}
              maxLength={40}
              autoComplete="off"
              autoCapitalize="words"
              placeholder={`${c} starting with ${g.letter}`}
              aria-invalid={bad}
              onChange={(e) => {
                dirty.current = true;
                setValues((prev) => ({ ...prev, [c]: e.target.value }));
              }}
            />
            {bad && <span className="text-xs text-wrong">Must start with {g.letter}</span>}
          </label>
        );
      })}
      <Button type="submit" size="lg" variant="danger" className="mt-2" disabled={!complete || pending || Boolean(g.stoppedBy)} loading={pending}>
        <Hand className="size-5" aria-hidden /> STOP — I’m done
      </Button>
      <p className="text-sm text-fog">{g.stoppedBy ? 'Ten seconds left for everyone!' : 'Fill every box to call STOP. Everyone else then gets 10 seconds.'}</p>
    </form>
  );
}

function FillProgress({ g }: { g: G }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {g.progress.map((p) => (
        <li key={p.id} className="grid gap-1.5 rounded-xl bg-white/[0.04] px-3 py-2 ring-1 ring-white/10">
          <span className="truncate font-semibold">{p.name}</span>
          <span className="flex gap-1" aria-label={`${p.count} of ${g.categories.length} filled`}>
            {g.categories.map((c, i) => (
              <span key={c} className={cn('h-1.5 flex-1 rounded-full', i < p.count ? 'bg-[#f2d13f]' : 'bg-white/10')} />
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Review({ view, role, act, host }: StageProps<G>) {
  const g = view.game;
  const player = useSend(act);
  const hostSend = useSend((a) => host({ type: 'game', action: a }));
  const sheets = g.sheets ?? [];
  const reviewing = g.phase === 'review';
  return (
    <div className="grid gap-4">
      {reviewing && (
        <Note>
          {role === 'player'
            ? `Tap 👎 on answers that don’t count. ${g.threshold} votes knock an answer out.`
            : `Players are voting on answers. ${g.threshold} rejections knock one out; you can overrule any cell.`}
        </Note>
      )}
      <div className="overflow-x-auto rounded-2xl ring-1 ring-white/10">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="bg-white/[0.05] text-mist">
            <tr>
              <th className="px-3 py-2 font-semibold">Player</th>
              {g.categories.map((c) => (
                <th key={c} className="px-3 py-2 font-semibold">
                  {c}
                </th>
              ))}
              {!reviewing && <th className="px-3 py-2 text-right font-semibold">Round</th>}
            </tr>
          </thead>
          <tbody>
            {sheets.map((s) => (
              <tr key={s.id} className={cn('border-t border-white/5', view.me?.id === s.id && 'bg-cyan/5')}>
                <th scope="row" className="px-3 py-2 font-semibold">
                  {s.name}
                </th>
                {s.answers.map((a) => {
                  const out = !a.autoValid || a.hostRejected || a.rejects >= g.threshold;
                  const canVote = reviewing && role === 'player' && view.me?.id !== s.id && a.autoValid;
                  return (
                    <td key={a.category} className="px-3 py-2 align-top">
                      <div className="flex items-start justify-between gap-2">
                        <span className={cn(out && 'text-fog line-through', !a.value && 'text-fog')}>{a.value || '—'}</span>
                        {a.points !== null ? (
                          <span className={cn('tabular shrink-0 font-semibold', a.points ? 'text-correct' : 'text-fog')}>{a.points}</span>
                        ) : canVote ? (
                          <button
                            type="button"
                            disabled={player.pending}
                            aria-pressed={a.rejectedByMe}
                            aria-label={`Reject ${s.name}’s ${a.category}`}
                            onClick={() => void player.send({ type: 'reject', target: s.id, category: a.category, on: !a.rejectedByMe })}
                            className={cn('flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs ring-1', a.rejectedByMe ? 'bg-wrong/20 text-wrong ring-wrong/50' : 'text-fog ring-white/15 hover:text-ink')}
                          >
                            <ThumbsDown className="size-3" aria-hidden />
                            {a.rejects || ''}
                          </button>
                        ) : reviewing && role === 'host' && a.value ? (
                          <button
                            type="button"
                            disabled={hostSend.pending}
                            aria-pressed={a.hostRejected}
                            onClick={() => void hostSend.send({ type: 'reject', target: s.id, category: a.category, on: !a.hostRejected })}
                            className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-xs ring-1', a.hostRejected ? 'bg-wrong/20 text-wrong ring-wrong/50' : 'text-fog ring-white/15 hover:text-ink')}
                          >
                            {a.hostRejected ? 'Rejected' : `Reject${a.rejects ? ` (${a.rejects})` : ''}`}
                          </button>
                        ) : reviewing && a.rejects > 0 ? (
                          <span className="shrink-0 text-xs text-wrong">👎 {a.rejects}</span>
                        ) : null}
                      </div>
                    </td>
                  );
                })}
                {!reviewing && <td className="tabular px-3 py-2 text-right text-lg font-black text-amber">{s.roundTotal}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!sheets.length && <Note>Nobody filled in a sheet this round.</Note>}
      {!reviewing && <p className="text-sm text-fog">15 for the only answer in a category, 10 for a unique answer, 5 if someone else wrote the same.</p>}
    </div>
  );
}

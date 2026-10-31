import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Gauge, Sparkles } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Note, useSend, type StageProps } from '../components/kit';

type Prize = { id: string; label: string; points: number; winner: string | null; winnerId: string | null };
type G = {
  called: number[];
  last: number | null;
  lastPhrase: string | null;
  callSeconds: number;
  finalWait: boolean;
  prizes: Prize[];
  ticket: number[][] | null;
  strikes: number | null;
  maxStrikes: number;
  lastClaim: { prize: string; ok: boolean } | null;
  feed: { at: number; text: string; kind: 'win' | 'bogus' | 'info' }[];
};

function useMarks(sessionId: string) {
  const key = `deck-tambola-marks:${sessionId}`;
  const [marks, setMarks] = useState<Set<number>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as number[]);
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify([...marks]));
    } catch {
      /* storage unavailable: marks live in memory */
    }
  }, [key, marks]);
  const toggle = (n: number) =>
    setMarks((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  return { marks, toggle };
}

export default function Tambola(props: StageProps<G>) {
  return props.role === 'player' ? <PlayerTicket {...props} /> : <Board {...props} />;
}

function LastCall({ g, size }: { g: G; size: 'sm' | 'lg' }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex items-center gap-4" aria-live="polite">
      <AnimatePresence mode="popLayout">
        <motion.div
          key={g.last ?? 'none'}
          initial={reduce ? false : { scale: 0.4, rotate: -20, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
          className={cn(
            'display tabular grid shrink-0 place-items-center rounded-full bg-[#ff8a3d] font-black text-night shadow-[0_0_40px_-6px_#ff8a3d]',
            size === 'lg' ? 'size-40 text-8xl' : 'size-20 text-5xl',
          )}
          aria-label={g.last ? `Last number ${g.last}` : 'No number yet'}
        >
          {g.last ?? '–'}
        </motion.div>
      </AnimatePresence>
      <div className="min-w-0">
        <p className={cn('font-semibold text-balance', size === 'lg' ? 'text-3xl' : 'text-lg')}>{g.lastPhrase ?? (g.last ? '' : 'First number coming up…')}</p>
        <p className="text-sm text-mist">
          {g.called.length} of 90 called{g.finalWait ? ' · last chance to claim!' : ` · every ${g.callSeconds}s`}
        </p>
      </div>
    </div>
  );
}

function Prizes({ g, onClaim, pending, disabled }: { g: G; onClaim?: (id: string) => void; pending?: boolean; disabled?: boolean }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {g.prizes.map((p) => (
        <li key={p.id}>
          {onClaim && !p.winner ? (
            <Button
              variant="secondary"
              className="h-auto w-full flex-col items-start gap-0.5 py-2.5 text-left"
              disabled={pending || disabled}
              onClick={() => onClaim(p.id)}
              data-testid={`claim-${p.id}`}
            >
              <span>Claim {p.label}</span>
              <span className="text-xs font-normal text-mist">+{p.points}</span>
            </Button>
          ) : (
            <div className={cn('rounded-xl px-3 py-2.5 ring-1', p.winner ? 'bg-amber/10 ring-amber/35' : 'bg-white/[0.04] ring-white/10')}>
              <p className="font-semibold">{p.label}</p>
              <p className={cn('truncate text-sm', p.winner ? 'text-amber' : 'text-fog')}>{p.winner ?? `+${p.points} · open`}</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function PlayerTicket({ view, act }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const { marks, toggle } = useMarks(view.id);
  const [assist, setAssist] = useState(false);
  const called = new Set(g.called);
  const lockedOut = (g.strikes ?? 0) >= g.maxStrikes;
  if (!g.ticket) return <Note>Your ticket is on its way…</Note>;
  return (
    <div className="grid gap-5">
      <LastCall g={g} size="sm" />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[20rem] table-fixed border-separate border-spacing-1" aria-label="Your ticket">
          <tbody>
            {g.ticket.map((row, r) => (
              <tr key={r}>
                {row.map((n, c) => {
                  if (!n) return <td key={c} className="h-12 rounded-lg bg-white/[0.03]" aria-hidden />;
                  const marked = marks.has(n);
                  const hint = assist && called.has(n) && !marked;
                  return (
                    <td key={c} className="p-0">
                      <button
                        type="button"
                        onClick={() => toggle(n)}
                        aria-pressed={marked}
                        aria-label={`${n}${marked ? ', marked' : ''}`}
                        className={cn(
                          'display tabular grid h-12 w-full place-items-center rounded-lg text-2xl font-black ring-1 transition',
                          marked ? 'bg-[#ff8a3d] text-night ring-[#ff8a3d]' : hint ? 'bg-[#ff8a3d]/20 ring-[#ff8a3d]/60' : 'bg-[#fff7ea] text-night ring-white/20',
                        )}
                      >
                        {n}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Switch id="tambola-assist" checked={assist} onCheckedChange={setAssist} label="Highlight called numbers" description="Tap numbers on your ticket as they’re called." />
      {g.lastClaim && (
        <Note tone={g.lastClaim.ok ? 'good' : 'bad'}>
          {g.lastClaim.ok ? 'Claim accepted!' : `Bogus claim — strike ${g.strikes} of ${g.maxStrikes}. Check your ticket against the called numbers.`}
        </Note>
      )}
      {lockedOut ? <Note tone="bad">Three bogus claims — you can’t claim any more this game.</Note> : <Prizes g={g} onClaim={(id) => void send({ type: 'claim', prize: id })} pending={pending} />}
      <CalledStrip g={g} />
    </div>
  );
}

function CalledStrip({ g }: { g: G }) {
  return (
    <details className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10">
      <summary className="cursor-pointer text-sm font-semibold">All called numbers ({g.called.length})</summary>
      <p className="tabular mt-2 flex flex-wrap gap-1.5 text-sm">
        {[...g.called].reverse().map((n) => (
          <span key={n} className="rounded-md bg-white/8 px-1.5 py-0.5">
            {n}
          </span>
        ))}
      </p>
    </details>
  );
}

function Board({ view, role, host }: StageProps<G>) {
  const g = view.game;
  const called = new Set(g.called);
  const { send, pending } = useSend((a) => host({ type: 'game', action: a }));
  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div className="grid content-start gap-6">
        <LastCall g={g} size="lg" />
        <div className="grid grid-cols-10 gap-1" aria-label="Number board">
          {Array.from({ length: 90 }, (_, i) => i + 1).map((n) => (
            <span
              key={n}
              className={cn(
                'display tabular grid aspect-square place-items-center rounded-md text-lg font-black sm:text-xl',
                n === g.last ? 'bg-[#ff8a3d] text-night' : called.has(n) ? 'bg-[#ff8a3d]/25 text-ink' : 'bg-white/[0.04] text-fog',
              )}
            >
              {n}
            </span>
          ))}
        </div>
      </div>
      <div className="grid content-start gap-5">
        <Prizes g={g} />
        {role === 'host' && (
          <div className="flex flex-wrap items-center gap-2">
            <Gauge className="size-4 text-mist" aria-hidden />
            <span className="text-sm text-mist">Call speed</span>
            {[4, 6, 8, 12].map((s) => (
              <Button key={s} size="sm" variant={g.callSeconds === s ? 'primary' : 'secondary'} disabled={pending} onClick={() => void send({ type: 'speed', seconds: s })}>
                {s}s
              </Button>
            ))}
          </div>
        )}
        <ul className="grid gap-2" aria-live="polite">
          {g.feed.map((f) => (
            <li key={`${f.at}-${f.text}`} className={cn('flex items-start gap-2 rounded-xl px-3 py-2 text-sm', f.kind === 'win' ? 'bg-amber/10 text-amber' : f.kind === 'bogus' ? 'bg-wrong/10 text-wrong' : 'bg-white/[0.04] text-mist')}>
              {f.kind === 'win' && <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />}
              {f.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

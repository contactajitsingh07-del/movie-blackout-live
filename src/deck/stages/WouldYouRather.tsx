import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/cn';
import { Note, StageHeader, Tally, useSend, type StageProps } from '../components/kit';

type G = {
  phase: 'question' | 'reveal';
  round: number;
  total: number;
  a: string;
  b: string;
  picked: number;
  myPick: 'a' | 'b' | null;
  reveal: { a: string[]; b: string[]; majority: 'a' | 'b' | 'tie' | null } | null;
};

export default function WouldYouRather({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const reduce = useReducedMotion();
  const { send, pending } = useSend(act);
  const open = g.phase === 'question';
  const total = g.reveal ? g.reveal.a.length + g.reveal.b.length : 0;
  const pct = (side: 'a' | 'b') => (g.reveal && total ? Math.round((g.reveal[side].length / total) * 100) : 0);
  return (
    <div className="grid gap-6">
      <StageHeader kicker={`Dilemma ${g.round} of ${g.total}`} title="Would you rather…" clock={open ? clock : undefined} />
      <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-stretch">
        {(['a', 'b'] as const).map((side, i) => (
          <div key={side} className={cn('contents')}>
            {i === 1 && <p className="display self-center text-center text-3xl font-black text-fog">or</p>}
            <button
              type="button"
              data-testid={`side-${side}`}
              disabled={role !== 'player' || !open || pending}
              onClick={() => void send({ type: 'pick', side })}
              aria-pressed={g.myPick === side}
              className={cn(
                'relative grid min-h-36 overflow-hidden rounded-3xl p-6 text-left ring-1 transition',
                side === 'a' ? 'bg-[#3ddc97]/10 ring-[#3ddc97]/30' : 'bg-[#8b6cff]/12 ring-[#8b6cff]/35',
                g.myPick === side && 'ring-4',
                g.reveal?.majority === side && 'shadow-[0_0_0_2px_var(--color-amber)]',
              )}
            >
              {g.reveal && (
                <motion.span
                  aria-hidden
                  className={cn('absolute inset-y-0 left-0', side === 'a' ? 'bg-[#3ddc97]/20' : 'bg-[#8b6cff]/25')}
                  initial={{ width: reduce ? `${pct(side)}%` : 0 }}
                  animate={{ width: `${pct(side)}%` }}
                  transition={{ duration: 0.9, ease: 'easeOut' }}
                />
              )}
              <span className="relative text-[clamp(1.25rem,3.4vw,2rem)] font-semibold leading-snug text-balance">{side === 'a' ? g.a : g.b}</span>
              {g.reveal && (
                <span className="relative mt-4 flex items-baseline gap-2">
                  <span className="display tabular text-5xl font-black">{pct(side)}%</span>
                  <span className="text-mist">{g.reveal[side].length} picked this</span>
                </span>
              )}
            </button>
          </div>
        ))}
      </div>
      {open && role === 'player' && <Note>{g.myPick ? 'You can switch sides until the timer runs out.' : 'Tap a side. The majority scores.'}</Note>}
      {open && role !== 'player' && <Tally done={g.picked} total={view.players.length} label="picked" />}
      {g.reveal && role === 'player' && g.myPick && (
        <Note tone={g.reveal.majority === 'tie' ? 'warn' : g.reveal.majority === g.myPick ? 'good' : 'neutral'}>
          {g.reveal.majority === 'tie' ? 'Dead heat — +50 for everyone.' : g.reveal.majority === g.myPick ? 'You read the room. +100' : 'You’re in the minority this time.'}
        </Note>
      )}
      {g.reveal && role !== 'player' && (
        <div className="grid gap-3 md:grid-cols-2">
          {(['a', 'b'] as const).map((side) => (
            <p key={side} className="text-sm text-mist">
              <span className="font-semibold text-ink">{side === 'a' ? 'Left' : 'Right'}:</span> {g.reveal![side].join(', ') || 'nobody'}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

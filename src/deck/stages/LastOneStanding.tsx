import { Heart, Skull } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Avatar } from '@/components/game/badges';
import { Note, OptionGrid, StageHeader, useSend, type StageProps } from '../components/kit';

type G = {
  phase: 'question' | 'reveal';
  round: number;
  question: string;
  options: string[];
  players: { id: string; name: string; lives: number; outRound: number | null; answered: boolean }[];
  aliveCount: number;
  myLives: number | null;
  myChoice: number | null;
  answerKey: number | null;
  reveal: { correct: number; out: string[]; everyoneMissed: boolean; myChoice: number | null } | null;
};

export default function LastOneStanding({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const open = g.phase === 'question';
  const out = role === 'player' && (g.myLives ?? 0) <= 0;
  const justOut = g.reveal && view.me && g.reveal.out.includes(view.me.id);
  const correct = g.reveal?.correct ?? (role === 'host' ? g.answerKey : null);
  return (
    <div className="grid gap-6">
      <StageHeader
        kicker={`Round ${g.round} · ${g.aliveCount} still standing`}
        title={g.question}
        clock={open ? clock : undefined}
        right={
          role === 'player' && !out && g.myLives !== null ? (
            <span className="flex items-center gap-1 text-wrong" aria-label={`${g.myLives} lives left`}>
              {Array.from({ length: g.myLives }, (_, i) => (
                <Heart key={i} className="size-6 fill-current" aria-hidden />
              ))}
            </span>
          ) : undefined
        }
      />
      {out && !justOut ? (
        <Note tone="bad">You’re out — but stay and watch who survives. Answers still show here.</Note>
      ) : null}
      <OptionGrid
        options={g.options}
        chosen={role === 'player' ? (g.reveal?.myChoice ?? g.myChoice) : null}
        correct={correct}
        big={role !== 'player'}
        disabled={!open || pending || out || g.myChoice !== null}
        onPick={role === 'player' && !out ? (i) => void send({ type: 'answer', choice: i }) : undefined}
      />
      {g.reveal && (
        <Note tone={g.reveal.everyoneMissed ? 'warn' : g.reveal.out.length ? 'bad' : 'good'}>
          {g.reveal.everyoneMissed
            ? 'Everyone missed — nobody is out this round.'
            : g.reveal.out.length
              ? justOut
                ? 'That one cost you a life.'
                : `${g.reveal.out.length} player${g.reveal.out.length === 1 ? '' : 's'} lost a life.`
              : 'Everyone survived this one.'}
        </Note>
      )}
      {role !== 'player' && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {g.players.map((p) => (
            <li key={p.id} className={cn('flex items-center gap-2 rounded-xl px-3 py-2 ring-1', p.lives > 0 ? 'bg-white/[0.04] ring-white/10' : 'bg-wrong/5 opacity-50 ring-wrong/20')}>
              <Avatar name={p.name} size={28} />
              <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
              {p.lives > 0 ? (
                <span className={cn('text-xs', p.answered ? 'text-correct' : 'text-fog')}>{open ? (p.answered ? 'in' : '…') : `♥${p.lives}`}</span>
              ) : (
                <Skull className="size-4 text-wrong" aria-label="out" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

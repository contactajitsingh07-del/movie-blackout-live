import { useState } from 'react';
import { Skull } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Note, StageHeader, WinnerBanner, useSend, type StageProps } from '../components/kit';

type Team = 'red' | 'blue';
type Card = { word: string; revealed: boolean; color: 'red' | 'blue' | 'neutral' | 'assassin' | null; votes: string[] };
type G = {
  cards: Card[];
  endVotes: string[];
  turn: Team;
  phase: 'clue' | 'guess';
  clue: { word: string; count: number; team: Team } | null;
  guessesLeft: number | null;
  myTeam: Team | null;
  amSpymaster: boolean;
  myVote: number | 'end' | null;
  spymasters: { red: string; blue: string; redId: string; blueId: string };
  remaining: { red: number; blue: number };
  teams: Record<Team, { id: string; name: string }[]>;
  needVotes: number;
  winner: Team | null;
  reason: 'words' | 'assassin' | 'idle' | null;
  log: { team: Team; text: string }[];
};

const TEAM = {
  red: { name: 'Red', text: 'text-[#ff7a86]', bg: 'bg-[#ff5d6c]', soft: 'bg-[#ff5d6c]/15 ring-[#ff5d6c]/50' },
  blue: { name: 'Blue', text: 'text-[#7d9dff]', bg: 'bg-[#4f7cff]', soft: 'bg-[#4f7cff]/15 ring-[#4f7cff]/50' },
} as const;

function cardClass(c: Card, peek: boolean) {
  if (c.revealed) {
    return c.color === 'red'
      ? 'bg-[#ff5d6c] text-night ring-[#ff5d6c]'
      : c.color === 'blue'
        ? 'bg-[#4f7cff] text-white ring-[#4f7cff]'
        : c.color === 'assassin'
          ? 'bg-black text-wrong ring-wrong'
          : 'bg-[#d8cfb8] text-night/70 ring-[#d8cfb8]';
  }
  if (peek && c.color) {
    return c.color === 'red'
      ? 'bg-[#fbf6ea] text-night ring-4 ring-inset ring-[#ff5d6c]'
      : c.color === 'blue'
        ? 'bg-[#fbf6ea] text-night ring-4 ring-inset ring-[#4f7cff]'
        : c.color === 'assassin'
          ? 'bg-[#2a2a2a] text-white ring-4 ring-inset ring-black'
          : 'bg-[#fbf6ea] text-night ring-white/20';
  }
  return 'bg-[#fbf6ea] text-night ring-white/20';
}

export default function SpyGrid({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const over = view.status === 'finished';
  const me = view.me?.id;
  const t = TEAM[g.turn];
  const myTurnOp = role === 'player' && !over && g.phase === 'guess' && g.myTeam === g.turn && !g.amSpymaster;
  const myTurnSm = role === 'player' && !over && g.phase === 'clue' && g.myTeam === g.turn && g.amSpymaster;
  const peek = (role === 'player' && g.amSpymaster) || role === 'host' || over;

  return (
    <div className="grid gap-5">
      <StageHeader
        kicker={over ? 'Game over' : `${t.name} team’s turn · ${g.phase === 'clue' ? 'spymaster is thinking' : 'guessing'}`}
        title={
          over ? (
            g.winner ? <span className={TEAM[g.winner].text}>{TEAM[g.winner].name} wins</span> : 'A draw'
          ) : g.clue ? (
            <span>
              <span className={t.text}>{g.clue.word}</span> <span className="tabular text-mist">{g.clue.count === 0 ? '∞' : g.clue.count}</span>
            </span>
          ) : (
            <span className="text-mist">Waiting for a clue…</span>
          )
        }
        clock={!over ? clock : undefined}
        right={
          <div className="display tabular flex items-center gap-2 text-4xl font-black" aria-label={`Red ${g.remaining.red} left, Blue ${g.remaining.blue} left`}>
            <span className={TEAM.red.text}>{g.remaining.red}</span>
            <span className="text-fog">–</span>
            <span className={TEAM.blue.text}>{g.remaining.blue}</span>
          </div>
        }
      />
      {role === 'player' && g.myTeam && (
        <p className="text-sm text-mist">
          You’re on <span className={cn('font-semibold', TEAM[g.myTeam].text)}>{TEAM[g.myTeam].name}</span>
          {g.amSpymaster ? ' as spymaster — you can see the key. Don’t give it away!' : ` · spymaster: ${g.myTeam === 'red' ? g.spymasters.red : g.spymasters.blue}`}
        </p>
      )}
      {over && g.reason && (
        <WinnerBanner title={g.reason === 'assassin' ? 'The assassin was found' : g.reason === 'idle' ? 'Called off' : 'All agents found'}>
          {g.reason === 'idle' ? 'Several turns passed without a clue, so the team with fewer words left takes it.' : 'The full key is shown below.'}
        </WinnerBanner>
      )}
      {myTurnSm && <ClueForm onSend={(word, count) => send({ type: 'clue', word, count })} pending={pending} />}
      {myTurnOp && (
        <Note>
          Tap a word to vote. {g.needVotes} vote{g.needVotes > 1 ? 's' : ''} reveals it.{g.guessesLeft !== null ? ` ${g.guessesLeft} guess${g.guessesLeft === 1 ? '' : 'es'} left.` : ''}
        </Note>
      )}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5" role="group" aria-label="Word grid">
        {g.cards.map((c, i) => {
          const voted = g.myVote === i;
          return (
            <button
              key={i}
              type="button"
              data-testid={`card-${i}`}
              disabled={!myTurnOp || c.revealed || pending}
              onClick={() => void send({ type: 'vote', target: i })}
              aria-pressed={voted}
              aria-label={`${c.word}${c.revealed ? `, ${c.color}` : ''}${c.votes.length ? `, ${c.votes.length} votes` : ''}`}
              className={cn(
                'relative grid min-h-14 place-items-center rounded-lg px-1 py-2 text-center ring-1 transition sm:min-h-20 sm:rounded-xl',
                cardClass(c, peek),
                voted && 'outline outline-3 outline-offset-2 outline-cyan',
                myTurnOp && !c.revealed && 'hover:-translate-y-0.5',
              )}
            >
              <span className="display break-all text-[clamp(0.7rem,2.4vw,1.35rem)] font-black uppercase leading-none">{c.word}</span>
              {c.revealed && c.color === 'assassin' && <Skull className="absolute top-1 right-1 size-4" aria-hidden />}
              {c.votes.length > 0 && !c.revealed && (
                <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-cyan text-xs font-bold text-night" title={c.votes.join(', ')}>
                  {c.votes.length}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {myTurnOp && (
        <Button variant={g.myVote === 'end' ? 'primary' : 'secondary'} disabled={pending} onClick={() => void send({ type: 'vote', target: 'end' })}>
          Vote to end our turn {g.endVotes.length ? `(${g.endVotes.length})` : ''}
        </Button>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {(['red', 'blue'] as const).map((team) => (
          <div key={team} className={cn('rounded-2xl p-4 ring-1', TEAM[team].soft)}>
            <p className={cn('display text-2xl font-black', TEAM[team].text)}>{TEAM[team].name}</p>
            <p className="mt-1 text-sm text-mist">
              {g.teams[team].map((p) => (p.id === (team === 'red' ? g.spymasters.redId : g.spymasters.blueId) ? `${p.name} (spymaster)` : p.name) + (p.id === me ? ' ← you' : '')).join(', ')}
            </p>
          </div>
        ))}
      </div>
      {g.log.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {g.log.map((l, i) => (
            <li key={i} className={cn('rounded-lg bg-white/[0.03] px-3 py-1.5', TEAM[l.team].text)}>
              {l.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ClueForm({ onSend, pending }: { onSend: (word: string, count: number) => Promise<boolean>; pending: boolean }) {
  const [word, setWord] = useState('');
  const [count, setCount] = useState(1);
  const valid = /^[\p{L}\p{N}'-]+$/u.test(word.trim());
  return (
    <form
      className="grid gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10"
      onSubmit={async (e) => {
        e.preventDefault();
        if (valid && (await onSend(word.trim(), count))) setWord('');
      }}
    >
      <p className="font-semibold">Give your team a one-word clue</p>
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-0 flex-1" value={word} onChange={(e) => setWord(e.target.value.replace(/\s/g, ''))} maxLength={30} placeholder="One word" aria-label="Clue word" autoComplete="off" />
        <select value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Number of words" className="h-11 rounded-xl bg-night/70 px-3 ring-1 ring-white/12">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => (
            <option key={n} value={n}>
              {n === 0 ? '∞' : n}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={!valid || pending} loading={pending}>
          Send clue
        </Button>
      </div>
      <p className="text-xs text-fog">Not a word on the board. The number tells your team how many words it links.</p>
    </form>
  );
}

import { Eye, HeartPulse, Moon, Skull, Sun, Users, Vote } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Avatar } from '@/components/game/badges';
import { Button } from '@/components/ui/button';
import { Note, StageHeader, WinnerBanner, useSend, type StageProps } from '../components/kit';

type Role = 'mafia' | 'doctor' | 'detective' | 'villager';
type P = { id: string; name: string; alive: boolean; role: Role | null };
type G = {
  phase: 'roles' | 'night' | 'dawn' | 'discuss' | 'vote' | 'verdict';
  day: number;
  myRole: Role | null;
  amAlive: boolean | null;
  players: P[];
  mafiaKills: { by: string; target: string }[] | null;
  myAction: string | null;
  lastSave: string | null;
  inspections: { target: string; name: string; isMafia: boolean; day: number }[] | null;
  nightStatus: { mafia: boolean; doctor: boolean; detective: boolean } | null;
  votes: { voter: string; voterId: string; target: string }[] | null;
  myVote: string | null;
  dawn: { victim: string | null; saved: boolean; victimName: string | null; victimRole: Role | null } | null;
  verdict: { out: string | null; tally: Record<string, number>; skips: number; outName: string | null; outRole: Role | null } | null;
  winner: 'town' | 'mafia' | null;
  counts: { mafia: number; alive: number };
};

const ROLE_COPY: Record<Role, { title: string; body: string; cls: string }> = {
  mafia: { title: 'Mafia', body: 'Each night, agree with your partners on someone to eliminate. By day, blend in.', cls: 'bg-[#c43d4b]/15 ring-[#c43d4b]/50 text-[#ff8b96]' },
  doctor: { title: 'Doctor', body: 'Each night, protect one player. You can’t protect the same person two nights in a row.', cls: 'bg-correct/12 ring-correct/40 text-correct' },
  detective: { title: 'Detective', body: 'Each night, check one player to learn whether they’re Mafia. Use it wisely by day.', cls: 'bg-cyan/12 ring-cyan/40 text-cyan' },
  villager: { title: 'Villager', body: 'You have no night power. Listen, argue, and vote out the Mafia.', cls: 'bg-white/[0.06] ring-white/15 text-ink' },
};

export default function Mafia(props: StageProps<G>) {
  const g = props.view.game;
  const over = props.view.status === 'finished';
  const night = g.phase === 'night' || g.phase === 'roles';
  const title = over
    ? g.winner === 'town'
      ? 'The town wins'
      : g.winner === 'mafia'
        ? 'The Mafia wins'
        : 'Stalemate'
    : { roles: 'Roles are being dealt', night: 'Night falls', dawn: 'Morning', discuss: 'Discussion', vote: 'Vote', verdict: 'The verdict' }[g.phase];
  return (
    <div className={cn('grid gap-6 rounded-3xl p-1 transition-colors', night && !over && 'bg-[#05060f]/40')}>
      <StageHeader
        kicker={
          <span className="flex items-center gap-2">
            {night ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />} Day {g.day} · {g.counts.alive} alive
          </span>
        }
        title={title}
        clock={!over ? props.clock : undefined}
      />
      {over ? <Ending {...props} /> : props.role === 'player' ? <PlayerView {...props} /> : <TableView {...props} />}
    </div>
  );
}

function RoleCard({ role, compact }: { role: Role; compact?: boolean }) {
  const c = ROLE_COPY[role];
  return (
    <div className={cn('rounded-2xl ring-1', c.cls, compact ? 'px-4 py-3' : 'p-6')}>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] opacity-80">Your role</p>
      <p className={cn('display font-black', compact ? 'text-3xl' : 'text-6xl')}>{c.title}</p>
      {!compact && <p className="mt-2 text-mist">{c.body}</p>}
    </div>
  );
}

function PickList({ players, chosen, onPick, disabled, exclude, tag }: { players: P[]; chosen: string | null; onPick: (id: string) => void; disabled?: boolean; exclude?: (p: P) => boolean; tag?: (p: P) => string | null }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {players
        .filter((p) => p.alive)
        .map((p) => {
          const no = exclude?.(p) ?? false;
          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={disabled || no}
                onClick={() => onPick(p.id)}
                aria-pressed={chosen === p.id}
                className={cn(
                  'flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left ring-1 transition',
                  chosen === p.id ? 'bg-violet/25 ring-violet' : 'bg-white/[0.05] ring-white/12 enabled:hover:bg-white/[0.1]',
                  no && 'opacity-40',
                )}
              >
                <Avatar name={p.name} size={28} />
                <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                {tag?.(p) && <span className="text-xs text-fog">{tag(p)}</span>}
              </button>
            </li>
          );
        })}
    </ul>
  );
}

function Announcements({ g }: { g: G }) {
  return (
    <>
      {g.dawn && (g.phase === 'dawn' || g.phase === 'discuss') && (
        <Note tone={g.dawn.victim ? 'bad' : 'good'}>
          {g.dawn.victim
            ? `${g.dawn.victimName} was eliminated in the night${g.dawn.victimRole ? ` — they were ${ROLE_COPY[g.dawn.victimRole].title}` : ''}.`
            : g.dawn.saved
              ? 'The Mafia struck, but the Doctor saved their target!'
              : 'A quiet night. Nobody was eliminated.'}
        </Note>
      )}
      {g.verdict && g.phase === 'verdict' && (
        <Note tone={g.verdict.out ? 'warn' : 'neutral'}>
          {g.verdict.out
            ? `The town voted out ${g.verdict.outName}${g.verdict.outRole ? ` — ${ROLE_COPY[g.verdict.outRole].title}` : ''}.`
            : 'No majority. Nobody leaves today.'}
        </Note>
      )}
    </>
  );
}

function PlayerView({ view, act }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const me = view.me?.id;
  if (!g.myRole) return <Note>Waiting for your role…</Note>;
  const dead = g.amAlive === false;
  return (
    <div className="grid gap-5">
      <RoleCard role={g.myRole} compact={g.phase !== 'roles'} />
      {g.myRole === 'mafia' && (
        <p className="text-sm text-mist">
          <Users className="mr-1 inline size-4" aria-hidden />
          Your crew: {g.players.filter((p) => p.role === 'mafia' && p.id !== me).map((p) => p.name).join(', ') || 'just you'}
        </p>
      )}
      <Announcements g={g} />
      {dead && <Note tone="bad"><Skull className="mr-1 inline size-4" aria-hidden /> You’ve been eliminated. Stay quiet and enjoy the show.</Note>}
      {!dead && g.phase === 'night' && (
        <>
          {g.myRole === 'mafia' && (
            <div className="grid gap-3">
              <p className="font-semibold">Choose who to eliminate</p>
              <PickList
                players={g.players}
                chosen={g.myAction}
                disabled={pending}
                exclude={(p) => p.role === 'mafia'}
                tag={(p) => {
                  const n = (g.mafiaKills ?? []).filter((k) => k.target === p.id).length;
                  return n ? `${n} vote${n > 1 ? 's' : ''}` : null;
                }}
                onPick={(id) => void send({ type: 'kill', target: id })}
              />
            </div>
          )}
          {g.myRole === 'doctor' && (
            <div className="grid gap-3">
              <p className="flex items-center gap-2 font-semibold"><HeartPulse className="size-4 text-correct" aria-hidden /> Choose who to protect</p>
              <PickList players={g.players} chosen={g.myAction} disabled={pending || g.myAction !== null} exclude={(p) => p.id === g.lastSave} tag={(p) => (p.id === g.lastSave ? 'last night' : null)} onPick={(id) => void send({ type: 'save', target: id })} />
            </div>
          )}
          {g.myRole === 'detective' && (
            <div className="grid gap-3">
              <p className="flex items-center gap-2 font-semibold"><Eye className="size-4 text-cyan" aria-hidden /> Choose who to investigate</p>
              <PickList players={g.players} chosen={g.myAction} disabled={pending || g.myAction !== null} exclude={(p) => p.id === me} onPick={(id) => void send({ type: 'inspect', target: id })} />
            </div>
          )}
          {g.myRole === 'villager' && <Note>The town sleeps. Keep your eyes closed (figuratively) until morning.</Note>}
        </>
      )}
      {g.inspections && g.inspections.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {g.inspections.map((i) => (
            <li key={`${i.day}-${i.target}`} className={cn('rounded-lg px-3 py-1.5', i.isMafia ? 'bg-wrong/10 text-wrong' : 'bg-correct/10 text-correct')}>
              Night {i.day}: {i.name} {i.isMafia ? 'IS Mafia' : 'is not Mafia'}
            </li>
          ))}
        </ul>
      )}
      {g.phase === 'discuss' && !dead && <Note>Talk it out on the call. Voting opens when the timer ends (or the host moves on).</Note>}
      {g.phase === 'vote' && !dead && (
        <div className="grid gap-3">
          <p className="flex items-center gap-2 font-semibold"><Vote className="size-4" aria-hidden /> Who should leave the town?</p>
          <PickList players={g.players} chosen={g.myVote} disabled={pending} exclude={(p) => p.id === me} tag={(p) => tallyTag(g, p.id)} onPick={(id) => void send({ type: 'vote', target: id })} />
          <Button variant={g.myVote === 'skip' ? 'primary' : 'secondary'} disabled={pending} onClick={() => void send({ type: 'vote', target: 'skip' })}>
            Skip — not sure yet
          </Button>
        </div>
      )}
      {(g.phase === 'vote' || g.phase === 'verdict') && <VoteLog g={g} />}
    </div>
  );
}

function tallyTag(g: G, id: string) {
  const n = (g.votes ?? []).filter((v) => v.target === id).length;
  return n ? `${n}` : null;
}

function VoteLog({ g }: { g: G }) {
  if (!g.votes?.length) return null;
  const name = (id: string) => (id === 'skip' ? 'skip' : g.players.find((p) => p.id === id)?.name ?? '?');
  return (
    <p className="text-sm text-mist">
      {g.votes.map((v) => `${v.voter} → ${name(v.target)}`).join(' · ')}
    </p>
  );
}

function TableView({ view, role }: StageProps<G>) {
  const g = view.game;
  return (
    <div className="grid gap-5">
      <Announcements g={g} />
      {g.phase === 'roles' && <Note>Everyone is checking their phone for a secret role. {g.counts.mafia} Mafia are hiding among {g.players.length} players.</Note>}
      {g.phase === 'night' && role === 'host' && g.nightStatus && (
        <div className="flex flex-wrap gap-2 text-sm">
          {(['mafia', 'doctor', 'detective'] as const).map((k) => (
            <span key={k} className={cn('rounded-lg px-3 py-1.5 ring-1', g.nightStatus![k] ? 'bg-correct/10 text-correct ring-correct/30' : 'bg-white/[0.04] text-mist ring-white/10')}>
              {ROLE_COPY[k].title}: {g.nightStatus![k] ? 'done' : 'thinking…'}
            </span>
          ))}
        </div>
      )}
      {g.phase === 'night' && role === 'display' && <Note>The town sleeps… the Mafia, Doctor and Detective are making their moves.</Note>}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {g.players.map((p) => (
          <li key={p.id} className={cn('flex items-center gap-2 rounded-xl px-3 py-2 ring-1', p.alive ? 'bg-white/[0.04] ring-white/10' : 'bg-white/[0.02] opacity-45 ring-white/5')}>
            <Avatar name={p.name} size={30} />
            <span className={cn('min-w-0 flex-1 truncate font-semibold', !p.alive && 'line-through')}>{p.name}</span>
            {p.role && <span className={cn('rounded px-1.5 text-[11px] font-semibold ring-1', ROLE_COPY[p.role].cls)}>{ROLE_COPY[p.role].title}</span>}
            {g.phase === 'vote' && tallyTag(g, p.id) && <span className="tabular text-sm font-bold text-amber">{tallyTag(g, p.id)}</span>}
          </li>
        ))}
      </ul>
      {(g.phase === 'vote' || g.phase === 'verdict') && <VoteLog g={g} />}
      {role === 'host' && g.inspections && g.inspections.length > 0 && <p className="text-sm text-fog">Detective checks: {g.inspections.map((i) => `${i.name} (${i.isMafia ? 'Mafia' : 'clear'})`).join(', ')}</p>}
    </div>
  );
}

function Ending({ view }: StageProps<G>) {
  const g = view.game;
  return (
    <div className="grid gap-5">
      <WinnerBanner title={g.winner === 'town' ? 'Town wins!' : g.winner === 'mafia' ? 'Mafia wins!' : 'Nobody wins'}>
        {g.winner ? 'Every role is revealed below.' : 'Three full rounds passed with nobody eliminated, so the game ended in a stalemate.'}
      </WinnerBanner>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {g.players.map((p) => (
          <li key={p.id} className={cn('flex items-center gap-2 rounded-xl px-3 py-2 ring-1', p.role ? ROLE_COPY[p.role].cls : 'ring-white/10')}>
            <Avatar name={p.name} size={28} />
            <span className={cn('min-w-0 flex-1 truncate font-semibold text-ink', !p.alive && 'line-through opacity-70')}>{p.name}</span>
            <span className="text-xs font-semibold">{p.role ? ROLE_COPY[p.role].title : ''}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

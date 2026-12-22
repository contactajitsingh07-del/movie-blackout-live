import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Clapperboard, LogOut, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { api } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useAuth } from '@/hooks/useAuth';
import type { GameRow, GameStatus } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { ConfirmDialog } from '@/components/ui/dialog';
import { FullPageSpinner } from '@/components/ui/status-screen';
import { TopBar } from '@/components/layout/top-bar';
import { cn } from '@/lib/cn';
import { BRAND } from '@/lib/brand';
import { CATALOG, CATALOG_ORDER } from '@shared/deck/catalog';
import { deckApi, type HostSessionRow } from '@/deck/api';
import { GameCard } from '@/deck/components/GameCard';
import { GameIcon } from '@/deck/components/kit';
import { hostPath } from '@/pages/deck/GameInfo';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Passwords are at least 8 characters'),
});

export default function HostHome() {
  const auth = useAuth();
  if (auth.loading) return <FullPageSpinner />;
  return auth.isHost ? <Dashboard email={auth.email} /> : <HostLogin />;
}

function HostLogin() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/host';
  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), mode: 'onTouched' });
  const [busy, setBusy] = useState(false);

  const onSubmit = form.handleSubmit(async ({ email, password }) => {
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) {
          toast.success('Check your inbox to confirm your email, then sign in.');
          setMode('signin');
          return;
        }
      }
      await api.hostBootstrap();
      navigate(from === '/host' ? '/host' : from, { replace: true });
    } catch (err) {
      toast.error(describeError(err));
    } finally {
      setBusy(false);
    }
  });

  return (
    <div className="min-h-[100dvh]">
      <TopBar />
      <main className="mx-auto grid max-w-md gap-6 px-4 pt-6 pb-16">
        <div>
          <h1 className="display text-6xl font-black">{mode === 'signin' ? 'Host sign in' : 'Create a host account'}</h1>
          <p className="mt-2 text-mist">Hosts pick a game from the {BRAND.name}, run the lobby and control the clock. Players never need an account.</p>
        </div>
        <Panel className="p-6">
          <form className="grid gap-4" onSubmit={onSubmit} noValidate>
            <Field label="Work email" htmlFor="email" error={form.formState.errors.email?.message}>
              <Input id="email" type="email" autoComplete="email" aria-invalid={!!form.formState.errors.email} {...form.register('email')} />
            </Field>
            <Field label="Password" htmlFor="password" error={form.formState.errors.password?.message} hint={mode === 'signup' ? 'At least 8 characters.' : undefined}>
              <Input
                id="password"
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                aria-invalid={!!form.formState.errors.password}
                {...form.register('password')}
              />
            </Field>
            <Button type="submit" loading={busy} size="lg">
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </Button>
          </form>
        </Panel>
        <p className="text-center text-mist">
          {mode === 'signin' ? 'First time hosting?' : 'Already have an account?'}{' '}
          <button type="button" className="font-semibold text-cyan underline-offset-4 hover:underline" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>
            {mode === 'signin' ? 'Create a host account' : 'Sign in'}
          </button>
        </p>
      </main>
    </div>
  );
}

const STATUS_COPY: Record<GameStatus, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'text-mist ring-white/20' },
  lobby: { label: 'Lobby open', cls: 'text-cyan ring-cyan/40' },
  in_progress: { label: 'Live', cls: 'text-correct ring-correct/40' },
  paused: { label: 'Paused', cls: 'text-amber ring-amber/40' },
  completed: { label: 'Finished', cls: 'text-violet ring-violet/40' },
  cancelled: { label: 'Cancelled', cls: 'text-fog ring-white/15' },
};

function nextRoute(g: GameRow) {
  switch (g.status) {
    case 'draft':
      return { to: `/host/games/${g.id}/edit`, label: 'Edit draft' };
    case 'lobby':
      return { to: `/host/games/${g.id}/lobby`, label: 'Open lobby' };
    case 'in_progress':
    case 'paused':
      return { to: `/host/games/${g.id}/control`, label: 'Open control room' };
    case 'completed':
      return { to: `/results/${g.id}`, label: 'View results' };
    default:
      return null;
  }
}

function Dashboard({ email }: { email: string | null }) {
  const qc = useQueryClient();
  const games = useQuery({ queryKey: ['my-games'], queryFn: api.listMyGames });
  const [toDelete, setToDelete] = useState<GameRow | null>(null);
  const del = useMutation({
    mutationFn: (id: string) => api.deleteGame(id),
    onSuccess: () => {
      toast.success('Game deleted');
      setToDelete(null);
      void qc.invalidateQueries({ queryKey: ['my-games'] });
    },
    onError: (e) => toast.error(describeError(e)),
  });

  return (
    <div className="min-h-[100dvh]">
      <TopBar brandTo="/host">
        <span className="hidden text-sm text-fog sm:inline">{email}</span>
        <Button variant="ghost" size="sm" onClick={() => supabase.auth.signOut()}>
          <LogOut className="size-4" aria-hidden /> Sign out
        </Button>
      </TopBar>
      <main className="mx-auto grid max-w-7xl gap-8 px-4 pb-16 sm:px-6">
        <section className="grid gap-4" aria-labelledby="pick">
          <div>
            <h1 id="pick" className="display text-6xl font-black">
              Pick today’s game
            </h1>
            <p className="mt-1 text-mist">Every game opens a lobby with its own room code. Players join the same way for all of them.</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="host-catalog">
            {CATALOG_ORDER.map((id) => (
              <li key={id} className="grid">
                <GameCard meta={CATALOG[id]} to={hostPath(CATALOG[id])} />
              </li>
            ))}
          </ul>
        </section>

        <DeckSessions />

        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="display text-4xl font-black">Movie Blackout and Rebus Puzzles games</h2>
          <Button asChild>
            <Link to="/host/games/new">
              <Plus className="size-5" aria-hidden /> New Movie Blackout
            </Link>
          </Button>
        </div>

        {games.isLoading && <FullPageSpinner label="Loading your games" />}
        {games.isError && <p className="text-wrong">{describeError(games.error)}</p>}
        {games.data?.length === 0 && (
          <Panel className="grid justify-items-start gap-3 p-8">
            <Clapperboard className="size-8 text-cyan" aria-hidden />
            <h2 className="display text-4xl font-extrabold">No Movie Blackout or Rebus Puzzles games yet</h2>
            <p className="max-w-prose text-mist">
              Movie Blackout starts with 20 questions and Rebus Puzzles starts with 30. You can edit, reorder or add questions before you open the lobby.
            </p>
            <Button asChild>
              <Link to="/host/games/new">Create your first game</Link>
            </Button>
          </Panel>
        )}

        {!!games.data?.length && (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="game-list">
            {games.data.map((g) => {
              const next = nextRoute(g);
              const st = STATUS_COPY[g.status];
              return (
                <li key={g.id} className="solid-panel grid gap-4 rounded-[var(--radius-panel)] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold">{g.title}</h2>
                      <p className="text-sm text-fog">
                        Created {new Date(g.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ring-1', st.cls)}>{st.label}</span>
                  </div>
                  <p className="display tabular text-3xl font-extrabold tracking-[0.18em] text-mist" aria-label={`Room code ${g.room_code.split('').join(' ')}`}>
                    {g.room_code}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {next && (
                      <Button asChild size="sm">
                        <Link to={next.to}>{next.label}</Link>
                      </Button>
                    )}
                    {g.status === 'lobby' && (
                      <Button asChild size="sm" variant="secondary">
                        <Link to={`/host/games/${g.id}/edit`}>Edit questions</Link>
                      </Button>
                    )}
                    {['draft', 'lobby', 'completed', 'cancelled'].includes(g.status) && (
                      <Button size="sm" variant="ghost" onClick={() => setToDelete(g)} aria-label={`Delete ${g.title}`}>
                        <Trash2 className="size-4" aria-hidden /> Delete
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Delete this game?"
        description={`“${toDelete?.title}” and its results will be permanently removed. This can’t be undone.`}
        confirmLabel="Delete game"
        destructive
        loading={del.isPending}
        onConfirm={() => toDelete && del.mutate(toDelete.id)}
      />
    </div>
  );
}

const DECK_STATUS: Record<HostSessionRow['status'], { label: string; cls: string }> = {
  lobby: { label: 'Lobby open', cls: 'text-cyan ring-cyan/40' },
  playing: { label: 'Live', cls: 'text-correct ring-correct/40' },
  finished: { label: 'Finished', cls: 'text-violet ring-violet/40' },
  cancelled: { label: 'Cancelled', cls: 'text-fog ring-white/15' },
};

function DeckSessions() {
  const q = useQuery({ queryKey: ['deck-history'], queryFn: deckApi.history, refetchInterval: 15000 });
  if (q.isLoading) return null;
  if (q.isError) return <p className="text-wrong">{describeError(q.error)}</p>;
  const rows = q.data ?? [];
  if (!rows.length) return null;
  return (
    <section className="grid gap-4" aria-labelledby="sessions">
      <h2 id="sessions" className="display text-4xl font-black">
        Your sessions
      </h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="deck-sessions">
        {rows.slice(0, 30).map((r) => {
          const meta = CATALOG[r.game_id];
          const st = DECK_STATUS[r.status];
          return (
            <li key={r.id} className="solid-panel grid gap-3 rounded-[var(--radius-panel)] p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: meta.accent }}>
                    <GameIcon name={meta.icon} className="size-4" /> {meta.name}
                  </p>
                  <h3 className="truncate text-lg font-semibold">{r.title}</h3>
                  <p className="text-sm text-fog">
                    {new Date(r.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {r.players} player{r.players === 1 ? '' : 's'}
                  </p>
                </div>
                <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ring-1', st.cls)}>{st.label}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm" variant={r.status === 'finished' ? 'secondary' : 'primary'}>
                  <Link to={`/host/deck/${r.id}`}>{r.status === 'lobby' ? 'Open lobby' : r.status === 'playing' ? 'Open control room' : 'View results'}</Link>
                </Button>
                {(r.status === 'lobby' || r.status === 'playing') && <span className="display tabular text-xl font-black tracking-[0.15em] text-mist">{r.code}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

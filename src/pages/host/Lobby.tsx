import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { AlertTriangle, Check, Copy, MonitorPlay, Pencil, UserX, X } from 'lucide-react';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { describeError } from '@/lib/errors';
import { cn } from '@/lib/cn';
import { useGameSync } from '@/hooks/useGameSync';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { ConfirmDialog } from '@/components/ui/dialog';
import { FullPageSpinner, StatusScreen } from '@/components/ui/status-screen';
import { TopBar } from '@/components/layout/top-bar';
import { Avatar } from '@/components/game/badges';
import { ConnectionPill } from '@/components/game/connection-pill';

export function joinUrl(code: string) {
  return `${env.publicOrigin}/join?code=${code}`;
}

export default function Lobby() {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const { state, error, connection } = useGameSync(gameId, 'host');
  const validation = useQuery({ queryKey: ['validate', gameId], queryFn: () => api.validateGame(gameId!), refetchInterval: 5000 });
  const [confirmStart, setConfirmStart] = useState(false);
  const [toRemove, setToRemove] = useState<{ id: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  // Live join notifications.
  useEffect(() => {
    if (!state) return;
    const ids = new Set(state.players.map((p) => p.id));
    if (seen.current) {
      for (const p of state.players) if (!seen.current.has(p.id)) toast(`${p.display_name} joined`, { duration: 2500 });
    }
    seen.current = ids;
  }, [state]);

  const start = useMutation({
    mutationFn: () => api.startGame(gameId!),
    onSuccess: () => navigate(`/host/games/${gameId}/control`),
    onError: (e) => {
      setConfirmStart(false);
      toast.error(describeError(e));
    },
  });
  const remove = useMutation({
    mutationFn: (pid: string) => api.removeParticipant(gameId!, pid),
    onSuccess: () => {
      toast.success('Player removed');
      setToRemove(null);
    },
    onError: (e) => toast.error(describeError(e)),
  });

  if (error && !state)
    return (
      <StatusScreen icon={<AlertTriangle className="size-7" />} title="Can’t open this lobby" tone="error" actions={<Button asChild><Link to="/host">Your games</Link></Button>}>
        {describeError(error)}
      </StatusScreen>
    );
  if (!state) return <FullPageSpinner label="Opening lobby" />;
  if (state.game.status === 'draft') return <Navigate to={`/host/games/${gameId}/edit`} replace />;
  if (['in_progress', 'paused'].includes(state.game.status)) return <Navigate to={`/host/games/${gameId}/control`} replace />;
  if (state.game.status === 'completed') return <Navigate to={`/results/${gameId}`} replace />;

  const code = state.game.room_code;
  const url = joinUrl(code);
  const players = state.players;
  const online = players.filter((p) => p.online).length;
  const s = state.game.settings;
  const v = validation.data;
  const checks = [
    { ok: !!v && v.issues.length === 0, label: v ? (v.issues.length ? `${v.issues.length} question problem${v.issues.length === 1 ? '' : 's'} to fix` : `${v.question_count} questions ready`) : 'Checking questions' },
    { ok: players.length >= s.min_players, label: `At least ${s.min_players} player${s.min_players === 1 ? '' : 's'} joined (${players.length} so far)` },
    { ok: players.length <= s.max_players, label: `Room limit ${s.max_players} players` },
    { ok: online === players.length, label: online === players.length ? 'Everyone is connected' : `${players.length - online} player${players.length - online === 1 ? ' is' : 's are'} offline`, soft: true },
  ];
  const canStart = checks.filter((c) => !c.soft).every((c) => c.ok) && state.game.status === 'lobby';

  return (
    <div className="min-h-[100dvh]">
      <TopBar brandTo="/host">
        <ConnectionPill status={connection} />
        <Button asChild variant="ghost" size="sm">
          <Link to={`/host/games/${gameId}/edit`}><Pencil className="size-4" aria-hidden /> Edit questions</Link>
        </Button>
        <Button asChild variant="secondary" size="sm">
          <a href={`/display/${gameId}`} target="_blank" rel="noreferrer"><MonitorPlay className="size-4" aria-hidden /> Audience screen</a>
        </Button>
      </TopBar>
      <main className="mx-auto grid max-w-7xl gap-6 px-4 pb-16 sm:px-6 lg:grid-cols-[1fr_1fr]">
        <Panel className="grid content-start gap-6 p-6 sm:p-8">
          <div>
            <p className="text-mist">{state.game.title}</p>
            <h1 className="display text-4xl font-black">Join at {env.publicOrigin.replace(/^https?:\/\//, '')}/join</h1>
          </div>
          <div className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
            <div className="rounded-2xl bg-white p-3 shadow-[0_0_60px_-10px_rgb(63_216_242/0.6)]">
              <QRCodeSVG value={url} size={176} level="M" aria-label={`QR code for ${url}`} />
            </div>
            <div className="grid gap-3">
              <p className="text-sm font-semibold text-mist">Room code</p>
              <p className="display tabular text-[clamp(3.5rem,10vw,6.5rem)] font-black leading-none tracking-[0.12em] text-cyan" data-testid="room-code" aria-label={`Room code ${code.split('').join(' ')}`}>
                {code}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await navigator.clipboard.writeText(url);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                >
                  {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                  {copied ? 'Link copied' : 'Copy join link'}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => navigator.clipboard.writeText(code).then(() => toast.success('Code copied'))}>
                  Copy code
                </Button>
              </div>
            </div>
          </div>

          <section aria-labelledby="checklist" className="grid gap-3">
            <h2 id="checklist" className="display text-2xl font-extrabold">Ready to start?</h2>
            <ul className="grid gap-2">
              {checks.map((c) => (
                <li key={c.label} className={cn('flex items-center gap-2', c.ok ? 'text-correct' : c.soft ? 'text-amber' : 'text-mist')}>
                  {c.ok ? <Check className="size-5" aria-hidden /> : c.soft ? <AlertTriangle className="size-5" aria-hidden /> : <X className="size-5" aria-hidden />}
                  {c.label}
                </li>
              ))}
            </ul>
            <Button size="lg" className="mt-2 w-full sm:w-auto" disabled={!canStart} onClick={() => setConfirmStart(true)} data-testid="start-game">
              Start the game
            </Button>
            {!s.late_join && <p className="text-sm text-fog">Late joining is off: nobody can join once you start.</p>}
          </section>
        </Panel>

        <Panel className="grid content-start gap-4 p-6 sm:p-8">
          <div className="flex items-baseline justify-between">
            <h2 className="display text-4xl font-black">Players</h2>
            <p className="display tabular text-4xl font-black text-amber" data-testid="player-count" aria-live="polite">
              {players.length}
              <span className="text-2xl text-fog">/{s.max_players}</span>
            </p>
          </div>
          <p className="text-sm text-fog">{online} online. Names are unique per room.</p>
          {players.length === 0 ? (
            <div className="rounded-xl bg-white/[0.03] p-6 text-center text-mist">
              Waiting for the first player. Share the QR code or the room code.
            </div>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2" data-testid="lobby-players">
              <AnimatePresence initial={false}>
                {players.map((p) => (
                  <motion.li
                    key={p.id}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/10"
                  >
                    <Avatar name={p.display_name} online={p.online} size={34} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{p.display_name}</span>
                    <Button variant="ghost" size="icon" aria-label={`Remove ${p.display_name}`} onClick={() => setToRemove({ id: p.id, name: p.display_name })}>
                      <UserX className="size-4" />
                    </Button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </Panel>
      </main>

      <ConfirmDialog
        open={confirmStart}
        onOpenChange={setConfirmStart}
        title="Start the game?"
        description={`${players.length} player${players.length === 1 ? '' : 's'} will see question 1 right away. Questions, answers and scoring lock once the game starts.`}
        confirmLabel="Start now"
        loading={start.isPending}
        onConfirm={() => start.mutate()}
      />
      <ConfirmDialog
        open={!!toRemove}
        onOpenChange={(o) => !o && setToRemove(null)}
        title={`Remove ${toRemove?.name}?`}
        description="They’ll be taken out of the room and can’t rejoin this game from the same device."
        confirmLabel="Remove player"
        destructive
        loading={remove.isPending}
        onConfirm={() => toRemove && remove.mutate(toRemove.id)}
      />
    </div>
  );
}

import { Suspense, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Ban, Check, Copy, Loader2, Pause, SearchX, UserX, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { env } from '@/lib/env';
import { cn } from '@/lib/cn';
import { errorCode } from '@/lib/errors';
import { Avatar } from '@/components/game/badges';
import { Button } from '@/components/ui/button';
import { StatusScreen } from '@/components/ui/status-screen';
import { CATALOG } from '@shared/deck/catalog';
import type { SessionView } from '@shared/deck/protocol';
import { STAGES } from '../registry';
import { DeckPodium, GameIcon, ScoreList, type StageProps } from './kit';

export function joinUrl(code: string) {
  return `${env.publicOrigin}/join?code=${code}`;
}

export function GameBadge({ view, size = 'md' }: { view: SessionView; size?: 'md' | 'lg' }) {
  const meta = CATALOG[view.gameId];
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold', size === 'lg' ? 'text-lg' : 'text-sm')} style={{ color: meta.accent }}>
      <GameIcon name={meta.icon} className={size === 'lg' ? 'size-5' : 'size-4'} />
      {meta.name}
    </span>
  );
}

/** QR code, room code and copy buttons for the lobby. */
export function JoinCard({ code, compact }: { code: string; compact?: boolean }) {
  const url = joinUrl(code);
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn('grid items-center gap-6', !compact && 'sm:grid-cols-[auto_1fr]')}>
      <div className="w-fit rounded-2xl bg-white p-3 shadow-[0_0_60px_-10px_rgb(63_216_242/0.6)]">
        <QRCodeSVG value={url} size={compact ? 150 : 200} level="M" aria-label={`QR code for ${url}`} />
      </div>
      <div className="grid min-w-0 gap-2">
        <p className="text-sm font-semibold break-all text-mist">Go to {env.publicOrigin.replace(/^https?:\/\//, '')}/join and enter</p>
        <p className="display tabular text-[clamp(2.6rem,5.5vw,5.5rem)] font-black leading-none tracking-[0.08em] break-all text-cyan" data-testid="room-code" aria-label={`Room code ${code.split('').join(' ')}`}>
          {code}
        </p>
        {!compact && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                } catch {
                  toast.error('Couldn’t copy. Select the code instead.');
                }
              }}
            >
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? 'Link copied' : 'Copy join link'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function LobbyPlayers({ view, onKick }: { view: SessionView; onKick?: (id: string, name: string) => void }) {
  const meta = CATALOG[view.gameId];
  return (
    <section className="grid gap-3" aria-labelledby="lobby-players">
      <div className="flex items-baseline justify-between">
        <h2 id="lobby-players" className="display text-3xl font-extrabold">
          Players
        </h2>
        <p className="tabular text-mist" data-testid="player-count">
          {view.players.length} / {meta.maxPlayers}
        </p>
      </div>
      {view.players.length === 0 ? (
        <p className="rounded-xl bg-white/[0.03] px-4 py-6 text-center text-mist ring-1 ring-white/10">Waiting for the first player…</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="lobby-list">
          {view.players.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 ring-1 ring-white/10">
              <span className="relative">
                <Avatar name={p.name} size={30} />
                <span className={cn('absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-[#12182d]', p.online ? 'bg-correct' : 'bg-fog')} aria-label={p.online ? 'online' : 'away'} />
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
              {onKick && (
                <button type="button" className="rounded-md p-1 text-fog hover:bg-white/10 hover:text-wrong" aria-label={`Remove ${p.name}`} onClick={() => onKick(p.id, p.name)}>
                  <UserX className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Stage(props: StageProps) {
  const Comp = STAGES[props.view.gameId];
  return (
    <Suspense
      fallback={
        <div className="grid place-items-center py-16 text-mist">
          <Loader2 className="size-6 animate-spin" aria-label="Loading game" />
        </div>
      }
    >
      <Comp {...props} />
    </Suspense>
  );
}

export function PausedBanner() {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-amber/10 px-4 py-3 text-amber ring-1 ring-amber/30" role="status">
      <Pause className="size-5" aria-hidden /> The host paused the game. The clock is stopped.
    </div>
  );
}

export function FinalResults({ view, meId, children }: { view: SessionView; meId?: string | null; children?: ReactNode }) {
  return (
    <div className="grid gap-8">
      {view.scores.length > 0 && <DeckPodium rows={view.scores} />}
      {children}
      <ScoreList rows={view.scores} meId={meId} title="Final scores" final />
    </div>
  );
}

/** Designed error states shared by every deck screen. */
export function SessionError({ error, home = '/' }: { error: unknown; home?: string }) {
  const code = errorCode(error);
  if (code === 'removed') {
    return (
      <StatusScreen icon={<Ban className="size-7" />} title="You were removed" tone="error" actions={<Button asChild><Link to="/join">Join another game</Link></Button>}>
        The host removed you from this game.
      </StatusScreen>
    );
  }
  if (code === 'not_found') {
    return (
      <StatusScreen icon={<SearchX className="size-7" />} title="Game not found" actions={<Button asChild><Link to={home}>Go back</Link></Button>}>
        This game doesn’t exist, or you haven’t joined it on this device.
      </StatusScreen>
    );
  }
  return (
    <StatusScreen icon={<WifiOff className="size-7" />} title="Can’t reach the game" tone="error" actions={<Button onClick={() => window.location.reload()}>Try again</Button>}>
      Check your connection. We keep retrying in the background.
    </StatusScreen>
  );
}

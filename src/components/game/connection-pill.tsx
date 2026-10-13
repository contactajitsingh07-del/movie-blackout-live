import { Radio, RefreshCw, WifiOff } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { ConnectionStatus } from '@/hooks/useGameSync';

const COPY: Record<ConnectionStatus, string> = {
  connecting: 'Connecting',
  live: 'Live',
  polling: 'Synced',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
};

export function ConnectionPill({ status, className }: { status: ConnectionStatus; className?: string }) {
  const bad = status === 'offline' || status === 'reconnecting';
  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="connection"
      data-status={status}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1',
        bad ? 'bg-wrong/10 text-wrong ring-wrong/40' : 'bg-correct/10 text-correct ring-correct/30',
        className,
      )}
    >
      {status === 'offline' ? (
        <WifiOff className="size-3.5" aria-hidden />
      ) : status === 'reconnecting' || status === 'connecting' ? (
        <RefreshCw className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <Radio className="size-3.5" aria-hidden />
      )}
      {COPY[status]}
    </span>
  );
}

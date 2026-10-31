import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { errorCode } from '@/lib/errors';
import { blendOffset } from '@/lib/time';
import { useNetwork } from '@/hooks/useNetwork';
import type { ConnectionStatus } from '@/hooks/useGameSync';
import type { HostAction, SessionView } from '@shared/deck/protocol';
import { deckApi } from './api';

export type DeckMode = 'player' | 'host' | 'display';

const FATAL = ['not_found', 'removed', 'not_authenticated'];

/**
 * Keeps a deck screen in sync with the server.
 *  - Realtime inserts on `deck_events` trigger a refetch (answer-free signal).
 *  - Polling keeps everything working when websockets are blocked.
 *  - The client refetches just after each phase deadline; the server's lazy
 *    tick then moves the game on. No client ever decides a phase is over.
 */
export function useDeck(id: string | undefined, mode: DeckMode, opts: { fastPollMs?: number } = {}) {
  const qc = useQueryClient();
  const online = useNetwork();
  const offsetRef = useRef<number | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [realtime, setRealtime] = useState<'connecting' | 'live' | 'down'>('connecting');
  const [failures, setFailures] = useState(0);
  const key = ['deck', mode, id];

  const absorb = useCallback(
    (view: SessionView, sentAt: number, receivedAt: number) => {
      const sample = view.serverNow - (sentAt + receivedAt) / 2;
      offsetRef.current = blendOffset(offsetRef.current, sample, receivedAt - sentAt);
      setOffsetMs(offsetRef.current);
    },
    [],
  );

  const query = useQuery({
    queryKey: key,
    enabled: Boolean(id),
    queryFn: async () => {
      const sentAt = Date.now();
      const view = await deckApi.state(id!, mode === 'display' ? 'display' : undefined);
      absorb(view, sentAt, Date.now());
      return view;
    },
    refetchInterval: (q) => {
      const v = q.state.data as SessionView | undefined;
      if (v && (v.status === 'finished' || v.status === 'cancelled')) return false;
      if (opts.fastPollMs) return opts.fastPollMs;
      return realtime === 'live' ? 7000 : 2000;
    },
    refetchIntervalInBackground: mode !== 'player',
    retry: (count, err) => !FATAL.includes(errorCode(err) ?? '') && count < 60,
    retryDelay: (n) => Math.min(8000, 500 * 2 ** n),
    staleTime: 0,
  });

  useEffect(() => {
    if (query.isError) setFailures((f) => f + 1);
    else if (query.isSuccess) setFailures(0);
  }, [query.isError, query.isSuccess, query.dataUpdatedAt]);

  const timer = useRef<number | null>(null);
  const refetchIn = useCallback(
    (ms: number) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        void qc.invalidateQueries({ queryKey: key });
      }, ms);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc, id, mode],
  );

  useEffect(() => {
    if (!id) return;
    let channel: RealtimeChannel | null = supabase
      .channel(`deck-events:${id}:${mode}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'deck_events', filter: `session_id=eq.${id}` }, () => {
        // Spread player refetches so 13 phones don't all land in the same ms.
        refetchIn(mode === 'player' ? 40 + Math.random() * 250 : 30);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtime('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setRealtime('down');
      });
    return () => {
      if (channel) void supabase.removeChannel(channel);
      channel = null;
    };
  }, [id, mode, refetchIn]);

  const view = query.data;
  useEffect(() => {
    if (!view || view.paused || view.deadline === null || view.status !== 'playing') return;
    const serverNow = Date.now() + (offsetRef.current ?? 0);
    // Host and display tick the game on time; phones follow a moment later.
    const jitter = mode === 'player' ? 300 + Math.random() * 500 : 120;
    const t = window.setTimeout(() => void qc.invalidateQueries({ queryKey: key }), Math.max(60, view.deadline - serverNow + jitter));
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.deadline, view?.paused, view?.status, view?.version]);

  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && refetchIn(0);
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refetchIn]);
  useEffect(() => {
    if (online) refetchIn(0);
  }, [online, refetchIn]);

  /** Applies a fresher view returned by an action. */
  const accept = useCallback(
    (next: SessionView) => {
      qc.setQueryData<SessionView>(key, (prev) => (prev && prev.version > next.version ? prev : next));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc, id, mode],
  );

  const act = useCallback(
    async (action: Record<string, unknown>) => {
      const sentAt = Date.now();
      const next = await deckApi.act(id!, action);
      absorb(next, sentAt, Date.now());
      accept(next);
      return next;
    },
    [id, absorb, accept],
  );

  const host = useCallback(
    async (action: HostAction) => {
      const sentAt = Date.now();
      const next = await deckApi.host(id!, action);
      absorb(next, sentAt, Date.now());
      if (mode === 'host') accept(next);
      else void qc.invalidateQueries({ queryKey: key });
      return next;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, absorb, accept, mode],
  );

  let connection: ConnectionStatus;
  if (!online) connection = 'offline';
  else if (failures > 0) connection = 'reconnecting';
  else if (!view) connection = 'connecting';
  else connection = realtime === 'live' ? 'live' : 'polling';

  return {
    view,
    error: query.error,
    isLoading: query.isLoading,
    offsetMs,
    connection,
    realtimeLive: realtime === 'live',
    act,
    host,
    refetch: () => qc.invalidateQueries({ queryKey: key }),
  };
}

/** Milliseconds left in the current phase, ticking ~4×/s. */
export function usePhaseClock(view: SessionView | undefined, offsetMs: number) {
  const [now, setNow] = useState(() => Date.now());
  const running = Boolean(view && view.status === 'playing' && !view.paused && view.deadline !== null);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [running]);
  if (!view || view.deadline === null) return { remaining: 0, total: view?.phaseMs ?? 0, active: false, paused: Boolean(view?.paused) };
  if (view.paused) return { remaining: view.pausedRemaining ?? 0, total: view.phaseMs ?? 0, active: false, paused: true };
  return { remaining: Math.max(0, view.deadline - (now + offsetMs)), total: view.phaseMs ?? 0, active: true, paused: false };
}

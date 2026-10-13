import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { api } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { blendOffset, estimateOffset } from '@/lib/time';
import { errorCode } from '@/lib/errors';
import type { GameState, HostState } from '@/lib/types';
import { useNetwork } from './useNetwork';

export type SyncMode = 'player' | 'host' | 'display';
export type ConnectionStatus = 'connecting' | 'live' | 'polling' | 'reconnecting' | 'offline';

type StateFor<M extends SyncMode> = M extends 'host' ? HostState : GameState;

/**
 * Keeps a screen in sync with the authoritative game state.
 *
 *  - Realtime: inserts on `game_events` (answer-free signals) trigger a refetch.
 *  - Polling: a fallback cadence (fast when realtime is down) so the game keeps
 *    working on networks that block websockets.
 *  - Deadlines: the client refetches right after the deadline so the server's
 *    lazy close/score runs promptly; no client ever decides the round is over.
 */
export function useGameSync<M extends SyncMode>(gameId: string | undefined, mode: M) {
  const qc = useQueryClient();
  const online = useNetwork();
  const offsetRef = useRef<number | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [realtime, setRealtime] = useState<'connecting' | 'live' | 'down'>('connecting');
  const [failures, setFailures] = useState(0);
  const key = ['game-state', mode, gameId];

  const fetchState = useCallback(async () => {
    const sentAt = Date.now();
    const data = mode === 'host' ? await api.hostState(gameId!) : await api.gameState(gameId!);
    const receivedAt = Date.now();
    const sample = estimateOffset(data.server_now, sentAt, receivedAt);
    offsetRef.current = blendOffset(offsetRef.current, sample, receivedAt - sentAt);
    setOffsetMs(offsetRef.current);
    return data as StateFor<M>;
  }, [gameId, mode]);

  const query = useQuery({
    queryKey: key,
    queryFn: fetchState,
    enabled: Boolean(gameId),
    refetchInterval: (q) => {
      const status = (q.state.data as GameState | undefined)?.game.status;
      if (status === 'completed' || status === 'cancelled') return false;
      return realtime === 'live' ? 6000 : 2000;
    },
    refetchIntervalInBackground: mode !== 'player',
    retry: (count, err) => !['game_not_found', 'removed_from_game', 'not_authenticated'].includes(errorCode(err) ?? '') && count < 50,
    retryDelay: (attempt) => Math.min(8000, 500 * 2 ** attempt),
    staleTime: 0,
  });

  useEffect(() => {
    if (query.isError) setFailures((f) => f + 1);
    else if (query.isSuccess) setFailures(0);
  }, [query.isError, query.isSuccess, query.dataUpdatedAt]);

  const refetchSoon = useRef<number | null>(null);
  const scheduleRefetch = useCallback(
    (delay: number) => {
      if (refetchSoon.current) window.clearTimeout(refetchSoon.current);
      refetchSoon.current = window.setTimeout(() => {
        refetchSoon.current = null;
        void qc.invalidateQueries({ queryKey: key });
      }, delay);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc, gameId, mode],
  );

  // Realtime subscription to answer-free event signals.
  useEffect(() => {
    if (!gameId) return;
    let channel: RealtimeChannel | null = null;
    channel = supabase
      .channel(`game-events:${gameId}:${mode}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'game_events', filter: `game_id=eq.${gameId}` },
        (payload) => {
          const type = (payload.new as { type?: string }).type;
          if (type === 'submission_received' && mode === 'player') return;
          // Spread player refetches over a short window to avoid a thundering herd.
          scheduleRefetch(mode === 'player' ? 60 + Math.random() * 300 : 40);
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtime('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setRealtime('down');
      });
    return () => {
      if (channel) void supabase.removeChannel(channel);
    };
  }, [gameId, mode, scheduleRefetch]);

  // Refetch right after deadlines and auto-advance moments.
  const data = query.data as GameState | undefined;
  const round = data?.round;
  useEffect(() => {
    if (!round || !data) return;
    const offset = offsetRef.current ?? 0;
    const serverNow = Date.now() + offset;
    let at: number | null = null;
    if (round.status === 'open') at = new Date(round.ends_at).getTime() + 250;
    else if (round.status === 'revealed' && data.game.settings.advance_mode === 'auto' && round.revealed_at) {
      at = new Date(round.revealed_at).getTime() + data.game.settings.auto_advance_delay_seconds * 1000 + 250;
    }
    if (at === null) return;
    const delay = Math.max(50, at - serverNow + (mode === 'player' ? Math.random() * 400 : 0));
    const id = window.setTimeout(() => void qc.invalidateQueries({ queryKey: key }), delay);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.id, round?.status, round?.ends_at, round?.revealed_at, data?.game.settings.advance_mode]);

  // Refresh on focus/visibility and when the network comes back.
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && scheduleRefetch(0);
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [scheduleRefetch]);
  useEffect(() => {
    if (online) scheduleRefetch(0);
  }, [online, scheduleRefetch]);

  let connection: ConnectionStatus;
  if (!online) connection = 'offline';
  else if (failures > 0) connection = 'reconnecting';
  else if (!query.data) connection = 'connecting';
  else connection = realtime === 'live' ? 'live' : 'polling';

  return {
    state: query.data as StateFor<M> | undefined,
    error: query.error,
    isLoading: query.isLoading,
    offsetMs,
    connection,
    refetch: () => qc.invalidateQueries({ queryKey: key }),
  };
}

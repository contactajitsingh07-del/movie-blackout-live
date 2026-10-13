// The server owns time. Clients estimate their offset from the server clock
// using the request midpoint, then derive the countdown from the
// authoritative deadline — they never run an independent timer.

export function estimateOffset(serverNowIso: string, sentAt: number, receivedAt: number): number {
  const midpoint = (sentAt + receivedAt) / 2;
  return new Date(serverNowIso).getTime() - midpoint;
}

/** Smooths successive offset samples, preferring low-latency ones. */
export function blendOffset(previous: number | null, sample: number, rttMs: number): number {
  if (previous === null) return sample;
  const weight = rttMs < 150 ? 0.5 : rttMs < 600 ? 0.25 : 0.1;
  return previous + (sample - previous) * weight;
}

export type TimerInput = {
  status: 'open' | 'paused' | 'closed' | 'revealed' | 'void';
  ends_at: string;
  remaining_ms: number | null;
  duration_ms: number;
};

export function remainingMs(round: TimerInput, clientNow: number, offsetMs: number): number {
  if (round.status === 'paused') return Math.max(0, round.remaining_ms ?? 0);
  if (round.status !== 'open') return 0;
  const serverNow = clientNow + offsetMs;
  return Math.max(0, new Date(round.ends_at).getTime() - serverNow);
}

export function progress(round: TimerInput, remaining: number): number {
  if (round.duration_ms <= 0) return 0;
  return Math.min(1, Math.max(0, remaining / round.duration_ms));
}

export function formatSeconds(ms: number): string {
  return String(Math.ceil(ms / 1000));
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  return `${(ms / 1000).toFixed(1)}s`;
}

export const WARNING_THRESHOLD_MS = 10_000;

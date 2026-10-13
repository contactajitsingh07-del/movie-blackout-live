import { useEffect, useState } from 'react';
import { remainingMs, type TimerInput } from '@/lib/time';

/** Re-renders ~4×/s with the time left, derived from the server deadline. */
export function useCountdown(round: TimerInput | null | undefined, offsetMs: number) {
  const [now, setNow] = useState(() => Date.now());
  const active = round?.status === 'open';
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [active]);
  if (!round) return 0;
  return remainingMs(round, now, offsetMs);
}

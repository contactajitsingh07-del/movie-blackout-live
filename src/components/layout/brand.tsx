import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn';

/** Wordmark: the second word sits on a redaction bar. */
export function Brand({ className, to = '/' }: { className?: string; to?: string }) {
  return (
    <Link to={to} className={cn('display inline-flex items-center gap-2 text-2xl font-black', className)} aria-label="Movie Blackout Live home">
      <span>Movie</span>
      <span className="rounded-[4px] bg-black px-1.5 py-0.5 text-cyan ring-1 ring-white/15">Blackout</span>
    </Link>
  );
}

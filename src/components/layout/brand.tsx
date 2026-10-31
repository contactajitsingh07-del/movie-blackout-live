import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { BRAND } from '@/lib/brand';

/** Platform wordmark: a stacked-cards mark plus the brand name. */
export function Brand({ className, to = '/' }: { className?: string; to?: string }) {
  const [first, ...rest] = BRAND.name.split(' ');
  return (
    <Link to={to} className={cn('display inline-flex items-center gap-2.5 text-2xl font-black', className)} aria-label={`${BRAND.name} home`}>
      <span aria-hidden className="relative inline-block h-7 w-6">
        <span className="absolute inset-0 rotate-[-12deg] rounded-[5px] bg-violet" />
        <span className="absolute inset-0 rotate-[6deg] rounded-[5px] bg-amber" />
        <span className="absolute inset-0 grid place-items-center rounded-[5px] bg-cyan text-[13px] text-night">★</span>
      </span>
      <span>{first}</span>
      {rest.length > 0 && <span className="rounded-[4px] bg-black px-1.5 py-0.5 text-cyan ring-1 ring-white/15">{rest.join(' ')}</span>}
    </Link>
  );
}

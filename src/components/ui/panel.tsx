import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export function Panel({ className, solid, ...props }: HTMLAttributes<HTMLDivElement> & { solid?: boolean }) {
  return <div className={cn(solid ? 'solid-panel' : 'glass', 'rounded-[var(--radius-panel)]', className)} {...props} />;
}

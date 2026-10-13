import type { ReactNode } from 'react';
import { Brand } from './brand';

export function TopBar({ children, brandTo }: { children?: ReactNode; brandTo?: string }) {
  return (
    <header className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
      <Brand to={brandTo} />
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}

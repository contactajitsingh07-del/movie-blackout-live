import type { ReactNode } from 'react';
import { Panel } from './panel';

/** Full-page designed state for errors, empty rooms, waiting, etc. */
export function StatusScreen({
  icon,
  title,
  children,
  actions,
  tone = 'neutral',
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  tone?: 'neutral' | 'error' | 'success';
}) {
  const ring = tone === 'error' ? 'text-wrong' : tone === 'success' ? 'text-correct' : 'text-cyan';
  return (
    <main className="grid min-h-[100dvh] place-items-center px-4 py-10">
      <Panel className="w-full max-w-md p-8 text-center">
        <div className={`mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-white/6 ${ring}`} aria-hidden>
          {icon}
        </div>
        <h1 className="display text-4xl font-extrabold">{title}</h1>
        {children && <div className="mt-3 text-mist">{children}</div>}
        {actions && <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">{actions}</div>}
      </Panel>
    </main>
  );
}

export function FullPageSpinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-[60dvh] place-items-center" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-mist">
        <span className="size-3 animate-ping rounded-full bg-cyan" aria-hidden />
        {label}…
      </div>
    </div>
  );
}

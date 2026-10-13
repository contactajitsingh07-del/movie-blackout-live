import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { PublicQuestion } from '@/lib/types';
import { DifficultyBadge, IndustryBadge } from './badges';
import { MemeImage } from './meme-image';

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

export function questionCounter(position: number, total: number) {
  return `QUESTION ${String(position).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
}

/** Shared presentation of a case: header, meme, clues. Answer-free by type. */
export function QuestionStage({
  question,
  total,
  gameId,
  large,
  split,
  hint,
  className,
  children,
}: {
  question: PublicQuestion;
  total: number;
  gameId?: string;
  large?: boolean;
  /** Put the meme and the clues side by side on wide screens. */
  split?: boolean;
  hint?: string | null;
  className?: string;
  /** Rendered under the clues (e.g. the answer box). */
  children?: ReactNode;
}) {
  return (
    <section className={cn('grid gap-4', className)} aria-labelledby="case-heading">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="case-heading" className={cn('display tabular whitespace-nowrap font-extrabold text-mist', large ? 'text-3xl' : 'text-xl')}>
          {questionCounter(question.position, total)}
        </h2>
        <IndustryBadge industry={question.industry} size={large ? 'lg' : 'md'} />
        <DifficultyBadge difficulty={question.difficulty} />
      </header>

      <div className={cn('grid gap-4', (large || split) && 'lg:grid-cols-[1.15fr_1fr] lg:items-start lg:gap-6')}>
        <div className="grid gap-2">
          <MemeImage image={question.image} memeFormat={question.meme_format} gameId={gameId} priority />
          <p className="text-sm text-mist">
            <span className="text-fog">Meme format:</span> <span className="font-semibold text-ink">{question.meme_format}</span>
          </p>
        </div>

        <div className="grid gap-3">
          {question.teaser && (
            <p className={cn('display font-bold text-ink', large ? 'text-4xl' : 'text-2xl sm:text-3xl')}>{question.teaser}</p>
          )}
          <ol className="grid gap-2.5" aria-label="Clues">
            {question.clues.map((clue, i) => (
              <li key={i} className="solid-panel grid grid-cols-[auto_1fr] gap-x-3 rounded-xl p-3.5">
                <span
                  className="display row-span-2 grid size-9 place-items-center rounded-lg bg-violet/18 text-xl font-black text-violet"
                  aria-hidden
                >
                  {i + 1}
                </span>
                <span className="text-xs font-semibold text-fog">{clue.label ? titleCase(clue.label) : `Clue ${i + 1}`}</span>
                <span className={cn('leading-snug', large ? 'text-xl' : 'text-[15px] sm:text-base')}>{clue.text}</span>
              </li>
            ))}
          </ol>
          {question.emoji_clue && (
            <p className="text-2xl" aria-label={`Emoji clue: ${question.emoji_clue}`}>
              {question.emoji_clue}
            </p>
          )}
          {hint && (
            <p className="rounded-xl bg-amber/10 p-3 text-amber ring-1 ring-amber/30" role="note">
              <span className="font-semibold">Hint:</span> {hint}
            </p>
          )}
          {children}
        </div>
      </div>
    </section>
  );
}

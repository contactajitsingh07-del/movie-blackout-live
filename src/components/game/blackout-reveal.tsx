import { cn } from '@/lib/cn';

/**
 * The signature moment: the answer sits under a black redaction bar that
 * lifts away at the reveal. Before the reveal there is no answer in the DOM —
 * only an empty bar.
 */
export function BlackoutReveal({
  title,
  explanation,
  large,
  verdict,
  answerLabel = 'The movie was',
}: {
  title: string | null;
  explanation?: string | null;
  large?: boolean;
  verdict?: { is_correct: boolean; points: number; answered: boolean } | null;
  answerLabel?: string;
}) {
  return (
    <div className="grid gap-3" data-testid="reveal">
      <p className="text-sm font-semibold text-mist">{title ? answerLabel : 'Answer hidden until time is up'}</p>
      <div className="relative w-fit max-w-full">
        <p
          className={cn('display font-black text-ink', large ? 'text-6xl sm:text-7xl' : 'text-4xl sm:text-5xl', !title && 'invisible')}
          aria-live="polite"
        >
          {title ?? 'Classified title'}
        </p>
        <span
          aria-hidden
          className={cn('blackout-bar absolute -inset-x-2 -inset-y-1 rounded-md', title && 'animate-blackout')}
        />
      </div>
      {verdict && title && (
        <p
          className={cn('text-lg font-semibold', verdict.is_correct ? 'text-correct' : 'text-wrong')}
          data-testid="verdict"
        >
          {verdict.is_correct
            ? `You got it. +${verdict.points} points`
            : verdict.answered
              ? 'Not this time. 0 points'
              : 'No answer. 0 points'}
        </p>
      )}
      {title && explanation && <p className="max-w-prose text-mist">{explanation}</p>}
    </div>
  );
}

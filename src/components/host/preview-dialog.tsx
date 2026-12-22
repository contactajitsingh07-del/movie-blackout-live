import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PublicQuestion, QuestionRow } from '@/lib/types';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { answerPlaceholder, QuestionStage } from '@/components/game/question-stage';
import { CountdownRing } from '@/components/game/countdown';
import { BlackoutReveal } from '@/components/game/blackout-reveal';
import { cn } from '@/lib/cn';

export function toPublic(q: QuestionRow, position: number, hintsEnabled: boolean): PublicQuestion {
  return {
    position,
    industry: q.industry,
    difficulty: q.difficulty,
    meme_format: q.meme_format,
    teaser: q.teaser,
    image: { source: q.image_source, path: q.image_path, alt: q.image_alt, width: q.image_width, height: q.image_height },
    clues: q.clues,
    emoji_clue: q.emoji_clue,
    has_hint: hintsEnabled && !!q.hint?.trim(),
    points: q.base_points,
    explanation_bonus_points: q.explanation_bonus_points,
  };
}

/** Shows exactly what players will see, then the reveal, for each question. */
export function PreviewDialog({
  open,
  onOpenChange,
  questions,
  startIndex,
  defaultTimer,
  hintsEnabled,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  questions: QuestionRow[];
  startIndex: number;
  defaultTimer: number;
  hintsEnabled: boolean;
}) {
  const [i, setI] = useState(startIndex);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (open) {
      setI(startIndex);
      setRevealed(false);
    }
  }, [open, startIndex]);
  const q = questions[i];
  if (!q) return null;
  const rebus = q.industry === 'Rebus';
  const secs = q.time_limit_seconds ?? defaultTimer;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Player preview" description="This is the player screen. The answer stays hidden until you reveal it here." wide>
      <div className="grid gap-5" data-testid="preview">
        <div className={cn('gap-4', rebus ? 'grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start' : 'flex items-start justify-between')}>
          <QuestionStage question={toPublic(q, i + 1, hintsEnabled)} total={questions.length} className="flex-1" />
          <div className={rebus ? 'max-sm:row-start-1 max-sm:justify-self-end' : undefined}>
            <CountdownRing remainingMs={secs * 1000} durationMs={secs * 1000} status="open" size={rebus ? 60 : 80} />
          </div>
        </div>
        <div className="flex gap-2">
          <Input placeholder={answerPlaceholder(q.industry)} aria-label="Answer (preview only)" disabled />
          <Button disabled>Submit</Button>
          {q.hint && hintsEnabled && <Button variant="secondary" disabled>Hint</Button>}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <BlackoutReveal title={revealed ? q.movie_title : null} explanation={q.explanation} answerLabel={rebus ? 'The answer was' : undefined} />
          <Button variant="secondary" onClick={() => setRevealed((r) => !r)}>
            {revealed ? 'Hide answer' : 'Reveal answer'}
          </Button>
        </div>
        <div className="flex justify-between border-t border-white/10 pt-4">
          <Button variant="ghost" disabled={i === 0} onClick={() => { setI(i - 1); setRevealed(false); }}>
            <ChevronLeft className="size-4" aria-hidden /> Previous
          </Button>
          <span className="self-center text-sm text-fog">{i + 1} of {questions.length}</span>
          <Button variant="ghost" disabled={i >= questions.length - 1} onClick={() => { setI(i + 1); setRevealed(false); }}>
            Next <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

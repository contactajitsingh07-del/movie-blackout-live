import { useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Plus, Trash2, XCircle } from 'lucide-react';
import { questionSchema, type QuestionData, type QuestionInput } from '@/lib/validation';
import { matchAnswer, matchRebusAnswer } from '@/lib/normalize';
import type { QuestionRow } from '@/lib/types';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { ImageField } from './image-field';

export const EMPTY_QUESTION: QuestionInput = {
  movie_title: '',
  industry: 'Hollywood',
  difficulty: 'Hard',
  meme_format: '',
  teaser: '',
  image_source: 'none',
  image_path: null,
  image_alt: '',
  image_width: null,
  image_height: null,
  clues: [
    { label: '', text: '' },
    { label: '', text: '' },
    { label: '', text: '' },
  ],
  emoji_clue: '',
  hint: '',
  accepted_answers: [],
  explanation: '',
  base_points: 100,
  time_limit_seconds: null,
  explanation_bonus_points: 20,
  attribution: '',
};

export const EMPTY_REBUS_QUESTION: QuestionInput = {
  ...EMPTY_QUESTION,
  industry: 'Rebus',
  meme_format: 'Visual rebus',
  clues: [{ label: '', text: '' }],
};

export function toInput(q: QuestionRow): QuestionInput {
  return {
    movie_title: q.movie_title,
    industry: q.industry,
    difficulty: q.difficulty,
    meme_format: q.meme_format,
    teaser: q.teaser ?? '',
    image_source: q.image_source,
    image_path: q.image_path,
    image_alt: q.image_alt ?? '',
    image_width: q.image_width,
    image_height: q.image_height,
    clues: q.clues.map((c) => ({ label: c.label ?? '', text: c.text })),
    emoji_clue: q.emoji_clue ?? '',
    hint: q.hint ?? '',
    accepted_answers: q.accepted_answers,
    explanation: q.explanation ?? '',
    base_points: q.base_points,
    time_limit_seconds: q.time_limit_seconds,
    explanation_bonus_points: q.explanation_bonus_points,
    attribution: q.attribution ?? '',
  };
}

export function QuestionEditor({
  open,
  onOpenChange,
  initial,
  onSave,
  gameId,
  defaultTimer,
  title,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial: QuestionInput;
  onSave: (q: QuestionData) => Promise<void>;
  gameId?: string;
  defaultTimer: number;
  title: string;
}) {
  const form = useForm<QuestionInput, unknown, QuestionData>({
    resolver: zodResolver(questionSchema),
    mode: 'onChange',
    defaultValues: initial,
  });
  const { register, control, watch, setValue, formState, reset, handleSubmit } = form;
  const clues = useFieldArray({ control, name: 'clues' });
  const [saving, setSaving] = useState(false);
  const [aliasesText, setAliasesText] = useState((initial.accepted_answers ?? []).join('\n'));
  const [probe, setProbe] = useState('');

  useEffect(() => {
    if (open) {
      reset(initial);
      setAliasesText((initial.accepted_answers ?? []).join('\n'));
      setProbe('');
    }
  }, [open, initial, reset]);

  const e = formState.errors;
  const rebus = initial.industry === 'Rebus';
  const title_ = watch('movie_title');
  const aliases = watch('accepted_answers');
  const probeMatch = useMemo(() => {
    const match = rebus ? matchRebusAnswer : matchAnswer;
    return probe.trim() ? match(probe, title_ ?? '', aliases ?? []) : undefined;
  }, [probe, title_, aliases, rebus]);
  const image = {
    image_source: watch('image_source'),
    image_path: watch('image_path') ?? null,
    image_alt: watch('image_alt') ?? null,
    image_width: watch('image_width') ?? null,
    image_height: watch('image_height') ?? null,
  };

  const submit = handleSubmit(async (data) => {
    setSaving(true);
    try {
      await onSave(data);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  });

  const errorCount = Object.keys(e).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description="The answer, aliases, hint and explanation stay private until the reveal." wide>
      <form onSubmit={submit} className="grid gap-6" noValidate>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="grid content-start gap-4">
            <Field label={rebus ? 'Answer word or phrase' : 'Movie title (the answer)'} htmlFor="q-title" error={e.movie_title?.message}>
              <Input id="q-title" aria-invalid={!!e.movie_title} {...register('movie_title')} placeholder={rebus ? 'Think outside the box' : 'The Lord of the Rings: The Fellowship of the Ring'} />
            </Field>
            <Field
              label="Accepted variants"
              htmlFor="q-aliases"
              error={e.accepted_answers?.message ?? e.accepted_answers?.root?.message}
              hint={rebus ? 'One per line. Capitalization, punctuation, and articles such as “a,” “an,” and “the” are handled automatically.' : 'One per line. Case, spacing, punctuation and a leading “The” are ignored automatically.'}
            >
              <Textarea
                id="q-aliases"
                value={aliasesText}
                onChange={(ev) => {
                  setAliasesText(ev.target.value);
                  setValue(
                    'accepted_answers',
                    ev.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                    { shouldValidate: true, shouldDirty: true },
                  );
                }}
                placeholder={rebus ? 'Think out of the box' : 'LOTR\nLord of the Rings: The Fellowship of the Ring'}
              />
            </Field>
            <div className="grid gap-1.5 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
              <label htmlFor="q-probe" className="text-sm font-semibold">Test an answer</label>
              <div className="flex items-center gap-2">
                <Input id="q-probe" value={probe} onChange={(ev) => setProbe(ev.target.value)} placeholder="Type what a player might enter" />
                {probeMatch !== undefined &&
                  (probeMatch ? (
                    <CheckCircle2 className="size-6 shrink-0 text-correct" aria-label="Accepted" />
                  ) : (
                    <XCircle className="size-6 shrink-0 text-wrong" aria-label="Not accepted" />
                  ))}
              </div>
              {probeMatch !== undefined && (
                <p className={cn('text-sm', probeMatch ? 'text-correct' : 'text-wrong')} aria-live="polite">
                  {probeMatch ? `Accepted (matches “${probeMatch}”)` : 'Not accepted. Add it as a variant if it should count.'}
                </p>
              )}
            </div>

            {!rebus && <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-semibold">Industry</legend>
              <Controller
                control={control}
                name="industry"
                render={({ field }) => (
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Industry">
                    {(['Hollywood', 'Bollywood'] as const).map((ind) => (
                      <button
                        key={ind}
                        type="button"
                        role="radio"
                        aria-checked={field.value === ind}
                        onClick={() => field.onChange(ind)}
                        className={cn(
                          'display rounded-xl px-3 py-3 text-xl font-black uppercase tracking-wider ring-1 transition',
                          field.value === ind
                            ? ind === 'Hollywood'
                              ? 'bg-cyan/15 text-cyan ring-cyan/60'
                              : 'bg-bollywood/15 text-bollywood ring-bollywood/60'
                            : 'text-mist ring-white/15 hover:ring-white/30',
                        )}
                      >
                        {ind}
                      </button>
                    ))}
                  </div>
                )}
              />
              {e.industry && <p className="text-sm text-wrong">{e.industry.message}</p>}
            </fieldset>}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Difficulty" htmlFor="q-diff">
                <Select id="q-diff" {...register('difficulty')}>
                  {['Easy', 'Medium', 'Hard', 'Expert'].map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Points" htmlFor="q-points" error={e.base_points?.message}>
                <Input id="q-points" type="number" min={10} max={1000} {...register('base_points', { valueAsNumber: true })} />
              </Field>
              <Field label="Time limit (s)" htmlFor="q-time" error={e.time_limit_seconds?.message} hint={`Blank uses the game default (${defaultTimer}s).`}>
                <Input
                  id="q-time"
                  type="number"
                  min={10}
                  max={600}
                  {...register('time_limit_seconds', { setValueAs: (v) => (v === '' || v === null || Number.isNaN(Number(v)) ? null : Number(v)) })}
                />
              </Field>
              <Field label="Explanation bonus" htmlFor="q-bonus" error={e.explanation_bonus_points?.message}>
                <Input id="q-bonus" type="number" min={0} max={200} {...register('explanation_bonus_points', { valueAsNumber: true })} />
              </Field>
            </div>

            <Field label="Hint" htmlFor="q-hint" error={e.hint?.message} hint="Optional. Using it lowers the points for this question.">
              <Textarea id="q-hint" {...register('hint')} />
            </Field>
            <Field label="Explanation of the clue chain" htmlFor="q-expl" error={e.explanation?.message} hint="Shown at the reveal; helps you judge explanation bonuses.">
              <Textarea id="q-expl" {...register('explanation')} />
            </Field>
          </div>

          <div className="grid content-start gap-4">
            {!rebus && <>
              <Field label="Meme format" htmlFor="q-format" error={e.meme_format?.message} hint="Also shown on the fallback card if the image can’t load.">
                <Input id="q-format" aria-invalid={!!e.meme_format} {...register('meme_format')} placeholder="Distracted Boyfriend" />
              </Field>
              <Field label="Case headline" htmlFor="q-teaser" error={e.teaser?.message} hint="Optional one-liner, e.g. “A village gets a very bad offer”.">
                <Input id="q-teaser" {...register('teaser')} />
              </Field>
            </>}
            <div className="grid gap-1.5">
              <span className="text-sm font-semibold">{rebus ? 'Puzzle image' : 'Meme image'}</span>
              <ImageField
                value={image}
                memeFormat={watch('meme_format') ?? ''}
                gameId={gameId}
                error={e.image_path?.message}
                rebus={rebus}
                onChange={(v) => {
                  for (const [k, val] of Object.entries(v)) setValue(k as keyof QuestionInput, val as never, { shouldValidate: true, shouldDirty: true });
                  if (rebus && v.image_alt) setValue('clues.0.text', v.image_alt, { shouldValidate: true, shouldDirty: true });
                }}
              />
            </div>
            {(!rebus || image.image_source !== 'none') && (
              <Field label={rebus ? 'Puzzle description' : 'Image description (alt text)'} htmlFor="q-alt" error={e.image_alt?.message} hint={rebus ? 'Describe the arrangement without giving away the phrase. This text is also used if the image fails to load.' : 'Describe what’s in the picture without giving away the movie.'}>
                <Textarea id="q-alt" className="min-h-16" {...register('image_alt', {
                  onChange: (event) => {
                    if (rebus) setValue('clues.0.text', event.target.value, { shouldValidate: true, shouldDirty: true });
                  },
                })} />
              </Field>
            )}
            <Field label="Image source or credit" htmlFor="q-attr" error={e.attribution?.message}>
              <Input id="q-attr" {...register('attribution')} />
            </Field>
          </div>
        </div>

        {(!rebus || image.image_source === 'none') && <fieldset className="grid gap-3">
          <legend className="display mb-2 text-2xl font-extrabold">{rebus ? 'Text clues' : 'Clues'}</legend>
          {(e.clues?.message ?? e.clues?.root?.message) && <p className="text-sm text-wrong">{e.clues?.message ?? e.clues?.root?.message}</p>}
          {clues.fields.map((f, i) => (
            <div key={f.id} className="grid gap-2 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10 sm:grid-cols-[10rem_1fr_auto] sm:items-start">
              <Input aria-label={`Clue ${i + 1} label`} placeholder={`Clue ${i + 1}`} {...register(`clues.${i}.label`)} />
              <div className="grid gap-1">
                <Textarea
                  aria-label={`Clue ${i + 1} text`}
                  className="min-h-14"
                  aria-invalid={!!e.clues?.[i]?.text}
                  {...register(`clues.${i}.text`)}
                />
                {e.clues?.[i]?.text && <p className="text-sm text-wrong">{e.clues[i]?.text?.message}</p>}
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove clue ${i + 1}`} disabled={clues.fields.length <= 1} onClick={() => clues.remove(i)}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" size="sm" disabled={clues.fields.length >= 6} onClick={() => clues.append({ label: '', text: '' })}>
              <Plus className="size-4" aria-hidden /> Add clue
            </Button>
            {!rebus && <Field label="Emoji clue (optional)" htmlFor="q-emoji" error={e.emoji_clue?.message} className="min-w-48 flex-1">
              <Input id="q-emoji" {...register('emoji_clue')} />
            </Field>}
          </div>
        </fieldset>}

        <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 flex flex-wrap items-center justify-between gap-3 rounded-b-[var(--radius-panel)] border-t border-white/10 bg-[#141a33] px-6 py-4">
          <p className={cn('text-sm', errorCount ? 'text-wrong' : 'text-fog')} aria-live="polite">
            {errorCount ? `Fix ${errorCount} field${errorCount === 1 ? '' : 's'} to save.` : formState.isDirty ? 'Unsaved changes' : 'No changes yet'}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={errorCount > 0}>
              Save question
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

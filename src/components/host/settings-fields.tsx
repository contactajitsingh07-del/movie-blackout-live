import { Controller, useForm, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { DEFAULT_SETTINGS, settingsSchema } from '@/lib/validation';
import { hintedPoints } from '@/lib/scoring';
import { Field, Input, Select } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';

export type SettingsValues = z.output<typeof settingsSchema>;

export function useSettingsForm(defaults?: Partial<SettingsValues> | null) {
  return useForm<z.input<typeof settingsSchema>, unknown, SettingsValues>({
    resolver: zodResolver(settingsSchema),
    mode: 'onChange',
    defaultValues: { ...DEFAULT_SETTINGS, ...defaults, scoring: { ...DEFAULT_SETTINGS.scoring, ...defaults?.scoring } },
  });
}

type Form = UseFormReturn<z.input<typeof settingsSchema>, unknown, SettingsValues>;

export function SettingsFields({ form, disabled }: { form: Form; disabled?: boolean }) {
  const { register, control, watch, formState } = form;
  const e = formState.errors;
  const hints = watch('hints_enabled');
  const penalty = Number(watch('scoring.hint_penalty_percent')) || 0;
  const speed = watch('scoring.speed_bonus_enabled');
  const advance = watch('advance_mode');

  const num = (name: Parameters<typeof register>[0]) => ({
    ...register(name, { valueAsNumber: true }),
    type: 'number' as const,
    inputMode: 'numeric' as const,
    disabled,
  });

  return (
    <fieldset className="grid gap-6" disabled={disabled}>
      <section className="grid gap-4">
        <h3 className="display text-2xl font-extrabold">Timing</h3>
        <div className="grid gap-4">
          <Field label="Seconds per question" htmlFor="default_timer_seconds" error={e.default_timer_seconds?.message} hint="Questions can override this.">
            <Input id="default_timer_seconds" min={10} max={600} aria-invalid={!!e.default_timer_seconds} {...num('default_timer_seconds')} />
          </Field>
          <Field label="Answer reveal" htmlFor="reveal_mode">
            <Select id="reveal_mode" {...register('reveal_mode')} disabled={disabled}>
              <option value="auto">Reveal as soon as time is up</option>
              <option value="manual">I reveal each answer myself</option>
            </Select>
          </Field>
          <Field label="Next question" htmlFor="advance_mode">
            <Select id="advance_mode" {...register('advance_mode')} disabled={disabled}>
              <option value="manual">I move to the next question</option>
              <option value="auto">Move on automatically after the reveal</option>
            </Select>
          </Field>
          {advance === 'auto' && (
            <Field label="Seconds on the reveal screen" htmlFor="auto_advance_delay_seconds" error={e.auto_advance_delay_seconds?.message}>
              <Input id="auto_advance_delay_seconds" min={3} max={120} {...num('auto_advance_delay_seconds')} />
            </Field>
          )}
        </div>
      </section>

      <section className="grid gap-4">
        <h3 className="display text-2xl font-extrabold">Answers & scoring</h3>
        <Controller
          control={control}
          name="allow_answer_change"
          render={({ field }) => (
            <Switch id="allow_answer_change" checked={!!field.value} onCheckedChange={field.onChange} disabled={disabled} label="Players can change their answer" description="Only the last answer before the deadline counts." />
          )}
        />
        <Controller
          control={control}
          name="hints_enabled"
          render={({ field }) => (
            <Switch id="hints_enabled" checked={!!field.value} onCheckedChange={field.onChange} disabled={disabled} label="Hints" description={hints ? `A correct answer after a hint earns ${hintedPoints(100, penalty)} instead of 100.` : 'Players can’t ask for hints.'} />
          )}
        />
        {hints && (
          <Field label="Hint penalty (%)" htmlFor="hint_penalty" error={e.scoring?.hint_penalty_percent?.message} className="sm:max-w-xs">
            <Input id="hint_penalty" min={0} max={90} {...num('scoring.hint_penalty_percent')} />
          </Field>
        )}
        <Controller
          control={control}
          name="scoring.speed_bonus_enabled"
          render={({ field }) => (
            <Switch id="speed_bonus_enabled" checked={!!field.value} onCheckedChange={field.onChange} disabled={disabled} label="Speed bonus" description="Correct answers earn extra points for time left: max × time left ÷ question time, rounded down." />
          )}
        />
        {speed && (
          <Field label="Maximum speed bonus" htmlFor="speed_bonus_max" error={e.scoring?.speed_bonus_max?.message} className="sm:max-w-xs">
            <Input id="speed_bonus_max" min={0} max={500} {...num('scoring.speed_bonus_max')} />
          </Field>
        )}
        <Controller
          control={control}
          name="scoring.explanation_bonus_enabled"
          render={({ field }) => (
            <Switch id="explanation_bonus_enabled" checked={!!field.value} onCheckedChange={field.onChange} disabled={disabled} label="Explanation bonus" description="After a reveal, you can award bonus points to players who explain the clue chain." />
          )}
        />
      </section>

      <section className="grid gap-4">
        <h3 className="display text-2xl font-extrabold">Players</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Maximum players" htmlFor="max_players" error={e.max_players?.message}>
            <Input id="max_players" min={1} max={500} {...num('max_players')} />
          </Field>
          <Field label="Minimum players to start" htmlFor="min_players" error={e.min_players?.message}>
            <Input id="min_players" min={1} {...num('min_players')} />
          </Field>
        </div>
        <Controller
          control={control}
          name="late_join"
          render={({ field }) => (
            <Switch id="late_join" checked={!!field.value} onCheckedChange={field.onChange} disabled={disabled} label="Allow late joining" description="Let people join after the game starts. They score from the question they join on." />
          )}
        />
      </section>
    </fieldset>
  );
}

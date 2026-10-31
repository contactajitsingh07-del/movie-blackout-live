import { cn } from '@/lib/cn';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import type { SettingField } from '@shared/deck/catalog';

export type SettingsValue = Record<string, number | boolean | string | string[]>;

export function defaults(fields: SettingField[]): SettingsValue {
  return Object.fromEntries(fields.map((f) => [f.key, f.default]));
}

/** Validates the same ranges the server enforces; returns field → message. */
export function validate(fields: SettingField[], v: SettingsValue): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const x = v[f.key];
    if (f.type === 'number' && (typeof x !== 'number' || !Number.isFinite(x) || x < f.min || x > f.max)) errors[f.key] = `Enter ${f.min}–${f.max}.`;
    if (f.type === 'multi' && (!Array.isArray(x) || x.length < f.min)) errors[f.key] = `Pick at least ${f.min}.`;
    if (f.type === 'text' && typeof x === 'string' && x.length > f.maxLength) errors[f.key] = `Up to ${f.maxLength} characters.`;
  }
  return errors;
}

export function SettingsForm({ fields, value, onChange, errors }: { fields: SettingField[]; value: SettingsValue; onChange: (v: SettingsValue) => void; errors: Record<string, string> }) {
  const set = (k: string, x: SettingsValue[string]) => onChange({ ...value, [k]: x });
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {fields.map((f) => {
        const id = `setting-${f.key}`;
        const wide = f.type === 'text' || f.type === 'multi';
        if (f.type === 'boolean') {
          return (
            <div key={f.key} className="rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10">
              <Switch id={id} checked={Boolean(value[f.key])} onCheckedChange={(c) => set(f.key, c)} label={f.label} description={f.help} />
            </div>
          );
        }
        return (
          <Field key={f.key} label={f.label} htmlFor={id} hint={f.help ?? (f.type === 'number' ? `${f.min}–${f.max}${f.unit ? ` ${f.unit}` : ''}` : undefined)} error={errors[f.key]} className={cn(wide && 'sm:col-span-2')}>
            {f.type === 'number' && (
              <Input id={id} type="number" inputMode="numeric" min={f.min} max={f.max} step={f.step ?? 1} value={String(value[f.key] ?? '')} aria-invalid={!!errors[f.key]} onChange={(e) => set(f.key, e.target.value === '' ? Number.NaN : Number(e.target.value))} />
            )}
            {f.type === 'select' && (
              <select id={id} value={String(value[f.key])} onChange={(e) => set(f.key, e.target.value)} className="h-11 w-full rounded-xl bg-night/70 px-3.5 ring-1 ring-white/12 focus:ring-2 focus:ring-cyan focus:outline-none">
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
            {f.type === 'multi' && (
              <div id={id} className="flex flex-wrap gap-2" role="group" aria-label={f.label}>
                {f.options.map((o) => {
                  const list = (value[f.key] as string[]) ?? [];
                  const on = list.includes(o.value);
                  return (
                    <button
                      key={o.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set(f.key, on ? list.filter((x) => x !== o.value) : [...list, o.value])}
                      className={cn('rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition', on ? 'bg-cyan/15 text-cyan ring-cyan/60' : 'text-mist ring-white/15 hover:text-ink')}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
            )}
            {f.type === 'text' && (
              <Textarea id={id} rows={f.rows ?? 3} maxLength={f.maxLength} placeholder={f.placeholder} value={String(value[f.key] ?? '')} onChange={(e) => set(f.key, e.target.value)} />
            )}
          </Field>
        );
      })}
    </div>
  );
}

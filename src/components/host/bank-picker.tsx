import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { QuestionRow } from '@/lib/types';
import { cn } from '@/lib/cn';
import { Input } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { IndustryBadge } from '@/components/game/badges';

/** Checklist of bank questions; order of `selected` is the play order. */
export function BankPicker({
  bank,
  selected,
  onChange,
  rebus = false,
}: {
  bank: QuestionRow[];
  selected: string[];
  onChange: (ids: string[]) => void;
  rebus?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [industry, setIndustry] = useState<'all' | 'Hollywood' | 'Bollywood'>('all');
  const visible = useMemo(
    () =>
      bank.filter(
        (q) =>
          (industry === 'all' || q.industry === industry) &&
          (!query || `${q.movie_title} ${q.meme_format}`.toLowerCase().includes(query.toLowerCase())),
      ),
    [bank, query, industry],
  );
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fog" aria-hidden />
          <Input aria-label="Search questions" placeholder={rebus ? 'Search answers' : 'Search titles or meme formats'} className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {!rebus && <div className="flex gap-1" role="group" aria-label="Filter by industry">
          {(['all', 'Hollywood', 'Bollywood'] as const).map((v) => (
            <Button key={v} type="button" size="sm" variant={industry === v ? 'secondary' : 'ghost'} aria-pressed={industry === v} onClick={() => setIndustry(v)}>
              {v === 'all' ? 'All' : v}
            </Button>
          ))}
        </div>}
      </div>
      <div className="flex items-center justify-between text-sm text-mist">
        <span aria-live="polite">{selected.length} selected</span>
        <span className="flex gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(Array.from(new Set([...selected, ...visible.map((q) => q.id)])))}>
            Select shown
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(selected.filter((id) => !visible.some((q) => q.id === id)))}>
            Clear shown
          </Button>
        </span>
      </div>
      <ul className="grid max-h-[26rem] gap-1.5 overflow-y-auto pr-1">
        {visible.map((q) => {
          const idx = selected.indexOf(q.id);
          return (
            <li key={q.id}>
              <label
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-xl p-2.5 ring-1 transition',
                  idx >= 0 ? 'bg-cyan/8 ring-cyan/40' : 'bg-white/[0.03] ring-white/10 hover:ring-white/25',
                )}
              >
                <input type="checkbox" className="size-4 accent-[var(--color-cyan)]" checked={idx >= 0} onChange={() => toggle(q.id)} />
                <span className="display tabular w-7 text-center text-xl font-black text-mist">{idx >= 0 ? idx + 1 : ''}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{q.movie_title}</span>
                  <span className="block truncate text-sm text-fog">
                    {q.meme_format}
                    {q.owner_id ? ', from your bank' : ''}
                  </span>
                </span>
                <span className="scale-75 origin-right"><IndustryBadge industry={q.industry} /></span>
              </label>
            </li>
          );
        })}
        {visible.length === 0 && <li className="p-4 text-center text-fog">No questions match.</li>}
      </ul>
    </div>
  );
}

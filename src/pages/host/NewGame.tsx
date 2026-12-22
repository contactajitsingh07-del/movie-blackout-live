import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { FullPageSpinner } from '@/components/ui/status-screen';
import { TopBar } from '@/components/layout/top-bar';
import { SettingsFields, useSettingsForm } from '@/components/host/settings-fields';
import { BankPicker } from '@/components/host/bank-picker';
import { questionMatchesGame } from '@/lib/validation';
import { CATALOG } from '@shared/deck/catalog';
import type { BlackoutGameId } from '@shared/deck/protocol';

export default function NewGame({ gameType = 'movie-blackout' }: { gameType?: BlackoutGameId }) {
  const navigate = useNavigate();
  const bank = useQuery({ queryKey: ['bank'], queryFn: api.listBank });
  const settings = useSettingsForm();
  const [title, setTitle] = useState(CATALOG[gameType].name);
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (bank.data && selected === null) {
      setSelected(bank.data.filter((q) => !q.owner_id && questionMatchesGame(q, gameType)).map((q) => q.id));
    }
  }, [bank.data, gameType, selected]);

  const titleError = title.trim().length === 0 ? 'Give the game a title' : title.length > 120 ? 'Keep the title under 120 characters' : undefined;

  const create = settings.handleSubmit(async (values) => {
    if (titleError) return;
    if (!selected?.length) return toast.error('Pick at least one question.');
    setBusy(true);
    try {
      const id = await api.createGame(title.trim(), description.trim() || null, values, selected, gameType);
      toast.success('Draft saved');
      navigate(`/host/games/${id}/edit`);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  });

  if (bank.isLoading) return <FullPageSpinner label="Loading questions" />;

  return (
    <div className="min-h-[100dvh]">
      <TopBar brandTo="/host">
        <Button asChild variant="ghost" size="sm">
          <Link to="/host">Your games</Link>
        </Button>
      </TopBar>
      <main className="mx-auto grid max-w-7xl gap-8 px-4 pb-24 sm:px-6">
        <div>
          <h1 className="display text-6xl font-black">New game</h1>
          <p className="mt-2 max-w-prose text-mist">Choose the questions and rules. After you create the draft you can edit questions and preview the player screen.</p>
        </div>
        <form onSubmit={create} className="grid gap-6 lg:grid-cols-[1fr_1.1fr]" noValidate>
          <div className="grid content-start gap-6">
            <Panel className="grid gap-4 p-6">
              <Field label="Game title" htmlFor="title" error={titleError}>
                <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} aria-invalid={!!titleError} maxLength={120} />
              </Field>
              <Field label="Description" htmlFor="description" hint="Optional. Players see this in the lobby.">
                <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
              </Field>
            </Panel>
            <Panel className="p-6">
              <SettingsFields form={settings} />
            </Panel>
          </div>
          <div className="grid content-start gap-6">
            <Panel className="grid gap-4 p-6">
              <h2 className="display text-3xl font-extrabold">Questions</h2>
              {bank.isError ? (
                <p className="text-wrong">{describeError(bank.error)}</p>
              ) : (
                <BankPicker bank={(bank.data ?? []).filter((q) => questionMatchesGame(q, gameType))} selected={selected ?? []} onChange={setSelected} rebus={gameType === 'rebus'} />
              )}
            </Panel>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <p className="text-sm text-fog">You can add new questions in the next step.</p>
              <Button type="submit" size="lg" loading={busy}>
                Create draft
              </Button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { TopBar } from '@/components/layout/top-bar';
import { CATALOG } from '@shared/deck/catalog';
import { DECK_GAME_IDS, type DeckGameId } from '@shared/deck/protocol';
import { deckApi } from '@/deck/api';
import { GameIcon, errorText } from '@/deck/components/kit';
import { SettingsForm, defaults, validate } from '@/deck/components/SettingsForm';
import NotFound from '@/pages/NotFound';

export default function NewSession() {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const id = gameId as DeckGameId;
  const meta = DECK_GAME_IDS.includes(id) ? CATALOG[id] : null;
  const [title, setTitle] = useState(() => (meta ? `${meta.name} · ${new Date().toLocaleDateString(undefined, { weekday: 'long' })} lunch` : ''));
  const [value, setValue] = useState(() => (meta ? defaults(meta.settings) : {}));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (!meta) return <NotFound />;

  const submit = async () => {
    const e = validate(meta.settings, value);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const res = await deckApi.create(id, title.trim() || meta.name, value);
      navigate(`/host/deck/${res.id}`, { replace: true });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh]">
      <TopBar brandTo="/host" />
      <main className="mx-auto grid max-w-3xl gap-6 px-4 pt-4 pb-20 sm:px-6">
        <Link to="/host" className="flex w-fit items-center gap-1 text-sm text-mist hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden /> Back to the deck
        </Link>
        <div className="flex items-center gap-4">
          <span className="grid size-14 place-items-center rounded-2xl" style={{ background: `${meta.accent}26`, color: meta.accent }}>
            <GameIcon name={meta.icon} className="size-7" />
          </span>
          <div>
            <p className="text-sm text-fog">New session</p>
            <h1 className="display text-5xl font-black">{meta.name}</h1>
          </div>
        </div>
        <Panel className="p-6">
          <form
            className="grid gap-6"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            noValidate
          >
            <Field label="Session name" htmlFor="title" hint="Shown on the big screen and in your history.">
              <Input id="title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <SettingsForm fields={meta.settings} value={value} onChange={setValue} errors={errors} />
            <p className="text-sm text-fog">
              {meta.minPlayers}–{meta.maxPlayers} players. {meta.lateJoin ? 'Late arrivals can join mid-game.' : 'Players must join before you start.'}
            </p>
            <Button type="submit" size="lg" loading={busy} data-testid="create-session">
              Open the lobby
            </Button>
          </form>
        </Panel>
      </main>
    </div>
  );
}

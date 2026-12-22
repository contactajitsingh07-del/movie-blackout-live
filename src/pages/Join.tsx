import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Ban, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { ensurePlayerSession } from '@/lib/supabase';
import { describeError, errorCode } from '@/lib/errors';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { TopBar } from '@/components/layout/top-bar';
import { deckApi } from '@/deck/api';
import { GameIcon } from '@/deck/components/kit';
import { CATALOG } from '@shared/deck/catalog';
import type { CatalogGameId } from '@shared/deck/protocol';

const RULES = [
  'Play solo. Every player answers the same case at the same time.',
  'Type the movie title. Small spelling and punctuation differences are fine; common short forms are accepted.',
  'Hints are optional and lower the points for that question.',
  'No searching. IMDb, Google and the colleague who has seen every film are all off limits.',
];

type Room = { code: string; title: string; status: string; playerCount: number; gameId: CatalogGameId; deck: boolean };

export default function Join() {
  const params = useParams<{ code?: string }>();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const initial = (params.code ?? search.get('code') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const [code, setCode] = useState(initial);
  const [room, setRoom] = useState<Room | null>(null);
  const [name, setName] = useState('');
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string | null; message: string } | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  async function lookup(c: string) {
    setBusy(true);
    setError(null);
    try {
      await ensurePlayerSession();
      // Deck sessions first, then rooms backed by the Blackout engine.
      let deck: Awaited<ReturnType<typeof deckApi.lookup>> | null = null;
      try {
        deck = await deckApi.lookup(c);
      } catch (e) {
        if (errorCode(e) !== 'room_not_found') throw e;
      }
      if (deck) {
        if (deck.alreadyJoined) {
          navigate(`/play/deck/${deck.id}`, { replace: true });
          return;
        }
        if (deck.status === 'finished' || deck.status === 'cancelled') {
          setError({ code: 'game_completed', message: 'This game has finished.' });
          return;
        }
        if (!deck.accepting) {
          setError({ code: 'game_already_started', message: describeError({ message: 'game_already_started' }) });
          return;
        }
        if (deck.full) {
          setError({ code: 'room_full', message: 'This room is full.' });
          return;
        }
        setRoom({ code: c, title: deck.title, status: deck.status, playerCount: deck.playerCount, gameId: deck.gameId, deck: true });
        return;
      }
      const res = await api.lookupRoom(c);
      if (res.already_joined && res.game_id) {
        navigate(`/play/${res.game_id}`, { replace: true });
        return;
      }
      if (!res.accepting) {
        setError({ code: res.status === 'completed' ? 'game_completed' : 'game_already_started', message: res.status === 'completed' ? 'This game has finished.' : describeError({ message: 'game_already_started' }) });
        return;
      }
      if (res.full) {
        setError({ code: 'room_full', message: describeError({ message: 'room_full' }) });
        return;
      }
      setRoom({ code: c, title: res.title, status: res.status, playerCount: res.player_count, gameId: res.game_type ?? 'movie-blackout', deck: false });
    } catch (e) {
      setError({ code: errorCode(e), message: describeError(e) });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initial.length === 6) void lookup(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function join() {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 24) return setNameError('Use 2–24 characters.');
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u.test(clean)) return setNameError('Use letters, numbers, spaces, dots, dashes or apostrophes.');
    if (!accept) return toast.error('Accept the rules to join.');
    setBusy(true);
    setNameError(null);
    try {
      await ensurePlayerSession();
      if (room!.deck) {
        const res = await deckApi.join(room!.code, clean);
        navigate(`/play/deck/${res.id}`, { replace: true });
        return;
      }
      const res = await api.joinGame(room!.code, clean, true);
      navigate(`/play/${res.game_id}`, { replace: true });
    } catch (e) {
      const c = errorCode(e);
      if (c === 'name_taken' || c === 'invalid_name') setNameError(describeError(e));
      else setError({ code: c, message: describeError(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-[100dvh]">
      <TopBar />
      <main className="mx-auto grid max-w-md gap-6 px-4 pt-4 pb-16">
        {!room ? (
          <>
            <h1 className="display text-6xl font-black">Join a game</h1>
            <Panel className="p-6">
              <form
                className="grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (code.length === 6) void lookup(code);
                }}
              >
                <Field label="Room code" htmlFor="code" hint="Six characters, shown on the host’s screen.">
                  <Input
                    id="code"
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
                      setError(null);
                    }}
                    className="display h-16 text-center text-4xl tracking-[0.3em]"
                    aria-invalid={!!error}
                  />
                </Field>
                <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6}>
                  <Search className="size-5" aria-hidden /> Find room
                </Button>
              </form>
            </Panel>
            {error && <JoinError error={error} />}
          </>
        ) : (
          <>
            <button type="button" className="flex w-fit items-center gap-1 text-sm text-mist hover:text-ink" onClick={() => setRoom(null)}>
              <ArrowLeft className="size-4" aria-hidden /> Different room
            </button>
            <div>
              {room.gameId !== 'movie-blackout' && (
                <p className="mb-1 flex items-center gap-2 font-semibold" style={{ color: CATALOG[room.gameId].accent }}>
                  <GameIcon name={CATALOG[room.gameId].icon} className="size-4" /> {CATALOG[room.gameId].name}
                </p>
              )}
              <p className="display tabular text-2xl font-extrabold tracking-[0.2em] text-cyan">{room.code}</p>
              <h1 className="display text-5xl font-black">{room.title}</h1>
              <p className="mt-1 text-mist">{room.playerCount} player{room.playerCount === 1 ? '' : 's'} in the room{room.status !== 'lobby' ? '. The game is already running.' : ''}</p>
            </div>
            <Panel className="p-6">
              <form
                className="grid gap-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void join();
                }}
                noValidate
              >
                <Field label="Your display name" htmlFor="name" error={nameError ?? undefined} hint="This is what everyone sees on the leaderboard.">
                  <Input
                    id="name"
                    autoFocus
                    autoComplete="nickname"
                    maxLength={24}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setNameError(null);
                    }}
                    aria-invalid={!!nameError}
                    aria-describedby={nameError ? 'name-error' : 'name-hint'}
                  />
                </Field>
                <fieldset className="grid gap-3">
                  <legend className="mb-2 text-sm font-semibold">{room.gameId === 'movie-blackout' ? 'Game rules' : 'How to play'}</legend>
                  <ul className="grid list-disc gap-1.5 pl-5 text-sm text-mist">
                    {(room.gameId === 'movie-blackout' ? RULES : [...CATALOG[room.gameId].howToPlay, 'Play fair — no looking things up, no peeking at other phones.']).map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                  <label className="flex items-start gap-3 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
                    <input type="checkbox" className="mt-0.5 size-5 accent-[var(--color-cyan)]" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
                    <span className="text-sm">I’ll play fair and follow these rules.</span>
                  </label>
                </fieldset>
                <Button type="submit" size="lg" loading={busy} disabled={!accept || name.trim().length < 2}>
                  Join the game
                </Button>
              </form>
            </Panel>
            {error && <JoinError error={error} />}
          </>
        )}
      </main>
    </div>
  );
}

function JoinError({ error }: { error: { code: string | null; message: string } }) {
  return (
    <Panel className="flex items-start gap-3 p-4 text-wrong" role="alert" data-testid="join-error">
      <Ban className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p>{error.message}</p>
    </Panel>
  );
}

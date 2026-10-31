import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Smartphone, Trophy, Tv, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { TopBar } from '@/components/layout/top-bar';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/cn';
import { CATALOG, CATALOG_ORDER, type GameMeta } from '@shared/deck/catalog';
import { GameCard } from '@/deck/components/GameCard';
import { GameIcon } from '@/deck/components/kit';

const CATEGORIES = ['All', 'Quiz', 'Party', 'Social', 'Classic', 'Creative', 'Strategy', 'Movies'] as const;

export default function Landing() {
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>('All');
  const games = CATALOG_ORDER.map((id) => CATALOG[id]).filter((g) => filter === 'All' || g.category === filter);
  const fan: GameMeta[] = ['tambola', 'draw-guess', 'mafia', 'movie-blackout', 'map-drop'].map((id) => CATALOG[id as keyof typeof CATALOG]);

  return (
    <div className="min-h-[100dvh]">
      <TopBar>
        <Button asChild variant="ghost" size="sm">
          <Link to="/league">
            <Trophy className="size-4" aria-hidden /> League
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link to="/host">Host sign in</Link>
        </Button>
      </TopBar>

      <main className="mx-auto grid max-w-7xl gap-16 px-4 pb-24 sm:px-6">
        <section className="grid gap-10 pt-6 lg:grid-cols-[1.25fr_1fr] lg:items-center lg:pt-12">
          <div className="grid gap-6">
            <h1 className="display text-[clamp(3.6rem,11vw,8.5rem)] font-black leading-[0.84]">
              <span className="block">{BRAND.short}</span>
              <span className="block text-cyan">Game Deck</span>
            </h1>
            <p className="max-w-xl text-lg text-mist sm:text-xl">
              {CATALOG_ORDER.length} multiplayer games for team lunches, festivals and Friday breaks. One host shares a screen, everyone plays on their phone — no
              installs, no accounts.
            </p>
            <div className="flex h-24 items-end" aria-hidden>
              {fan.map((g, i) => (
                <motion.span
                  key={g.id}
                  initial={reduce ? false : { y: 40, opacity: 0, rotate: 0 }}
                  animate={{ y: 0, opacity: 1, rotate: (i - 2) * 7 }}
                  transition={{ delay: 0.15 + i * 0.08, type: 'spring', stiffness: 180, damping: 16 }}
                  className="-mr-3 grid h-24 w-[4.5rem] place-items-center rounded-2xl ring-1 ring-white/20 shadow-xl"
                  style={{ background: `linear-gradient(160deg, ${g.accent}, ${g.accent}aa)`, transformOrigin: 'bottom center' }}
                >
                  <GameIcon name={g.icon} className="size-8 text-night" />
                </motion.span>
              ))}
            </div>
          </div>

          <Panel className="grid gap-5 p-6 sm:p-7">
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                navigate(`/join?code=${encodeURIComponent(code.trim())}`);
              }}
            >
              <label htmlFor="hero-code" className="display text-3xl font-extrabold">
                Got a room code?
              </label>
              <div className="flex gap-2">
                <Input
                  id="hero-code"
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder="e.g. K7Q2MX"
                  value={code}
                  maxLength={8}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="display h-14 text-2xl tracking-[0.2em]"
                />
                <Button type="submit" size="lg">
                  Join
                </Button>
              </div>
              <p className="text-sm text-fog">Works for every game on the deck. Just a name and the code on the host’s screen.</p>
            </form>
            <div className="h-px bg-white/10" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-mist">Hosting today’s lunch?</p>
              <Button asChild variant="violet">
                <Link to="/host">Pick a game</Link>
              </Button>
            </div>
          </Panel>
        </section>

        <section aria-labelledby="catalog" className="grid gap-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="catalog" className="display text-5xl font-black">
              The deck
            </h2>
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter games">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="tab"
                  aria-selected={filter === c}
                  onClick={() => setFilter(c)}
                  className={cn('rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition', filter === c ? 'bg-ink text-night ring-ink' : 'text-mist ring-white/15 hover:text-ink')}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="catalog">
            {games.map((g) => (
              <li key={g.id} className="grid">
                <GameCard meta={g} to={`/games/${g.id}`} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="how" className="grid gap-6">
          <h2 id="how" className="display text-5xl font-black">
            How a lunch plays
          </h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {[
              { icon: Tv, title: 'The host picks a game', body: 'Sign in, choose from the deck, tweak the rounds, and share the big screen with a QR code and room code.' },
              { icon: Smartphone, title: 'Everyone joins on their phone', body: 'Scan, type a name, and you’re in. Each phone only shows what that player is allowed to see.' },
              { icon: Users, title: 'Play, score, repeat tomorrow', body: 'Results land in the Lunch League, so points carry over from Monday’s Tambola to Friday’s Mafia.' },
            ].map((s, i) => (
              <li key={s.title} className="solid-panel grid gap-3 rounded-[var(--radius-panel)] p-6">
                <div className="flex items-center gap-3">
                  <span className="display text-4xl font-black text-violet">{i + 1}</span>
                  <s.icon className="size-6 text-cyan" aria-hidden />
                </div>
                <h3 className="text-xl font-semibold">{s.title}</h3>
                <p className="text-mist">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  );
}

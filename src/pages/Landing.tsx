import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Eye, Film, Smartphone, Tv, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { TopBar } from '@/components/layout/top-bar';
import { QuestionStage } from '@/components/game/question-stage';
import { BlackoutReveal } from '@/components/game/blackout-reveal';
import type { PublicQuestion } from '@/lib/types';

// A practice case that is not part of the game set, so nothing leaks.
const DEMO: PublicQuestion = {
  position: 0,
  industry: 'Hollywood',
  difficulty: 'Hard',
  meme_format: 'Is This a Pigeon?',
  teaser: 'You can’t trust the room you wake up in',
  image: { source: 'none', path: null, alt: null, width: null, height: null },
  clues: [
    { label: 'The job', text: 'Plant one idea in a mind and make the owner believe it was always theirs.' },
    { label: 'The catch', text: 'Every level down, time slows and the soundtrack gets louder.' },
    { label: 'The tell', text: 'A small object on a table decides whether the ending is real.' },
  ],
  emoji_clue: null,
  has_hint: false,
  points: 100,
  explanation_bonus_points: 20,
};

export default function Landing() {
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="min-h-[100dvh]">
      <TopBar>
        <Button asChild variant="ghost" size="sm">
          <Link to="/host">Host sign in</Link>
        </Button>
      </TopBar>

      <main className="mx-auto grid max-w-7xl gap-16 px-4 pb-24 sm:px-6">
        <section className="grid gap-10 pt-6 lg:grid-cols-[1.25fr_1fr] lg:items-end lg:pt-14">
          <div>
            <h1 className="display text-[clamp(4.2rem,14vw,10.5rem)] font-black leading-[0.82]">
              <span className="block">Movie</span>
              <span className="relative inline-block">
                <span className="text-cyan">Blackout</span>
                <motion.span
                  aria-hidden
                  className="blackout-bar absolute -inset-x-3 inset-y-1 rounded-md"
                  style={{ transformOrigin: 'right center' }}
                  initial={{ scaleX: reduce ? 0 : 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ delay: 0.5, duration: 1.1, ease: [0.7, 0, 0.2, 1] }}
                />
              </span>
              <span className="block text-violet">Live</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-mist sm:text-xl">
              A meme, three layered clues and 45 seconds. Decode the Hollywood or Bollywood film behind each case before the
              clock runs out — everyone plays the same question at the same time.
            </p>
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
              <p className="text-sm text-fog">No account needed. Just a name and the code on the host’s screen.</p>
            </form>
            <div className="h-px bg-white/10" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-mist">Running the event?</p>
              <Button asChild variant="violet">
                <Link to="/host/games/new">Create a game</Link>
              </Button>
            </div>
          </Panel>
        </section>

        <section aria-labelledby="how" className="grid gap-6">
          <h2 id="how" className="display text-5xl font-black">
            How a round plays
          </h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {[
              { icon: Tv, title: 'The host shares the screen', body: 'Open the lobby, show the QR code, and start when the team is in. Rooms hold 30 players by default; the host can raise the limit.' },
              { icon: Smartphone, title: 'You answer on your phone', body: 'Read the meme and its three clues, then type the movie title. You can change your answer until time runs out.' },
              { icon: Eye, title: 'The blackout lifts', body: 'When the timer hits zero the title is revealed, points land, and the leaderboard reshuffles for everyone at once.' },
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
          <ul className="flex flex-wrap gap-x-8 gap-y-2 text-mist">
            <li className="flex items-center gap-2"><Users className="size-4 text-cyan" aria-hidden /> Individual scores, live leaderboard</li>
            <li className="flex items-center gap-2"><Film className="size-4 text-cyan" aria-hidden /> 20 hard cases, 10 Hollywood and 10 Bollywood</li>
            <li className="flex items-center gap-2"><Eye className="size-4 text-cyan" aria-hidden /> Hints cost you 40% of the points</li>
          </ul>
        </section>

        <section aria-labelledby="try" className="grid gap-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="try" className="display text-5xl font-black">
              Try a practice case
            </h2>
            <p className="max-w-md text-mist">Not from the game set. The meme image is missing on purpose, so you can see how cases fall back to clues.</p>
          </div>
          <Panel className="grid gap-6 p-5 sm:p-8">
            <QuestionStage question={DEMO} total={1} />
            <div className="flex flex-wrap items-end justify-between gap-4">
              <BlackoutReveal title={revealed ? 'Inception' : null} explanation={revealed ? 'Idea extraction and inception, dream levels where time dilates, and the spinning top totem.' : null} />
              {!revealed && (
                <Button variant="secondary" onClick={() => setRevealed(true)}>
                  Lift the blackout
                </Button>
              )}
            </div>
          </Panel>
        </section>
      </main>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Eraser, Send, Undo2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Note, StageHeader, Waiting, useSend, type StageProps } from '../components/kit';

type Stroke = { c: number; w: number; p: number[] };
type G = {
  phase: 'choose' | 'draw' | 'reveal';
  turn: number;
  totalTurns: number;
  drawerId: string;
  drawerName: string;
  isDrawer: boolean;
  choices: string[] | null;
  word: string | null;
  mask: string | null;
  strokes: Stroke[];
  guessed: { id: string; name: string; points: number }[];
  iGuessed: boolean;
  feed: { id: number; pid: string | null; name: string | null; text: string | null; kind: 'guess' | 'correct' | 'close' | 'system' }[];
};

const W = 1000;
const H = 750;
export const PALETTE = ['#111827', '#ffffff', '#ff5d6c', '#ff8a3d', '#ffb547', '#f2d13f', '#3ddc97', '#1597b0', '#3fd8f2', '#5fb8ff', '#4f7cff', '#8b6cff', '#ff7eb6', '#8b5a2b', '#9ca3af', '#065f46'];
const WIDTHS = [4, 9, 18, 36];

function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.strokeStyle = PALETTE[s.c] ?? '#111827';
    ctx.lineWidth = WIDTHS[s.w] ?? 9;
    ctx.beginPath();
    ctx.moveTo(s.p[0]!, s.p[1]!);
    if (s.p.length === 2) ctx.lineTo(s.p[0]! + 0.1, s.p[1]!);
    for (let i = 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i]!, s.p[i + 1]!);
    ctx.stroke();
  }
}

/**
 * Live strokes travel over a broadcast channel for instant updates; every
 * stroke is also saved to the server in batches, which is the source of truth
 * for late joiners, refreshes and networks that block websockets.
 */
function useStrokeChannel(sessionId: string, turnKey: string, onRemote: (index: number, s: Stroke) => void) {
  const ch = useRef<RealtimeChannel | null>(null);
  const cb = useRef(onRemote);
  cb.current = onRemote;
  useEffect(() => {
    const channel = supabase.channel(`deck-draw:${sessionId}`, { config: { broadcast: { self: false } } });
    channel
      .on('broadcast', { event: 'stroke' }, ({ payload }) => {
        const m = payload as { turn: string; i: number; s: Stroke };
        if (m.turn === turnKey && m.s && Array.isArray(m.s.p)) cb.current(m.i, m.s);
      })
      .subscribe();
    ch.current = channel;
    return () => {
      void supabase.removeChannel(channel);
      ch.current = null;
    };
  }, [sessionId, turnKey]);
  return useCallback((i: number, s: Stroke) => void ch.current?.send({ type: 'broadcast', event: 'stroke', payload: { turn: turnKey, i, s } }), [turnKey]);
}

export default function DrawGuess(props: StageProps<G>) {
  const g = props.view.game;
  if (g.phase === 'choose') return <Choose {...props} />;
  return (
    <div className="grid gap-5">
      <StageHeader
        kicker={`Turn ${g.turn} of ${g.totalTurns} · ${g.isDrawer ? 'You’re drawing' : `${g.drawerName} is drawing`}`}
        title={
          g.word ? (
            <span className={cn(g.phase === 'reveal' && 'text-correct')}>{g.word}</span>
          ) : (
            <span className="tabular tracking-[0.3em]" aria-label={`${g.mask?.replace(/[^_]/g, '').length} letters`}>
              {g.mask}
            </span>
          )
        }
        clock={g.phase === 'draw' ? props.clock : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Board {...props} />
        <Chat {...props} />
      </div>
    </div>
  );
}

function Choose({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  if (role === 'player' && g.isDrawer && g.choices) {
    return (
      <div className="grid gap-6">
        <StageHeader kicker={`Turn ${g.turn} of ${g.totalTurns}`} title="Your turn — pick a word to draw" clock={clock} />
        <div className="grid gap-3 sm:grid-cols-3">
          {g.choices.map((w, i) => (
            <Button key={w} size="lg" variant="secondary" className="h-20 text-xl" disabled={pending} onClick={() => void send({ type: 'choose', index: i })}>
              {w}
            </Button>
          ))}
        </div>
        <p className="text-sm text-fog">No letters, numbers or arrows. Others guess in the chat.</p>
      </div>
    );
  }
  return <Waiting title={`${g.drawerName} is choosing a word…`}>Get ready to guess.</Waiting>;
}

function Board({ view, role, act }: StageProps<G>) {
  const g = view.game;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const turnKey = `${g.turn}:${g.drawerId}`;
  const drawing = role === 'player' && g.isDrawer && g.phase === 'draw';
  const [color, setColor] = useState(0);
  const [width, setWidth] = useState(1);

  // Local stroke list: server strokes plus anything newer seen live or drawn here.
  const strokes = useRef<Stroke[]>([]);
  const turnRef = useRef(turnKey);
  const current = useRef<Stroke | null>(null);
  const pending = useRef<Stroke[]>([]);
  const savedCount = useRef(0);

  const redraw = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    paint(ctx, current.current ? [...strokes.current, current.current] : strokes.current);
  }, []);

  if (turnRef.current !== turnKey) {
    turnRef.current = turnKey;
    strokes.current = [];
    pending.current = [];
    savedCount.current = 0;
  }

  // Merge the authoritative list whenever a new view arrives.
  useEffect(() => {
    const server = g.strokes ?? [];
    if (drawing) {
      // The drawer's own canvas is ahead of the server; only accept resets.
      if (server.length < savedCount.current) {
        strokes.current = [...server, ...pending.current];
        savedCount.current = server.length;
      }
    } else if (server.length >= strokes.current.length || server.length === 0 || g.phase === 'reveal') {
      strokes.current = [...server];
    } else {
      // Live strokes are ahead; keep them but trust the server's prefix.
      strokes.current = [...server, ...strokes.current.slice(server.length)];
    }
    redraw();
  }, [g.strokes, g.phase, drawing, redraw]);

  const broadcast = useStrokeChannel(view.id, turnKey, (i, s) => {
    if (drawing) return;
    if (i === strokes.current.length) strokes.current.push(s);
    else if (i < strokes.current.length) strokes.current[i] = s;
    else return; // gap: wait for the server copy
    redraw();
  });

  // Flush finished strokes to the server in small batches.
  useEffect(() => {
    if (!drawing) return;
    const t = window.setInterval(() => {
      if (!pending.current.length) return;
      const batch = pending.current.splice(0, 40);
      savedCount.current += batch.length;
      act({ type: 'strokes', strokes: batch }).catch(() => {
        pending.current.unshift(...batch);
        savedCount.current -= batch.length;
      });
    }, 700);
    return () => window.clearInterval(t);
  }, [drawing, act]);

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.round(Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W))), Math.round(Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H)))] as const;
  };
  const finish = () => {
    const s = current.current;
    current.current = null;
    if (!s) return;
    strokes.current.push(s);
    pending.current.push(s);
    broadcast(strokes.current.length - 1, s);
    redraw();
  };
  const control = async (type: 'undo' | 'clear') => {
    // Save what's pending first so undo removes the right stroke.
    if (pending.current.length) {
      const batch = pending.current.splice(0);
      savedCount.current += batch.length;
      await act({ type: 'strokes', strokes: batch }).catch(() => undefined);
    }
    if (type === 'clear') strokes.current = [];
    else strokes.current.pop();
    savedCount.current = strokes.current.length;
    redraw();
    await act({ type }).catch(() => undefined);
  };

  return (
    <div className="grid gap-3">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        data-testid="draw-canvas"
        aria-label={drawing ? 'Drawing canvas' : `${g.drawerName}’s drawing`}
        className={cn('aspect-[4/3] w-full rounded-2xl bg-[#fbfaf6] ring-1 ring-white/10', drawing && 'cursor-crosshair touch-none')}
        onPointerDown={(e) => {
          if (!drawing) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const [x, y] = point(e);
          current.current = { c: color, w: width, p: [x, y] };
          redraw();
        }}
        onPointerMove={(e) => {
          const s = current.current;
          if (!drawing || !s) return;
          const [x, y] = point(e);
          const lx = s.p[s.p.length - 2]!;
          const ly = s.p[s.p.length - 1]!;
          if (Math.abs(x - lx) + Math.abs(y - ly) < 4) return;
          s.p.push(x, y);
          if (s.p.length >= 590) {
            finish();
            current.current = { c: color, w: width, p: [x, y] };
          }
          redraw();
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      />
      {drawing && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Colour">
            {PALETTE.map((c, i) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === i}
                aria-label={`Colour ${i + 1}`}
                onClick={() => setColor(i)}
                className={cn('size-8 rounded-full ring-2 ring-offset-2 ring-offset-night', color === i ? 'ring-cyan' : 'ring-transparent')}
                style={{ background: c }}
              />
            ))}
          </div>
          <div className="flex gap-1.5" role="radiogroup" aria-label="Brush size">
            {WIDTHS.map((w, i) => (
              <button key={w} type="button" role="radio" aria-checked={width === i} aria-label={`Brush ${i + 1}`} onClick={() => setWidth(i)} className={cn('grid size-9 place-items-center rounded-lg ring-1', width === i ? 'bg-cyan/15 ring-cyan' : 'ring-white/15')}>
                <span className="rounded-full bg-ink" style={{ width: Math.max(4, w / 2.2), height: Math.max(4, w / 2.2) }} />
              </button>
            ))}
          </div>
          <Button size="sm" variant="secondary" onClick={() => void control('undo')}>
            <Undo2 className="size-4" aria-hidden /> Undo
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void control('clear')}>
            <Eraser className="size-4" aria-hidden /> Clear
          </Button>
        </div>
      )}
    </div>
  );
}

function Chat({ view, role, act }: StageProps<G>) {
  const g = view.game;
  const { send } = useSend(act);
  const [text, setText] = useState('');
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [g.feed.length]);
  const canGuess = role === 'player' && !g.isDrawer && !g.iGuessed && g.phase === 'draw';
  return (
    <div className="grid content-start gap-3">
      <ol ref={list} className="grid max-h-80 content-start gap-1 overflow-y-auto rounded-2xl bg-white/[0.03] p-3 text-sm ring-1 ring-white/10 lg:max-h-[28rem]" aria-live="polite" aria-label="Guesses">
        {g.feed.map((f) => (
          <li
            key={f.id}
            className={cn(
              'rounded-lg px-2 py-1',
              f.kind === 'correct' ? 'bg-correct/12 font-semibold text-correct' : f.kind === 'close' ? 'bg-amber/12 text-amber' : f.kind === 'system' ? 'text-fog italic' : 'text-ink',
            )}
          >
            {f.kind === 'correct' ? `${f.name} guessed it!` : f.kind === 'close' ? `“${f.text}” is close!` : f.kind === 'system' ? f.text : (
              <>
                <span className="font-semibold text-mist">{f.name}:</span> {f.text}
              </>
            )}
          </li>
        ))}
      </ol>
      {canGuess && (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const t = text.trim();
            if (!t) return;
            setText('');
            await send({ type: 'guess', text: t });
          }}
        >
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder="Type your guess" autoComplete="off" aria-label="Your guess" data-testid="guess-input" />
          {/* Never disabled while a guess is in flight: a disabled submit button blocks Enter. */}
          <Button type="submit" size="icon" disabled={!text.trim()} aria-label="Send guess">
            <Send className="size-4" aria-hidden />
          </Button>
        </form>
      )}
      {role === 'player' && g.iGuessed && g.phase === 'draw' && <Note tone="good">You got it! Watch the others squirm.</Note>}
      {role === 'player' && g.isDrawer && g.phase === 'draw' && <Note>Draw “{g.word}”. +25 for every player who guesses it.</Note>}
      {g.guessed.length > 0 && (
        <p className="text-sm text-mist">
          Guessed: {g.guessed.map((x) => `${x.name} (+${x.points})`).join(', ')}
        </p>
      )}
    </div>
  );
}

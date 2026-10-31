import { useRef, useState, type PointerEvent } from 'react';
import { MapPin } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import land from '../data/land.json';
import { Note, StageHeader, Tally, useSend, type StageProps } from '../components/kit';

type Pin = { lat: number; lon: number };
type G = {
  phase: 'question' | 'reveal';
  round: number;
  total: number;
  place: string;
  hint: string;
  scope: 'india' | 'world';
  dropped: number;
  myPin: Pin | null;
  answer: Pin | null;
  reveal: { results: { id: string; name: string; lat: number; lon: number; km: number; points: number }[]; mine: { km: number; points: number } | null } | null;
};

// Same equirectangular frame as scripts/build-land.mjs.
const toXY = (p: Pin) => ({ x: (p.lon + 180) * 10, y: (90 - p.lat) * 10 });
const toPin = (x: number, y: number): Pin => ({ lat: Math.max(-90, Math.min(90, 90 - y / 10)), lon: Math.max(-180, Math.min(180, x / 10 - 180)) });
const WORLD = { x: 0, y: 60, width: 3600, height: 1420 };

export default function MapDrop({ view, role, act, clock }: StageProps<G>) {
  const g = view.game;
  const { send, pending } = useSend(act);
  const svgRef = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<{ round: number; pin: Pin } | null>(null);
  const open = g.phase === 'question';
  const box = g.scope === 'india' ? land.indiaBox : WORLD;
  const pin = draft?.round === g.round ? draft.pin : g.myPin;
  const scale = box.width / 1000; // marker size relative to the view

  const place = (e: PointerEvent<SVGSVGElement>) => {
    if (role !== 'player' || !open || !svgRef.current) return;
    const pt = svgRef.current.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svgRef.current.getScreenCTM();
    if (!m) return;
    const p = pt.matrixTransform(m.inverse());
    setDraft({ round: g.round, pin: toPin(p.x, p.y) });
  };

  const Marker = ({ p, color, label, big }: { p: Pin; color: string; label?: string; big?: boolean }) => {
    const { x, y } = toXY(p);
    const r = (big ? 9 : 6) * scale;
    return (
      <g>
        <circle cx={x} cy={y} r={r} fill={color} stroke="#080d1c" strokeWidth={2 * scale} />
        {label && (
          <text x={x + r * 1.4} y={y + r * 0.5} fontSize={14 * scale} fill="#eaeefa" stroke="#080d1c" strokeWidth={3 * scale} paintOrder="stroke" fontWeight={700}>
            {label}
          </text>
        )}
      </g>
    );
  };

  const answerXY = g.answer ? toXY(g.answer) : null;
  return (
    <div className="grid gap-5">
      <StageHeader kicker={`Place ${g.round} of ${g.total} · ${g.scope === 'india' ? 'India' : 'World'}`} title={g.place} clock={open ? clock : undefined} />
      <p className="-mt-2 text-lg text-mist">{g.hint}</p>
      <div className="overflow-hidden rounded-2xl bg-[#0b2340] ring-1 ring-white/10">
        <svg
          ref={svgRef}
          viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
          className={cn('block h-auto w-full touch-manipulation select-none', role === 'player' && open && 'cursor-crosshair')}
          onPointerUp={place}
          role="img"
          aria-label={`Map of ${g.scope === 'india' ? 'India and nearby' : 'the world'}${role === 'player' && open ? '. Tap to place your pin.' : ''}`}
          data-testid="map"
        >
          <path d={g.scope === 'india' ? land.india : land.world} fill="#1f4e5f" stroke="#3a7d8c" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {g.reveal &&
            answerXY &&
            g.reveal.results.map((r) => {
              const p = toXY(r);
              return <line key={`l-${r.id}`} x1={p.x} y1={p.y} x2={answerXY.x} y2={answerXY.y} stroke="#ffb547" strokeOpacity={0.45} strokeWidth={1.5 * scale} strokeDasharray={`${4 * scale} ${3 * scale}`} />;
            })}
          {g.reveal && role !== 'player' && g.reveal.results.map((r) => <Marker key={r.id} p={r} color="#5fb8ff" label={r.name} />)}
          {pin && <Marker p={pin} color="#ff7eb6" big label={role === 'player' ? 'You' : undefined} />}
          {g.answer && <Marker p={g.answer} color="#3ddc97" big label={g.reveal ? g.place : undefined} />}
        </svg>
      </div>
      {role === 'player' && open && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" disabled={!draft || draft.round !== g.round || pending} loading={pending} onClick={() => draft && void send({ type: 'drop', ...draft.pin })} data-testid="lock-pin">
            <MapPin className="size-5" aria-hidden /> {g.myPin ? 'Move my pin' : 'Lock in my pin'}
          </Button>
          <span className="text-sm text-mist">{!pin ? 'Tap the map where you think it is.' : g.myPin && (!draft || draft.round !== g.round) ? 'Pin locked. Tap elsewhere to move it.' : 'Tap again to adjust.'}</span>
        </div>
      )}
      {open && role !== 'player' && <Tally done={g.dropped} total={view.players.length} label="pinned" />}
      {g.reveal && role === 'player' && (
        <Note tone={g.reveal.mine ? (g.reveal.mine.points >= 100 ? 'good' : 'warn') : 'neutral'}>
          {g.reveal.mine ? `${Math.round(g.reveal.mine.km).toLocaleString()} km away — +${g.reveal.mine.points}` : 'No pin this round.'}
        </Note>
      )}
      {g.reveal && role !== 'player' && (
        <ol className="grid gap-1.5 sm:grid-cols-2">
          {g.reveal.results.slice(0, 8).map((r, i) => (
            <li key={r.id} className="flex justify-between rounded-xl bg-white/[0.04] px-3 py-2">
              <span className="font-semibold">
                {i + 1}. {r.name}
              </span>
              <span className="tabular text-mist">
                {Math.round(r.km).toLocaleString()} km · <span className="text-amber">+{r.points}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-fog">{land.attribution}. Coastlines only.</p>
    </div>
  );
}

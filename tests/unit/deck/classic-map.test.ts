import { describe, expect, it } from 'vitest';
import { generateTicket } from '../../../server/deck/games/tambola.js';
import { startsWithLetter } from '../../../server/deck/games/npat.js';
import { dropPoints, haversineKm } from '../../../server/deck/games/map-drop.js';
import { DISHES, PLACES } from '../../../server/deck/content/places.js';
import { seededRng } from '../../../server/deck/engine.js';
import { INDIA_TILES, TILE_BY_CODE } from '../../../shared/deck/india-tiles.js';
import { prizeComplete } from '../../../shared/deck/tambola.js';
import { expectGameError, sim } from './sim';

describe('Tambola tickets', () => {
  it('always generates valid tickets', () => {
    const rng = seededRng(99);
    for (let n = 0; n < 1000; n++) {
      const t = generateTicket(rng);
      expect(t).toHaveLength(3);
      t.forEach((row) => expect(row.filter((x) => x > 0)).toHaveLength(5));
      for (let c = 0; c < 9; c++) {
        const col = [t[0]![c]!, t[1]![c]!, t[2]![c]!].filter((x) => x > 0);
        expect(col.length).toBeGreaterThanOrEqual(1);
        const lo = c === 0 ? 1 : c * 10;
        const hi = c === 8 ? 90 : c * 10 + 9;
        col.forEach((x) => expect(x >= lo && x <= hi).toBe(true));
        expect([...col].sort((a, b) => a - b)).toEqual(col);
      }
      expect(new Set(t.flat().filter((x) => x > 0)).size).toBe(15);
    }
  });

  it('checks prize patterns', () => {
    const ticket = [
      [3, 0, 21, 0, 45, 0, 62, 0, 81],
      [0, 14, 0, 33, 0, 57, 0, 75, 88],
      [7, 0, 28, 39, 0, 59, 0, 0, 90],
    ];
    const called = new Set([3, 21, 45, 62, 81, 7, 90]);
    expect(prizeComplete('topLine', ticket, called)).toBe(true);
    expect(prizeComplete('corners', ticket, called)).toBe(true);
    expect(prizeComplete('earlyFive', ticket, called)).toBe(true);
    expect(prizeComplete('middleLine', ticket, called)).toBe(false);
    expect(prizeComplete('fullHouse', ticket, called)).toBe(false);
  });
});

describe('Tambola game with 13 players', () => {
  it('deals unique tickets, calls numbers on a timer, validates claims and ends on Full House', () => {
    const t = sim('tambola', 13, { callSeconds: 5 });
    t.start();
    const tickets = Object.values(t.state().tickets).map((x: any) => x.flat().join());
    expect(new Set(tickets).size).toBe(13);
    // Each player only sees their own ticket.
    expect(t.me('p1').ticket).toEqual(t.state().tickets.p1);
    expect(t.game().ticket).toBeNull();
    expect(t.game().called).toHaveLength(0);
    t.wait(5000);
    expect(t.game().called).toHaveLength(1);
    t.wait(5000);
    expect(t.game().called).toHaveLength(2);
    // A bogus claim earns a strike.
    t.act('p1', { type: 'claim', prize: 'fullHouse' });
    expect(t.me('p1').strikes).toBe(1);
    expect(t.game().feed[0].kind).toBe('bogus');
    // Call until p2 genuinely completes their top line, then claim.
    const top = t.state().tickets.p2[0].filter((x: number) => x > 0);
    let guard = 0;
    while (!top.every((n: number) => t.game().called.includes(n)) && guard++ < 95) t.next();
    t.act('p2', { type: 'claim', prize: 'topLine' });
    expect(t.game().prizes.find((p: any) => p.id === 'topLine').winner).toBe('Player 02');
    expectGameError(() => t.act('p3', { type: 'claim', prize: 'topLine' }), 'too_late');
    expect(t.s.scores.p2).toBeGreaterThanOrEqual(80);
    while (t.game().called.length < 90) t.next();
    t.act('p5', { type: 'claim', prize: 'fullHouse' });
    expect(t.s.status).toBe('finished');
  });

  it('locks out a player after three bogus claims and lets the host change the speed', () => {
    const t = sim('tambola', 2, { callSeconds: 8 });
    t.start();
    for (let i = 0; i < 3; i++) t.act('p1', { type: 'claim', prize: 'fullHouse' });
    expectGameError(() => t.act('p1', { type: 'claim', prize: 'earlyFive' }), 'invalid_action');
    t.host({ type: 'game', action: { type: 'speed', seconds: 4 } });
    expect(t.game().callSeconds).toBe(4);
  });
});

describe('Name Place Animal Thing', () => {
  it('checks starting letters', () => {
    expect(startsWithLetter('Mumbai', 'M')).toBe(true);
    expect(startsWithLetter('  "Mango"', 'M')).toBe(true);
    expect(startsWithLetter('Éclair', 'E')).toBe(true);
    expect(startsWithLetter('apple', 'M')).toBe(false);
  });

  it('runs fill → stop → review → scoring with unique, shared, sole and rejected answers', () => {
    const t = sim('npat', 4, { rounds: 1, categories: ['Name', 'Place', 'Animal'] });
    t.start();
    const L = t.state().letters[0] as string;
    const w = (s: string) => `${L}${s}`;
    t.act('p1', { type: 'sheet', values: { Name: w('ira'), Place: w('opolis'), Animal: w('ammoth') } });
    t.act('p2', { type: 'sheet', values: { Name: w('ira'), Place: w('arsh'), Animal: 'Zebra' } });
    t.act('p3', { type: 'sheet', values: { Name: w('ohan'), Place: '', Animal: '' } });
    // Others' answers stay hidden while filling.
    expect(t.me('p3').sheets).toBeNull();
    expectGameError(() => t.act('p3', { type: 'stop', values: { Name: w('ohan'), Place: '', Animal: '' } }), 'invalid_action');
    const before = t.s.game!.deadline!;
    t.act('p1', { type: 'stop', values: { Name: w('ira'), Place: w('opolis'), Animal: w('ammoth') } });
    expect(t.s.game!.deadline!).toBeLessThan(before);
    expect(t.game().stoppedBy).toBe('Player 01');
    t.next();
    expect(t.state().phase).toBe('review');
    // Two of three other players reject p1's Place → over the threshold.
    t.act('p2', { type: 'reject', target: 'p1', category: 'Place', on: true });
    t.act('p3', { type: 'reject', target: 'p1', category: 'Place', on: true });
    expectGameError(() => t.act('p1', { type: 'reject', target: 'p1', category: 'Name', on: true }), 'invalid_action');
    t.next();
    const pts = t.state().last.points;
    expect(pts.p1).toEqual({ Name: 5, Place: 0, Animal: 15 });
    expect(pts.p2).toEqual({ Name: 5, Place: 15, Animal: 0 });
    expect(pts.p3).toEqual({ Name: 10, Place: 0, Animal: 0 });
    t.next();
    expect(t.s.status).toBe('finished');
  });

  it('lets the host overrule an answer', () => {
    const t = sim('npat', 2, { rounds: 1, categories: ['Name', 'Place', 'Animal'] });
    t.start();
    const L = t.state().letters[0] as string;
    t.act('p1', { type: 'sheet', values: { Name: `${L}x`, Place: `${L}y`, Animal: `${L}z` } });
    t.next();
    t.host({ type: 'game', action: { type: 'reject', target: 'p1', category: 'Name', on: true } });
    t.next();
    expect(t.state().last.points.p1.Name).toBe(0);
  });
});

describe('Foodie Map', () => {
  it('only uses dishes whose states exist on the tile map', () => {
    for (const d of DISHES) expect(TILE_BY_CODE.has(d.state), d.dish).toBe(true);
    expect(new Set(INDIA_TILES.map((t) => `${t.col},${t.row}`)).size).toBe(INDIA_TILES.length);
  });

  it('scores the exact state 100 and the same region 40', () => {
    const t = sim('foodie-map', 3, { rounds: 3 });
    t.start();
    const answer = t.state().dishes[0].state as string;
    const region = TILE_BY_CODE.get(answer)!.region;
    const sameRegion = [...TILE_BY_CODE.values()].find((x) => x.region === region && x.code !== answer)!;
    const farAway = [...TILE_BY_CODE.values()].find((x) => x.region !== region)!;
    expect(t.me('p1').answerKey).toBeNull();
    t.act('p1', { type: 'pick', state: answer });
    t.act('p2', { type: 'pick', state: sameRegion.code });
    t.act('p3', { type: 'pick', state: farAway.code });
    expectGameError(() => t.act('p3', { type: 'pick', state: 'XX' }), 'too_late');
    expect(t.s.scores).toMatchObject({ p1: 100, p2: 40, p3: 0 });
    expect(t.game().reveal.state).toBe(answer);
  });
});

describe('Map Drop', () => {
  it('measures distances and scales points', () => {
    const delhi = { lat: 28.6139, lon: 77.209 };
    const mumbai = { lat: 19.076, lon: 72.8777 };
    expect(haversineKm(delhi, mumbai)).toBeGreaterThan(1100);
    expect(haversineKm(delhi, mumbai)).toBeLessThan(1200);
    expect(dropPoints(0, 'world')).toBe(200);
    expect(dropPoints(1500, 'world')).toBe(74);
    expect(dropPoints(300, 'india')).toBe(74);
    for (const p of PLACES) {
      expect(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180, p.name).toBe(true);
    }
  });

  it('awards closer pins more points and hides the answer until the reveal', () => {
    const t = sim('map-drop', 2, { rounds: 3 });
    t.start();
    const place = t.state().places[0];
    expect(t.me('p1').answer).toBeNull();
    t.act('p1', { type: 'drop', lat: place.lat + 0.1, lon: place.lon });
    t.act('p2', { type: 'drop', lat: place.lat - 20, lon: place.lon });
    expect(t.state().phase).toBe('reveal');
    expect(t.s.scores.p1).toBeGreaterThan(t.s.scores.p2);
    expect(t.me('p1').reveal.mine.km).toBeLessThan(20);
    expectGameError(() => t.act('p1', { type: 'drop', lat: 999, lon: 0 }), 'too_late');
  });
});

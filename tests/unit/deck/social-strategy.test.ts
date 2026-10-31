import { describe, expect, it } from 'vitest';
import { levenshtein, maskWord } from '../../../server/deck/games/draw-guess.js';
import { roleCounts } from '../../../server/deck/games/mafia.js';
import { expectGameError, sim } from './sim';

describe('Draw & Guess', () => {
  it('masks the word and reveals hints late', () => {
    expect(maskWord('ice cream', [0, 1, 2, 4, 5, 6, 7, 8], 0)).toBe('___ _____');
    expect(maskWord('ice cream', [0, 1, 2, 4, 5, 6, 7, 8], 0.6)).toBe('i__ _____');
    expect(levenshtein('rangoli', 'rangoly')).toBe(1);
  });

  it('runs choose → draw → guesses → reveal, scoring guessers and the artist', () => {
    const t = sim('draw-guess', 12, { turns: 2, drawSeconds: 80 });
    t.start();
    const drawer = t.state().drawer as string;
    const others = t.ids.filter((x) => x !== drawer);
    expect(t.me(drawer).choices).toHaveLength(3);
    expect(t.me(others[0]!).choices).toBeNull();
    expectGameError(() => t.act(others[0]!, { type: 'choose', index: 0 }), 'not_your_turn');
    t.act(drawer, { type: 'choose', index: 1 });
    const word = t.state().word as string;
    expect(t.me(drawer).word).toBe(word);
    expect(t.me(others[0]!).word).toBeNull();
    expect(t.game().word).toBeNull();
    expect(JSON.stringify(t.view())).not.toContain(`"${word}"`);
    // Strokes are stored without notifying everyone.
    t.act(drawer, { type: 'strokes', strokes: [{ c: 1, w: 1, p: [10, 10, 200, 200] }] });
    expect(t.game().strokes).toHaveLength(1);
    expectGameError(() => t.act(drawer, { type: 'strokes', strokes: [{ c: 1, w: 1, p: [10, 10, 2000, 5] }] }), 'invalid_action');
    // A wrong guess is public; a near-miss is private.
    t.act(others[0]!, { type: 'guess', text: 'definitely not it' });
    expect(t.game().feed.at(-1).text).toBe('definitely not it');
    if (word.replace(/\s/g, '').length >= 4) {
      const close = word.slice(0, -1) + (word.endsWith('z') ? 'y' : 'z');
      t.act(others[1]!, { type: 'guess', text: close });
      expect(t.me(others[1]!).feed.at(-1).kind).toBe('close');
      expect(t.me(others[2]!).feed.some((f: any) => f.kind === 'close')).toBe(false);
    }
    t.wait(10_000);
    t.act(others[2]!, { type: 'guess', text: word.toUpperCase() });
    expect(t.s.scores[others[2]!]).toBe(50 + Math.round((100 * 70_000) / 80_000));
    expect(t.s.scores[drawer]).toBe(25);
    expect(t.me(others[2]!).word).toBe(word);
    expectGameError(() => t.act(others[2]!, { type: 'guess', text: 'again' }), 'already_done');
    for (const id of others) if (id !== others[2]) t.act(id, { type: 'guess', text: word });
    expect(t.state().phase).toBe('reveal');
    t.next();
    expect(t.state().drawer).not.toBe(drawer);
    t.next(); // choose timeout → auto-picks the first word
    expect(t.state().phase).toBe('draw');
    t.next();
    t.next();
    expect(t.s.status).toBe('finished');
  });

  it('skips the turn if the drawer is removed', () => {
    const t = sim('draw-guess', 3, { turns: 3 });
    t.start();
    const drawer = t.state().drawer;
    t.host({ type: 'kick', playerId: drawer });
    expect(['reveal', 'choose']).toContain(t.state().phase);
  });
});

describe('Mafia', () => {
  it('assigns roles by player count', () => {
    expect(roleCounts(5)).toEqual({ mafia: 1, doctor: 1, detective: 0 });
    expect(roleCounts(8)).toEqual({ mafia: 2, doctor: 1, detective: 1 });
    expect(roleCounts(12)).toEqual({ mafia: 3, doctor: 1, detective: 1 });
    expect(roleCounts(13)).toEqual({ mafia: 3, doctor: 1, detective: 1 });
  });

  it('keeps roles secret: mafia see each other, others see only themselves, the screen sees none', () => {
    const t = sim('mafia', 12);
    t.start();
    const roles = t.state().roles as Record<string, string>;
    const mafia = t.ids.filter((id) => roles[id] === 'mafia');
    const villager = t.ids.find((id) => roles[id] === 'villager')!;
    expect(mafia).toHaveLength(3);
    expect(t.me(mafia[0]!).players.filter((p: any) => p.role === 'mafia')).toHaveLength(3);
    expect(t.me(villager).players.filter((p: any) => p.role)).toHaveLength(0);
    expect(t.me(villager).myRole).toBe('villager');
    expect(t.game().players.some((p: any) => p.role)).toBe(false);
    expect(t.game({ role: 'host' }).players.every((p: any) => p.role)).toBe(true);
  });

  function play(seed: number) {
    const t = sim('mafia', 8, {}, seed);
    t.start();
    t.next(); // roles → night
    const roles = t.state().roles as Record<string, string>;
    const by = (r: string) => t.ids.filter((id) => roles[id] === r);
    return { t, roles, by };
  }

  it('resolves night kills, doctor saves and detective checks', () => {
    const { t, by } = play(11);
    const [m1, m2] = by('mafia');
    const [doc] = by('doctor');
    const [det] = by('detective');
    const villagers = by('villager');
    expectGameError(() => t.act(villagers[0]!, { type: 'kill', target: villagers[1] }), 'invalid_action');
    expectGameError(() => t.act(m1!, { type: 'kill', target: m2 }), 'invalid_action');
    t.act(m1!, { type: 'kill', target: villagers[0] });
    t.act(m2!, { type: 'kill', target: villagers[0] });
    t.act(det!, { type: 'inspect', target: m1 });
    expect(t.me(det!).inspections[0]).toMatchObject({ isMafia: true });
    t.act(doc!, { type: 'save', target: villagers[0] });
    // All night roles acted → dawn immediately; the save worked.
    expect(t.state().phase).toBe('dawn');
    expect(t.game().dawn).toMatchObject({ victim: null, saved: true });
    t.next(); // dawn → discuss
    t.host({ type: 'skip' }); // discuss → vote
    expect(t.state().phase).toBe('vote');
    // Town votes out m1.
    const alive = t.ids;
    for (const id of alive) if (id !== m1) t.act(id, { type: 'vote', target: m1 });
    t.act(m1!, { type: 'vote', target: villagers[1] });
    expect(t.state().phase).toBe('verdict');
    expect(t.game().verdict).toMatchObject({ out: m1, outRole: 'mafia' });
    t.next();
    expect(t.state().phase).toBe('night');
    // Doctor cannot save the same person two nights running.
    expectGameError(() => t.act(doc!, { type: 'save', target: villagers[0] }), 'invalid_action');
  });

  it('town wins when every mafia member is voted out', () => {
    const { t, by } = play(5);
    const mafia = by('mafia');
    for (const target of mafia) {
      while (t.state().phase !== 'vote') t.next();
      for (const id of t.ids) {
        if (id !== target && t.state().alive[id]) t.act(id, { type: 'vote', target });
      }
      if (t.s.status !== 'finished') t.next();
    }
    expect(t.s.status).toBe('finished');
    expect(t.state().winner).toBe('town');
    const villager = by('villager')[0]!;
    expect(t.s.scores[villager]).toBeGreaterThanOrEqual(150);
    // Everyone sees every role at the end.
    expect(t.game().players.every((p: any) => p.role)).toBe(true);
  });

  it('mafia win when they equal the town', () => {
    const t = sim('mafia', 5, {}, 3);
    t.start();
    t.next();
    const roles = t.state().roles as Record<string, string>;
    const m = t.ids.find((id) => roles[id] === 'mafia')!;
    const town = t.ids.filter((id) => id !== m);
    // Two nights of unprotected kills and no day eliminations.
    t.act(m, { type: 'kill', target: town[0] });
    t.next();
    if (t.s.status !== 'finished') {
      t.next(); // dawn
      t.next(); // discuss
      t.next(); // vote (nobody votes)
      t.next(); // verdict → night
      const nextTarget = town.find((id) => t.state().alive[id] && t.state().save !== id)!;
      t.act(m, { type: 'kill', target: nextTarget });
      t.next();
    }
    if (t.s.status !== 'finished') {
      t.next();
      t.next();
      t.next();
      t.next();
      const last = town.find((id) => t.state().alive[id])!;
      t.act(m, { type: 'kill', target: last });
      t.next();
    }
    expect(t.s.status).toBe('finished');
    expect(t.state().winner).toBe('mafia');
  });
});

describe('Spy Grid', () => {
  it('splits teams, deals a 9/8/7/1 key and shows it only to spymasters', () => {
    const t = sim('spy-grid', 12);
    t.start();
    const key = t.state().key as string[];
    const first = t.state().first;
    expect(key.filter((k) => k === first)).toHaveLength(9);
    expect(key.filter((k) => k === 'neutral')).toHaveLength(7);
    expect(key.filter((k) => k === 'assassin')).toHaveLength(1);
    expect(t.view().players.filter((p) => p.team === 'red')).toHaveLength(6);
    const sm = t.state().spymasters[first];
    const op = t.ids.find((id) => t.s.players.find((p) => p.id === id)!.team === first && id !== sm)!;
    expect(t.me(sm).cards.every((c: any) => c.color)).toBe(true);
    expect(t.me(op).cards.some((c: any) => c.color)).toBe(false);
    expect(t.game().cards.some((c: any) => c.color)).toBe(false);
  });

  it('validates clues, reveals cards by operative majority and ends on the assassin', () => {
    const t = sim('spy-grid', 7, {}, 21);
    t.start();
    const s = t.state();
    const team = s.turn as 'red' | 'blue';
    const sm = s.spymasters[team];
    const ops = t.ids.filter((id) => t.s.players.find((p) => p.id === id)!.team === team && id !== sm);
    expectGameError(() => t.act(ops[0]!, { type: 'clue', word: 'HELLO', count: 2 }), 'not_your_turn');
    expectGameError(() => t.act(sm, { type: 'clue', word: s.words[0], count: 1 }), 'invalid_text');
    expectGameError(() => t.act(sm, { type: 'clue', word: 'two words', count: 1 }), 'invalid_text');
    t.act(sm, { type: 'clue', word: 'FESTIVE', count: 2 });
    expect(t.state().phase).toBe('guess');
    const mine = (s.key as string[]).findIndex((k) => k === team);
    // One vote isn't a majority of 3 operatives; two is.
    t.act(ops[0]!, { type: 'vote', target: mine });
    expect(t.state().revealed[mine]).toBe(false);
    t.act(ops[1]!, { type: 'vote', target: mine });
    expect(t.state().revealed[mine]).toBe(true);
    expect(t.state().guessesLeft).toBe(2);
    const assassin = (s.key as string[]).indexOf('assassin');
    t.act(ops[0]!, { type: 'vote', target: assassin });
    t.act(ops[1]!, { type: 'vote', target: assassin });
    expect(t.s.status).toBe('finished');
    expect(t.state().winner).not.toBe(team);
    expect(t.game().cards.every((c: any) => c.color)).toBe(true);
  });

  it('passes the turn on a bystander or timeout', () => {
    const t = sim('spy-grid', 4, {}, 8);
    t.start();
    const team = t.state().turn;
    t.next();
    expect(t.state().turn).not.toBe(team);
  });
});

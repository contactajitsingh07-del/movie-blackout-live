import { describe, expect, it } from 'vitest';
import { QUIZ } from '../../../server/deck/content/quiz.js';
import { DILEMMAS } from '../../../server/deck/content/party.js';
import { expectGameError, sim } from './sim';

describe('quiz content', () => {
  it('has unique options and enough questions per pack', () => {
    for (const q of QUIZ) {
      expect(new Set([q.a, ...q.w]).size, q.q).toBe(4);
    }
    for (const pack of ['diwali', 'bollywood', 'cricket', 'world', 'food']) {
      expect(QUIZ.filter((q) => q.pack === pack).length, pack).toBeGreaterThanOrEqual(15);
    }
    expect(DILEMMAS.length).toBeGreaterThanOrEqual(30);
  });
});

describe('Fastest Finger with 12 players', () => {
  it('scores by server-timed order, ends the question early when all answer, and finishes', () => {
    const t = sim('fastest-finger', 12, { rounds: 3, seconds: 20 });
    t.start();
    const q = t.state().questions[0];
    const wrong = (q.correct + 1) % q.options.length;
    // Player view never contains the answer while the question is open.
    expect(t.me('p1').answerKey).toBeNull();
    expect(t.game({ role: 'host' }).answerKey).toBe(q.correct);
    t.wait(1200);
    t.act('p3', { type: 'answer', choice: q.correct });
    t.wait(300);
    t.act('p1', { type: 'answer', choice: q.correct });
    t.wait(300);
    t.act('p2', { type: 'answer', choice: wrong });
    t.act('p4', { type: 'answer', choice: q.correct });
    t.act('p5', { type: 'answer', choice: q.correct });
    expectGameError(() => t.act('p5', { type: 'answer', choice: wrong }), 'already_done');
    for (const id of t.ids.slice(5)) t.act(id, { type: 'answer', choice: wrong });
    // Everyone answered → reveal without waiting for the clock.
    expect(t.state().phase).toBe('reveal');
    expect(t.s.scores).toMatchObject({ p3: 100, p1: 75, p4: 60, p5: 40, p2: 0 });
    const reveal = t.me('p3').reveal;
    expect(reveal.mine).toMatchObject({ points: 100, correct: true, ms: 1200 });
    expect(t.game().fastest).toBe('Player 03');
    t.next();
    expect(t.state().phase).toBe('question');
    t.next();
    t.next();
    t.next();
    t.next();
    expect(t.s.status).toBe('finished');
    expect(t.s.results![0]).toMatchObject({ id: 'p3', rank: 1 });
  });

  it('uses host-written questions when provided', () => {
    const t = sim('fastest-finger', 2, { custom: 'Best festival? | Diwali | Monday | Tax day\nNot a question line' });
    t.start();
    expect(t.state().total).toBe(1);
    expect(t.game().question).toBe('Best festival?');
    expect(t.game().options.sort()).toEqual(['Diwali', 'Monday', 'Tax day']);
  });
});

describe('Last One Standing', () => {
  it('eliminates wrong answers, spares everyone when all miss, and crowns the last survivor', () => {
    const t = sim('last-one-standing', 4, { seconds: 15 });
    t.start();
    const answerAll = (right: string[]) => {
      const q = t.state().questions[t.state().round];
      for (const p of t.game().players.filter((x: any) => x.lives > 0)) {
        t.act(p.id, { type: 'answer', choice: right.includes(p.id) ? q.correct : (q.correct + 1) % q.options.length });
      }
    };
    answerAll(['p1', 'p2']);
    expect(t.game().reveal.out.sort()).toEqual(['p3', 'p4']);
    expect(t.me('p3').myLives).toBe(0);
    t.next();
    expectGameError(() => t.act('p3', { type: 'answer', choice: 0 }), 'invalid_action');
    answerAll([]);
    expect(t.game().reveal.everyoneMissed).toBe(true);
    expect(t.game().aliveCount).toBe(2);
    t.next();
    answerAll(['p2']);
    t.next();
    expect(t.s.status).toBe('finished');
    expect(t.s.results![0]).toMatchObject({ id: 'p2' });
    expect(t.s.scores.p2).toBe(10 + 10 + 200);
  });

  it('treats a missing answer as wrong', () => {
    const t = sim('last-one-standing', 3);
    t.start();
    const q = t.state().questions[0];
    t.act('p1', { type: 'answer', choice: q.correct });
    t.next();
    expect(t.game().reveal.out.sort()).toEqual(['p2', 'p3']);
    t.next();
    expect(t.s.status).toBe('finished');
  });
});

describe('Two Truths and a Lie', () => {
  it('collects statements, hides each lie until its reveal, and scores spotters and fooling', () => {
    const t = sim('two-truths', 4);
    t.start();
    for (const id of t.ids) {
      t.act(id, { type: 'submit', statements: [`${id} truth one`, `${id} truth two`, `${id} lie`], lie: 2 });
    }
    expect(t.state().phase).toBe('vote');
    const cur = t.game().current;
    expect(cur.liePos).toBeNull();
    expect(t.game({ role: 'host' }).current.liePos).not.toBeNull();
    expect(JSON.stringify(t.view())).not.toContain('"lie":');
    const author = cur.authorId as string;
    const liePos = t.state().perm.indexOf(2);
    expectGameError(() => t.act(author, { type: 'vote', choice: 0 }), 'invalid_action');
    const voters = t.ids.filter((x) => x !== author);
    t.act(voters[0]!, { type: 'vote', choice: liePos });
    t.act(voters[1]!, { type: 'vote', choice: (liePos + 1) % 3 });
    t.act(voters[2]!, { type: 'vote', choice: (liePos + 2) % 3 });
    expect(t.state().phase).toBe('reveal');
    expect(t.game().current.liePos).toBe(liePos);
    expect(t.s.scores[voters[0]!]).toBe(100);
    expect(t.s.scores[author]).toBe(100);
    for (let i = 0; i < 7; i++) t.next();
    expect(t.s.status).toBe('finished');
  });

  it('rejects malformed statements', () => {
    const t = sim('two-truths', 3);
    t.start();
    expectGameError(() => t.act('p1', { type: 'submit', statements: ['a', 'b'], lie: 0 }), 'invalid_text');
    expectGameError(() => t.act('p1', { type: 'submit', statements: ['ok one', 'ok two', 'x'.repeat(200)], lie: 0 }), 'invalid_text');
    expectGameError(() => t.act('p1', { type: 'submit', statements: ['ok one', 'ok two', 'ok three'], lie: 3 }), 'invalid_action');
  });
});

describe('Would You Rather', () => {
  it('rewards the majority and splits a tie', () => {
    const t = sim('would-you-rather', 5, { rounds: 3 });
    t.start();
    ['p1', 'p2', 'p3'].forEach((id) => t.act(id, { type: 'pick', side: 'a' }));
    t.act('p4', { type: 'pick', side: 'b' });
    t.act('p4', { type: 'pick', side: 'b' });
    t.act('p5', { type: 'pick', side: 'b' });
    expect(t.game().reveal.a).toHaveLength(3);
    expect(t.s.scores).toMatchObject({ p1: 100, p4: 0 });
    t.next();
    ['p1', 'p2'].forEach((id) => t.act(id, { type: 'pick', side: 'a' }));
    ['p3', 'p4'].forEach((id) => t.act(id, { type: 'pick', side: 'b' }));
    t.next();
    expect(t.game().reveal.majority).toBe('tie');
    expect(t.s.scores).toMatchObject({ p1: 150, p3: 150, p4: 50, p5: 0 });
  });
});

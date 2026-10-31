import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../../shared/deck/catalog.js';
import { DECK_GAME_IDS } from '../../../shared/deck/protocol.js';
import { sim } from './sim';

// Every game, run to completion purely on timeouts, must render every role's
// view at every step — lobby, each phase and after the game ends.
describe.each(DECK_GAME_IDS)('%s views', (gameId) => {
  it('render for host, display and player at every phase until finished', () => {
    const n = Math.max(CATALOG[gameId].minPlayers, 13);
    const t = sim(gameId, n, {}, 4);
    const render = () => {
      for (const v of [{ role: 'host' as const }, { role: 'display' as const }, { role: 'player' as const, id: 'p1' }, { role: 'player' as const, id: `p${n}` }]) {
        const view = t.view(v);
        expect(() => JSON.stringify(view)).not.toThrow();
      }
    };
    render();
    t.start();
    let steps = 0;
    while (t.s.status === 'playing' && steps++ < 600) {
      render();
      t.next();
    }
    render();
    expect(t.s.status).toBe('finished');
    expect(t.s.results?.length).toBe(n);
  });
});

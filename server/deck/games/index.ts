import type { DeckGameId } from '../../../shared/deck/protocol.js';
import type { GameModule } from '../engine.js';
import { drawGuess } from './draw-guess.js';
import { fastestFinger } from './fastest-finger.js';
import { foodieMap } from './foodie-map.js';
import { lastOneStanding } from './last-one-standing.js';
import { mafia } from './mafia.js';
import { mapDrop } from './map-drop.js';
import { npat } from './npat.js';
import { spyGrid } from './spy-grid.js';
import { tambola } from './tambola.js';
import { twoTruths } from './two-truths.js';
import { wouldYouRather } from './would-you-rather.js';

export const MODULES: Record<DeckGameId, GameModule<any>> = {
  'fastest-finger': fastestFinger,
  'last-one-standing': lastOneStanding,
  'two-truths': twoTruths,
  'would-you-rather': wouldYouRather,
  tambola,
  npat,
  'foodie-map': foodieMap,
  'draw-guess': drawGuess,
  mafia,
  'spy-grid': spyGrid,
  'map-drop': mapDrop,
};

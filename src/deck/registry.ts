import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { DeckGameId } from '@shared/deck/protocol';
import type { StageProps } from './components/kit';

type Stage = LazyExoticComponent<ComponentType<StageProps>>;

// Each game's screens load on demand, so a lunch only downloads its own game.
export const STAGES: Record<DeckGameId, Stage> = {
  'fastest-finger': lazy(() => import('./stages/FastestFinger')),
  'last-one-standing': lazy(() => import('./stages/LastOneStanding')),
  'two-truths': lazy(() => import('./stages/TwoTruths')),
  'would-you-rather': lazy(() => import('./stages/WouldYouRather')),
  tambola: lazy(() => import('./stages/Tambola')),
  npat: lazy(() => import('./stages/Npat')),
  'foodie-map': lazy(() => import('./stages/FoodieMap')),
  'draw-guess': lazy(() => import('./stages/DrawGuess')),
  mafia: lazy(() => import('./stages/Mafia')),
  'spy-grid': lazy(() => import('./stages/SpyGrid')),
  'map-drop': lazy(() => import('./stages/MapDrop')),
};

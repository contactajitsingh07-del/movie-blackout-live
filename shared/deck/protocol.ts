// Contract between the deck game server (server/deck) and the browser (src/deck).
// Nothing in /shared may contain answers or other secrets: it ships to clients.

export const DECK_GAME_IDS = [
  'fastest-finger',
  'last-one-standing',
  'two-truths',
  'would-you-rather',
  'tambola',
  'npat',
  'foodie-map',
  'draw-guess',
  'mafia',
  'spy-grid',
  'map-drop',
] as const;

export type DeckGameId = (typeof DECK_GAME_IDS)[number];
export type BlackoutGameId = 'movie-blackout' | 'rebus';
export type CatalogGameId = DeckGameId | BlackoutGameId;

export type SessionStatus = 'lobby' | 'playing' | 'finished' | 'cancelled';
export type ViewerRole = 'host' | 'player' | 'display';
export type Team = 'red' | 'blue';

export type PlayerInfo = {
  id: string;
  name: string;
  online: boolean;
  team?: Team;
};

export type ScoreRow = {
  id: string;
  name: string;
  score: number;
  rank: number;
  team?: Team;
};

/** What every screen receives. `game` is the module's role-filtered view. */
export type SessionView<G = unknown> = {
  id: string;
  code: string;
  gameId: DeckGameId;
  title: string;
  status: SessionStatus;
  version: number;
  serverNow: number;
  role: ViewerRole;
  me: { id: string; name: string } | null;
  players: PlayerInfo[];
  scores: ScoreRow[];
  paused: boolean;
  settings: Record<string, unknown>;
  hostOnline: boolean;
  /** Absolute deadline (server ms) of the current phase, if any. */
  deadline: number | null;
  /** Remaining ms while paused. */
  pausedRemaining: number | null;
  /** Phase duration (ms) for drawing countdown rings. */
  phaseMs: number | null;
  game: G | null;
};

export type HostAction =
  | { type: 'start' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'skip' }
  | { type: 'end' }
  | { type: 'kick'; playerId: string }
  | { type: 'game'; action: Record<string, unknown> };

/** Error codes the server can return, with player-facing copy. */
export const DECK_ERRORS: Record<string, string> = {
  not_authenticated: 'Your session expired. Reload the page to continue.',
  host_login_required: 'Sign in as a host to do that.',
  not_found: 'That game does not exist or you do not have access to it.',
  room_not_found: 'No open room uses that code. Check the code on the host’s screen.',
  rate_limited: 'Too many attempts. Wait a moment, then try again.',
  room_full: 'This room is full.',
  name_taken: 'Someone in this room already uses that name. Pick a different one.',
  invalid_name: 'Use 2–24 letters or numbers for your name.',
  game_started: 'This game has already started and is not accepting new players.',
  removed: 'The host removed you from this game.',
  host_cannot_join: 'You are signed in as the host. Open the join link in a private window or on another device.',
  not_enough_players: 'Not enough players have joined yet.',
  invalid_settings: 'Some settings are out of range.',
  invalid_action: 'That move is not allowed right now.',
  not_your_turn: 'It is not your turn.',
  too_late: 'Time is up for that.',
  already_done: 'You have already done that this round.',
  not_playing: 'The game is not running.',
  conflict: 'Lots happening at once. Try again.',
  invalid_text: 'Check what you typed and try again.',
  paused: 'The host paused the game.',
};

export function deckErrorMessage(code: string): string {
  return DECK_ERRORS[code] ?? code;
}

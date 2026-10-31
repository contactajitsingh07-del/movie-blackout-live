import { DECK_ERRORS } from '@shared/deck/protocol';

// Server error codes → plain-language guidance. Errors explain what happened
// and what to do next.
const MESSAGES: Record<string, string> = {
  not_authenticated: 'Your session expired. Reload the page to continue.',
  host_login_required: 'Sign in as a host to do that.',
  game_not_found: 'That game does not exist or you do not have access to it.',
  room_not_found: 'No open room uses that code. Check the code on the host’s screen.',
  rate_limited: 'Too many attempts. Wait a minute, then try again.',
  removed_from_game: 'The host removed you from this game.',
  host_cannot_join: 'You are signed in as the host. Open the join link in a private window or on another device.',
  game_already_started: 'This game has already started and is not accepting new players.',
  rules_not_accepted: 'Accept the game rules to join.',
  invalid_name: 'Use 2–24 letters or numbers for your name. Spaces, dots, dashes and apostrophes are fine.',
  room_full: 'This room is full. Ask the host to raise the player limit.',
  name_taken: 'Someone in this room already uses that name. Pick a different one.',
  round_closed: 'Time is up — answers for this question are closed.',
  round_paused: 'The host paused the game. Your answer was not sent; submit again when the timer resumes.',
  round_not_found: 'That question is no longer active.',
  not_a_participant: 'You are not part of this game. Join with the room code first.',
  invalid_answer: 'Type a movie title (up to 120 characters).',
  already_submitted: 'Your answer is locked in for this question.',
  too_many_changes: 'You have changed this answer too many times. Your last answer stands.',
  hints_disabled: 'Hints are turned off for this game.',
  no_hint: 'This question has no hint.',
  game_locked: 'This game has started, so its questions, answers and scoring are locked. Make changes in a new game.',
  too_many_questions: 'This game has reached the question limit.',
  invalid_settings: 'Some settings are out of range. Check the highlighted fields.',
  invalid_title: 'Give the game a title (up to 120 characters).',
  open_lobby_first: 'Open the lobby before starting.',
  game_invalid: 'Fix the flagged questions before starting.',
  not_enough_players: 'Not enough players have joined yet.',
  round_open: 'Close the question before doing that.',
  round_not_open: 'There is no open question to pause.',
  round_not_paused: 'The question is not paused.',
  game_paused: 'Resume the game first.',
  invalid_status: 'That action is not available in the game’s current state.',
  bonus_disabled: 'Explanation bonuses are turned off for this game.',
  bonus_requires_correct: 'Explanation bonuses go to players who answered correctly.',
  invalid_delta: 'Enter a non-zero adjustment up to ±1000 points.',
  reason_required: 'Add a reason (at least 3 characters) for the score correction.',
  negative_total: 'That correction would take the player below zero.',
  participant_not_found: 'That player is no longer in this game.',
  results_not_ready: 'Results appear when the game ends.',
  question_not_found: 'That question no longer exists.',
  invalid_order: 'The question order could not be saved. Refresh and try again.',
  network: 'Can’t reach the game server. Check your connection; we’ll keep retrying.',
};

export class AppError extends Error {
  constructor(public code: string, public detail?: string) {
    super(MESSAGES[code] ?? DECK_ERRORS[code] ?? code);
  }
}

export function describeError(err: unknown): string {
  if (err instanceof AppError) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    const m = String((err as { message: unknown }).message);
    if (MESSAGES[m]) return MESSAGES[m]!;
    if (/game_locked/.test(m)) return MESSAGES.game_locked!;
    if (/Failed to fetch|NetworkError|network/i.test(m)) return MESSAGES.network!;
    if (/violates check constraint/.test(m)) return 'One of the values is out of range. Check the form and try again.';
    return m;
  }
  return 'Something went wrong. Try again.';
}

export function errorCode(err: unknown): string | null {
  if (err instanceof AppError) return err.code;
  if (err && typeof err === 'object' && 'message' in err) {
    const m = String((err as { message: unknown }).message);
    return MESSAGES[m] ? m : null;
  }
  return null;
}

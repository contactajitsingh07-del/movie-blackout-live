import { supabase } from './supabase';
import { AppError } from './errors';
import type { BlackoutGameId } from '@shared/deck/protocol';
import type { GameRow, GameSettings, GameState, HostState, QuestionRow, Results } from './types';

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (/fetch|network/i.test(error.message)) throw new AppError('network');
    throw new AppError(error.message, error.details ?? undefined);
  }
  return data as T;
}

/** RPCs that report expected failures as { ok: false, error } payloads. */
async function callOk<T extends object>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await call<({ ok: true } & T) | { ok: false; error: string }>(fn, args);
  if (!res.ok) throw new AppError(res.error);
  return res as T;
}

export const api = {
  // Host — setup
  hostBootstrap: (name?: string) => call('host_bootstrap', { p_display_name: name ?? null }),
  createGame: (title: string, description: string | null, settings: Partial<GameSettings> | null, questionIds: string[] | null, gameType: BlackoutGameId = 'movie-blackout') =>
    call<string>('host_create_game', {
      p_title: title,
      p_description: description,
      p_settings: settings,
      p_question_ids: questionIds,
      p_game_type: gameType,
    }),
  addBankQuestions: (gameId: string, ids: string[]) => call<number>('host_add_bank_questions', { p_game_id: gameId, p_question_ids: ids }),
  reorderQuestions: (gameId: string, ids: string[]) => call<void>('host_reorder_questions', { p_game_id: gameId, p_ordered_ids: ids }),
  duplicateQuestion: (id: string) => call<string>('host_duplicate_question', { p_question_id: id }),
  deleteQuestion: (id: string) => call<void>('host_delete_question', { p_question_id: id }),
  saveQuestionToBank: (id: string) => call<string>('host_save_question_to_bank', { p_question_id: id }),
  validateGame: (gameId: string) =>
    call<{ issues: { position: number | null; field: string; message: string }[]; question_count: number; player_count: number; min_players: number; max_players: number }>(
      'host_validate_game',
      { p_game_id: gameId },
    ),
  openLobby: (gameId: string) => call<void>('host_open_lobby', { p_game_id: gameId }),
  removeParticipant: (gameId: string, participantId: string) =>
    call<void>('host_remove_participant', { p_game_id: gameId, p_participant_id: participantId }),

  // Host — live
  startGame: (gameId: string) => call<{ started: boolean }>('host_start_game', { p_game_id: gameId }),
  pauseRound: (gameId: string) => call<{ remaining_ms: number }>('host_pause_round', { p_game_id: gameId }),
  resumeRound: (gameId: string) => call<{ ends_at: string }>('host_resume_round', { p_game_id: gameId }),
  closeRound: (gameId: string) => call<{ closed: boolean }>('host_close_round', { p_game_id: gameId }),
  revealRound: (gameId: string) => call<{ revealed: boolean }>('host_reveal_round', { p_game_id: gameId }),
  advance: (gameId: string, expectedPosition: number) =>
    call<{ advanced: boolean; completed?: boolean; position: number }>('host_advance', {
      p_game_id: gameId,
      p_expected_position: expectedPosition,
    }),
  endGame: (gameId: string) => call<{ status: string }>('host_end_game', { p_game_id: gameId }),
  awardBonus: (gameId: string, roundId: string, participantId: string) =>
    call<{ awarded: boolean }>('host_award_explanation_bonus', {
      p_game_id: gameId,
      p_round_id: roundId,
      p_participant_id: participantId,
    }),
  adjustScore: (gameId: string, participantId: string, delta: number, reason: string) =>
    call<{ total: number }>('host_adjust_score', {
      p_game_id: gameId,
      p_participant_id: participantId,
      p_delta: delta,
      p_reason: reason,
    }),

  // State
  gameState: (gameId: string) => call<GameState>('get_game_state', { p_game_id: gameId }),
  hostState: (gameId: string) => call<HostState>('get_host_state', { p_game_id: gameId }),
  results: (gameId: string) => call<Results>('get_results', { p_game_id: gameId }),

  // Players
  lookupRoom: (code: string) =>
    callOk<{ game_id: string | null; game_type: BlackoutGameId; already_joined: boolean; title: string; status: string; player_count: number; accepting: boolean; full: boolean }>(
      'lookup_room',
      { p_room_code: code },
    ),
  joinGame: (code: string, name: string, acceptRules: boolean) =>
    callOk<{ game_id: string; participant_id: string; display_name: string; reconnected: boolean }>('join_game', {
      p_room_code: code,
      p_display_name: name,
      p_accept_rules: acceptRules,
    }),
  submitAnswer: (roundId: string, answer: string) =>
    callOk<{ submitted_at: string; revision: number; locked: boolean }>('submit_answer', { p_round_id: roundId, p_answer: answer }),
  useHint: (roundId: string) => callOk<{ hint: string }>('use_hint', { p_round_id: roundId }),
  logClientEvent: (gameId: string | null, kind: string, detail: Record<string, unknown>) =>
    call<void>('log_client_event', { p_game_id: gameId, p_kind: kind, p_detail: detail }).catch(() => undefined),

  // Direct table access (RLS-protected, hosts only)
  async listMyGames(): Promise<GameRow[]> {
    const { data, error } = await supabase.from('games').select('*').order('created_at', { ascending: false }).limit(100);
    if (error) throw new AppError(error.message);
    return data as GameRow[];
  },
  async getGame(gameId: string): Promise<GameRow> {
    const { data, error } = await supabase.from('games').select('*').eq('id', gameId).maybeSingle();
    if (error) throw new AppError(error.message);
    if (!data) throw new AppError('game_not_found');
    return data as GameRow;
  },
  async updateGame(gameId: string, patch: Partial<Pick<GameRow, 'title' | 'description' | 'settings'>>) {
    const { data, error } = await supabase.from('games').update(patch).eq('id', gameId).select('id');
    if (error) throw new AppError(error.message);
    if (!data?.length) throw new AppError('game_locked');
  },
  async deleteGame(gameId: string) {
    const { error } = await supabase.from('games').delete().eq('id', gameId);
    if (error) throw new AppError(error.message);
  },
  async listGameQuestions(gameId: string): Promise<QuestionRow[]> {
    const { data, error } = await supabase.from('game_questions').select('*').eq('game_id', gameId).order('position');
    if (error) throw new AppError(error.message);
    return data as QuestionRow[];
  },
  async insertGameQuestion(gameId: string, q: Omit<QuestionRow, 'id'>, position: number): Promise<QuestionRow> {
    const { data, error } = await supabase
      .from('game_questions')
      .insert({ ...stripMeta(q), game_id: gameId, position })
      .select('*')
      .single();
    if (error) throw new AppError(error.message);
    return data as QuestionRow;
  },
  async updateGameQuestion(id: string, q: Partial<QuestionRow>) {
    const { data, error } = await supabase.from('game_questions').update(stripMeta(q)).eq('id', id).select('id');
    if (error) throw new AppError(error.message);
    if (!data?.length) throw new AppError('game_locked');
  },
  async listBank(): Promise<QuestionRow[]> {
    const { data, error } = await supabase
      .from('question_bank')
      .select('*')
      .order('default_order', { ascending: true, nullsFirst: false })
      .order('created_at');
    if (error) throw new AppError(error.message);
    return data as QuestionRow[];
  },
};

function stripMeta<T extends Partial<QuestionRow>>(q: T) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, game_id, position, owner_id, slug, default_order, ...rest } = q as QuestionRow & Record<string, unknown>;
  delete (rest as Record<string, unknown>).created_at;
  delete (rest as Record<string, unknown>).updated_at;
  delete (rest as Record<string, unknown>).source_question_id;
  delete (rest as Record<string, unknown>).status;
  return rest;
}

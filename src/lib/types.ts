// Shapes returned by the database RPCs. Kept in one place so every screen
// renders exactly what the server sends — nothing more.

import type { BlackoutGameId } from '@shared/deck/protocol';

export type Industry = 'Hollywood' | 'Bollywood' | 'Rebus';
export type Difficulty = 'Easy' | 'Medium' | 'Hard' | 'Expert';
export type GameStatus = 'draft' | 'lobby' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
export type RoundStatus = 'open' | 'paused' | 'closed' | 'revealed' | 'void';
export type ImageSource = 'asset' | 'storage' | 'none';

export type Clue = { label?: string; text: string };

export type ImageRef = {
  source: ImageSource;
  path: string | null;
  alt: string | null;
  width: number | null;
  height: number | null;
};

export type PublicQuestion = {
  position: number;
  industry: Industry;
  difficulty: Difficulty;
  meme_format: string;
  teaser: string | null;
  image: ImageRef;
  clues: Clue[];
  emoji_clue: string | null;
  has_hint: boolean;
  points: number;
  explanation_bonus_points: number;
};

export type PublicSettings = {
  default_timer_seconds: number;
  hints_enabled: boolean;
  allow_answer_change: boolean;
  max_players: number;
  min_players: number;
  late_join: boolean;
  advance_mode: 'manual' | 'auto';
  auto_advance_delay_seconds: number;
  reveal_mode: 'auto' | 'manual';
  hint_penalty_percent: number;
  speed_bonus_enabled: boolean;
  speed_bonus_max: number;
  explanation_bonus_enabled: boolean;
};

export type LeaderboardRow = {
  participant_id: string;
  display_name: string;
  total: number;
  correct: number;
  answered: number;
  scored_rounds: number;
  accuracy: number | null;
  avg_correct_ms: number | null;
  cum_correct_ms: number;
  current_streak: number;
  best_streak: number;
  bonus: number;
  hints_used: number;
  rank: number;
};

export type RoundState = {
  id: string;
  position: number;
  status: RoundStatus;
  started_at: string;
  ends_at: string;
  remaining_ms: number | null;
  duration_ms: number;
  closed_at: string | null;
  revealed_at: string | null;
  submission_count: number;
  question: PublicQuestion;
  reveal?: { movie_title: string; explanation: string | null };
  my_submission?: { answer: string; submitted_at: string; revision: number; locked: boolean; is_correct?: boolean } | null;
  my_hint?: string | null;
  my_result?: { answered: boolean; is_correct: boolean; points: number };
};

export type PlayerSummary = { id: string; display_name: string; online: boolean; joined_at: string };

export type GameState = {
  server_now: string;
  role: 'host' | 'player';
  game: {
    id: string;
    title: string;
    description: string | null;
    status: GameStatus;
    room_code: string;
    current_position: number | null;
    question_count: number;
    started_at: string | null;
    ended_at: string | null;
    end_reason: 'finished' | 'ended_by_host' | 'cancelled' | null;
    host_online: boolean;
    settings: PublicSettings;
  };
  me: {
    participant_id: string;
    display_name: string;
    total: number;
    correct: number;
    rank: number | null;
    current_streak: number;
    accuracy: number | null;
  } | null;
  round: RoundState | null;
  leaderboard: LeaderboardRow[];
  leaderboard_final: boolean;
  players: PlayerSummary[];
};

export type GameSettings = {
  default_timer_seconds: number;
  hints_enabled: boolean;
  allow_answer_change: boolean;
  max_players: number;
  min_players: number;
  late_join: boolean;
  advance_mode: 'manual' | 'auto';
  auto_advance_delay_seconds: number;
  reveal_mode: 'auto' | 'manual';
  scoring: {
    hint_penalty_percent: number;
    speed_bonus_enabled: boolean;
    speed_bonus_max: number;
    explanation_bonus_enabled: boolean;
  };
};

export type HostSubmission = {
  participant_id: string;
  display_name: string;
  answer: string;
  is_correct: boolean;
  submitted_at: string;
  revision: number;
  response_ms: number;
  hint_used: boolean;
  awarded_points: number | null;
  bonus_awarded: boolean;
};

export type HostState = GameState & {
  host: {
    settings: GameSettings;
    config_locked: boolean;
    participants: (PlayerSummary & { status: 'active' | 'removed'; last_seen_at: string })[];
    questions: { id: string; position: number; movie_title: string; industry: Industry; meme_format: string; round_status: RoundStatus | null }[];
    corrections: { participant_id: string; delta: number; reason: string; kind: string; created_at: string }[];
    answer_key?: { movie_title: string; accepted_answers: string[]; hint: string | null; explanation: string | null };
    submissions?: HostSubmission[];
  };
};

/** Full question row as hosts edit it (game_questions / question_bank). */
export type QuestionRow = {
  id: string;
  game_id?: string;
  position?: number;
  owner_id?: string | null;
  slug?: string | null;
  default_order?: number | null;
  movie_title: string;
  industry: Industry;
  difficulty: Difficulty;
  meme_format: string;
  teaser: string | null;
  image_source: ImageSource;
  image_path: string | null;
  image_alt: string | null;
  image_width: number | null;
  image_height: number | null;
  clues: Clue[];
  emoji_clue: string | null;
  hint: string | null;
  accepted_answers: string[];
  explanation: string | null;
  base_points: number;
  time_limit_seconds: number | null;
  explanation_bonus_points: number;
  attribution: string | null;
};

export type GameRow = {
  id: string;
  game_type: BlackoutGameId;
  room_code: string;
  host_id: string;
  title: string;
  description: string | null;
  status: GameStatus;
  settings: GameSettings;
  config_locked_at: string | null;
  question_count: number | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  ended_at: string | null;
};

export type ResultsPlayer = LeaderboardRow & {
  hollywood_correct: number;
  hollywood_total: number;
  bollywood_correct: number;
  bollywood_total: number;
  incorrect: number;
  unanswered: number;
};

export type ResultsQuestion = {
  position: number;
  movie_title: string;
  industry: Industry;
  meme_format: string;
  explanation: string | null;
  answered: number;
  correct: number;
  players: number;
  correct_rate: number;
};

export type Results = {
  game: {
    id: string;
    title: string;
    status: GameStatus;
    started_at: string | null;
    ended_at: string | null;
    end_reason: string | null;
    question_count: number;
    scored_count: number;
  };
  role: 'host' | 'player';
  me: string | null;
  players: ResultsPlayer[];
  questions: ResultsQuestion[];
  hardest: ResultsQuestion[];
  my_questions: {
    position: number;
    movie_title: string;
    industry: Industry;
    answer: string | null;
    is_correct: boolean;
    answered: boolean;
    points: number;
    hint_used: boolean;
    response_ms: number | null;
  }[] | null;
  matrix: {
    participant_id: string;
    position: number;
    result: 'correct' | 'incorrect' | 'unanswered';
    answer: string | null;
    points: number;
    hint_used: boolean;
  }[] | null;
};

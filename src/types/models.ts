export interface UserRecord {
  id: string;
  username: string;
  display_name: string;
  avatar_color: string;
  avatar_url?: string | null;
  email?: string | null;
  role?: "user" | "admin";
  country: string;
  bio: string;
  rapid_rating: number;
  blitz_rating: number;
  bullet_rating: number;
  puzzle_rating: number;
  puzzle_rush_best: number;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  created_at: string;
}

export interface GameRecord {
  id: string;
  white_user_id: string | null;
  black_user_id: string | null;
  white_name: string;
  black_name: string;
  white_rating: number;
  black_rating: number;
  mode: "online" | "bot" | "local" | "coach";
  time_control: string;
  result: "1-0" | "0-1" | "1/2-1/2";
  termination: string;
  pgn: string;
  final_fen: string;
  moves_count: number;
  accuracy_white: number | null;
  accuracy_black: number | null;
  opening_name: string | null;
  opening_acc_white?: number | null;
  opening_acc_black?: number | null;
  middlegame_acc_white?: number | null;
  middlegame_acc_black?: number | null;
  endgame_acc_white?: number | null;
  endgame_acc_black?: number | null;
  brilliant_white?: number;
  brilliant_black?: number;
  great_white?: number;
  great_black?: number;
  best_white?: number;
  best_black?: number;
  inaccuracy_white?: number;
  inaccuracy_black?: number;
  mistake_white?: number;
  mistake_black?: number;
  blunder_white?: number;
  blunder_black?: number;
  miss_white?: number;
  miss_black?: number;
  white_rating_after?: number | null;
  black_rating_after?: number | null;
  brilliant_moves_json?: string | null;
  white_country?: string | null;
  black_country?: string | null;
  white_avatar_url?: string | null;
  black_avatar_url?: string | null;
  is_favorite?: boolean;
  created_at: string;
}

export interface TournamentRecord {
  id: string;
  title: string;
  description?: string;
  tc: string;
  format: "Bullet" | "Blitz" | "Rapid";
  type: "Arena" | "Swiss" | "Daily Knockout";
  game_type?: string;
  game_time: string;
  duration: string;
  rated?: number;
  pairing_logic?: string;
  rounds?: number | null;
  days_per_move?: number | null;
  group_size?: number | null;
  min_rating?: number | null;
  max_rating: number | null;
  max_players?: number | null;
  setup_type?: string;
  start_at?: string | null;
  status: string;
  created_by_user_id: string | null;
  created_by_name: string;
  players_count: number;
  joined?: boolean;
  created_at: string;
}

export interface FriendRecord {
  id: string;
  username: string;
  display_name: string;
  avatar_color: string;
  avatar_url?: string | null;
  country: string;
  rapid_rating: number;
  blitz_rating: number;
  bullet_rating: number;
  created_at: string;
}

export function computeEloDelta(
  playerRating: number,
  opponentRating: number,
  score: 1 | 0.5 | 0,
  kFactor = 24
): number {
  const expected = 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
  return Math.round(kFactor * (score - expected));
}

export function ratingColumnForTimeControl(
  tc: string
): "bullet_rating" | "blitz_rating" | "rapid_rating" {
  if (tc.startsWith("1+") || tc.startsWith("2+")) return "bullet_rating";
  if (tc.startsWith("3+") || tc.startsWith("5+")) return "blitz_rating";
  return "rapid_rating";
}

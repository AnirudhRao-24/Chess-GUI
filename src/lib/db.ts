import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface UserRecord {
  id: number;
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
  id: number;
  white_user_id: number | null;
  black_user_id: number | null;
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
  id: number;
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
  created_by_user_id: number | null;
  created_by_name: string;
  players_count: number;
  joined?: boolean;
  created_at: string;
}

export interface FriendRecord {
  id: number;
  username: string;
  display_name: string;
  avatar_color: string;
  avatar_url?: string | null;
  email?: string | null;
  role?: "user" | "admin";
  country: string;
  rapid_rating: number;
  blitz_rating: number;
  bullet_rating: number;
  created_at: string;
}

declare global {
  var __chessDbInstance: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (globalThis.__chessDbInstance) {
    return globalThis.__chessDbInstance;
  }

  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, "chess.db");
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA temp_store = MEMORY;");
  db.exec("PRAGMA cache_size = -16000;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#81b64c',
      country TEXT NOT NULL DEFAULT 'US',
      bio TEXT NOT NULL DEFAULT 'Chess enthusiast on ChessClone.',
      rapid_rating INTEGER NOT NULL DEFAULT 300,
      blitz_rating INTEGER NOT NULL DEFAULT 300,
      bullet_rating INTEGER NOT NULL DEFAULT 300,
      puzzle_rating INTEGER NOT NULL DEFAULT 300,
      puzzle_rush_best INTEGER NOT NULL DEFAULT 0,
      games_played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      white_user_id INTEGER NULL,
      black_user_id INTEGER NULL,
      white_name TEXT NOT NULL,
      black_name TEXT NOT NULL,
      white_rating INTEGER NOT NULL DEFAULT 1200,
      black_rating INTEGER NOT NULL DEFAULT 1200,
      mode TEXT NOT NULL,
      time_control TEXT NOT NULL,
      result TEXT NOT NULL,
      termination TEXT NOT NULL,
      pgn TEXT NOT NULL,
      final_fen TEXT NOT NULL,
      moves_count INTEGER NOT NULL DEFAULT 0,
      accuracy_white REAL NULL,
      accuracy_black REAL NULL,
      opening_name TEXT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (white_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (black_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS puzzle_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      puzzle_id TEXT NOT NULL,
      solved INTEGER NOT NULL,
      rating_before INTEGER NOT NULL,
      rating_after INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tournaments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      tc TEXT NOT NULL,
      format TEXT NOT NULL,
      type TEXT NOT NULL,
      game_time TEXT NOT NULL,
      duration TEXT NOT NULL,
      max_rating INTEGER NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      created_by_user_id INTEGER NULL,
      created_by_name TEXT NOT NULL DEFAULT 'Host',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tournament_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL,
      participant_key TEXT NOT NULL,
      participant_name TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 1200,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (tournament_id, participant_key),
      FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS friends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      friend_user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, friend_user_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (friend_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS game_favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL,
      participant_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (game_id, participant_key),
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    );
  `);

  const ensureColumns = (table: string, cols: Array<[string, string]>) => {
    const existing = new Set(
      (
        db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
      ).map((r) => r.name)
    );
    for (const [name, def] of cols) {
      if (!existing.has(name)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def};`);
      }
    }
  };

  ensureColumns("games", [
    ["opening_acc_white", "REAL NULL"],
    ["opening_acc_black", "REAL NULL"],
    ["middlegame_acc_white", "REAL NULL"],
    ["middlegame_acc_black", "REAL NULL"],
    ["endgame_acc_white", "REAL NULL"],
    ["endgame_acc_black", "REAL NULL"],
    ["brilliant_white", "INTEGER NOT NULL DEFAULT 0"],
    ["brilliant_black", "INTEGER NOT NULL DEFAULT 0"],
    ["great_white", "INTEGER NOT NULL DEFAULT 0"],
    ["great_black", "INTEGER NOT NULL DEFAULT 0"],
    ["best_white", "INTEGER NOT NULL DEFAULT 0"],
    ["best_black", "INTEGER NOT NULL DEFAULT 0"],
    ["inaccuracy_white", "INTEGER NOT NULL DEFAULT 0"],
    ["inaccuracy_black", "INTEGER NOT NULL DEFAULT 0"],
    ["mistake_white", "INTEGER NOT NULL DEFAULT 0"],
    ["mistake_black", "INTEGER NOT NULL DEFAULT 0"],
    ["blunder_white", "INTEGER NOT NULL DEFAULT 0"],
    ["blunder_black", "INTEGER NOT NULL DEFAULT 0"],
    ["miss_white", "INTEGER NOT NULL DEFAULT 0"],
    ["miss_black", "INTEGER NOT NULL DEFAULT 0"],
    ["white_rating_after", "INTEGER NULL"],
    ["black_rating_after", "INTEGER NULL"],
    ["brilliant_moves_json", "TEXT NULL"],
  ]);

  ensureColumns("puzzle_attempts", [
    ["puzzle_rating", "INTEGER NOT NULL DEFAULT 1200"],
    ["mode", "TEXT NOT NULL DEFAULT 'rated'"],
  ]);

  ensureColumns("users", [
    ["google_sub", "TEXT NULL"],
    ["email", "TEXT NULL"],
    ["avatar_url", "TEXT NULL"],
    ["role", "TEXT NOT NULL DEFAULT 'user'"],
  ]);

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
    ON users(google_sub)
    WHERE google_sub IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_users_email_lower
    ON users(LOWER(email))
    WHERE email IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_users_rapid_rank
    ON users(rapid_rating DESC, wins DESC);
    CREATE INDEX IF NOT EXISTS idx_users_blitz_rank
    ON users(blitz_rating DESC, wins DESC);
    CREATE INDEX IF NOT EXISTS idx_users_bullet_rank
    ON users(bullet_rating DESC, wins DESC);
    CREATE INDEX IF NOT EXISTS idx_games_white_id_desc
    ON games(white_user_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_games_black_id_desc
    ON games(black_user_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_games_created_at
    ON games(created_at);
    CREATE INDEX IF NOT EXISTS idx_friends_user
    ON friends(user_id);
    CREATE INDEX IF NOT EXISTS idx_friends_target
    ON friends(friend_user_id);
    CREATE INDEX IF NOT EXISTS idx_tournament_entries_tid
    ON tournament_entries(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_tournament_entries_participant
    ON tournament_entries(participant_key);
  `);

  ensureColumns("tournaments", [
    ["description", "TEXT NOT NULL DEFAULT ''"],
    ["game_type", "TEXT NOT NULL DEFAULT 'Standard'"],
    ["rated", "INTEGER NOT NULL DEFAULT 1"],
    ["pairing_logic", "TEXT NOT NULL DEFAULT 'Rating-based'"],
    ["rounds", "INTEGER NULL"],
    ["days_per_move", "INTEGER NULL"],
    ["group_size", "INTEGER NULL"],
    ["min_rating", "INTEGER NULL"],
    ["max_players", "INTEGER NULL"],
    ["setup_type", "TEXT NOT NULL DEFAULT 'Standard'"],
    ["start_at", "TEXT NULL"],
  ]);

  globalThis.__chessDbInstance = db;
  return db;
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

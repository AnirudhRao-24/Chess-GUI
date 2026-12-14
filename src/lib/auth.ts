import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb, UserRecord } from "./db";
import { isHttpsRequest } from "./security";

export const SESSION_COOKIE_NAME = "chess_session";

declare global {
  var __chessAuthSecret: string | undefined;
  var __chessAuthWarned: boolean | undefined;
}

function getSecret(): string {
  const configured = (process.env.AUTH_SECRET || "").trim();
  if (configured.length >= 16) {
    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    if (!globalThis.__chessAuthSecret) {
      globalThis.__chessAuthSecret = crypto.randomBytes(32).toString("hex");
      if (!globalThis.__chessAuthWarned) {
        globalThis.__chessAuthWarned = true;
        console.warn(
          "[Security] AUTH_SECRET is missing or too short in production. Generated an ephemeral runtime secret; set AUTH_SECRET (32+ chars) in your environment so sessions persist across restarts."
        );
      }
    }
    return globalThis.__chessAuthSecret;
  }

  if (!globalThis.__chessAuthSecret) {
    globalThis.__chessAuthSecret = "chess-clone-dev-only-session-key";
  }
  return globalThis.__chessAuthSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password.slice(0, 256), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!password || password.length > 256) return false;
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export interface SessionPayload {
  userId: number;
  username: string;
  exp: number;
}

export function createSessionToken(userId: number, username: string): string {
  const payload: SessionPayload = {
    userId,
    username,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30, // 30 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (
      typeof parsed.userId !== "number" ||
      !Number.isInteger(parsed.userId) ||
      parsed.userId <= 0 ||
      !parsed.exp ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Columns safe to expose on public endpoints (leaderboard, user lookup).
 * Never includes private fields such as email, password_hash, or google_sub.
 */
export const SAFE_PUBLIC_USER_COLUMNS = `
  id, username, display_name, avatar_color, avatar_url, country, bio,
  rapid_rating, blitz_rating, bullet_rating, puzzle_rating, puzzle_rush_best,
  games_played, wins, losses, draws, created_at
`;

/**
 * Columns returned strictly to the authenticated account owner (/api/auth/me, login, register, profile).
 */
export const SELF_USER_COLUMNS = `
  id, username, display_name, avatar_color, avatar_url, email, role, country, bio,
  rapid_rating, blitz_rating, bullet_rating, puzzle_rating, puzzle_rush_best,
  games_played, wins, losses, draws, created_at
`;

export function getSessionCookieOptions(req: Request, maxAgeSec: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: maxAgeSec,
  };
}

export async function getCurrentUser(): Promise<UserRecord | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const payload = verifySessionToken(token);
    if (!payload) return null;

    const db = getDb();
    const row = db
      .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE id = ?`)
      .get(payload.userId) as unknown as UserRecord | undefined;

    return row ?? null;
  } catch {
    return null;
  }
}

export async function requireAuth(): Promise<UserRecord | null> {
  return getCurrentUser();
}

export async function requireAdmin(): Promise<UserRecord | null> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return user;
}

export function isSelfOrAdmin(
  user: UserRecord | null,
  targetUserId: number
): boolean {
  if (!user) return false;
  return user.id === targetUserId || user.role === "admin";
}

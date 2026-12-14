import { NextResponse } from "next/server";
import { getDb, UserRecord } from "@/lib/db";
import {
  createSessionToken,
  getSessionCookieOptions,
  hashPassword,
  SELF_USER_COLUMNS,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  sanitizeText,
} from "@/lib/security";

const AVATAR_COLORS = [
  "#81b64c",
  "#f59e0b",
  "#3b82f6",
  "#ef4444",
  "#a855f7",
  "#14b8a6",
  "#ec4899",
];

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit("auth-register", ip, 10, 10 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const body = (await req.json()) as {
      username?: string;
      password?: string;
      displayName?: string;
      country?: string;
    };

    const username = sanitizeText(body.username, 20);
    const password = typeof body.password === "string" ? body.password : "";
    const displayName = sanitizeText(body.displayName || username, 30);
    const rawCountry = sanitizeText(body.country || "US", 2).toUpperCase();
    const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "US";

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      return NextResponse.json(
        { error: "Username must be 3-20 characters (letters, numbers, underscore)." },
        { status: 400 }
      );
    }

    if (password.length < 8 || password.length > 128) {
      return NextResponse.json(
        { error: "Password must be between 8 and 128 characters." },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get(username);
    if (existing) {
      return NextResponse.json(
        { error: "That username is already taken." },
        { status: 409 }
      );
    }

    const avatarColor =
      AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const passwordHash = hashPassword(password);

    const res = db
      .prepare(
        `INSERT INTO users (
          username, password_hash, display_name, avatar_color, country,
          rapid_rating, blitz_rating, bullet_rating, puzzle_rating
        ) VALUES (?, ?, ?, ?, ?, 300, 300, 300, 300)`
      )
      .run(username, passwordHash, displayName || username, avatarColor, country);

    const userId = Number(res.lastInsertRowid);
    const user = db
      .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE id = ?`)
      .get(userId) as unknown as UserRecord;

    const token = createSessionToken(user.id, user.username);
    const response = NextResponse.json({ user }, { status: 201 });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      getSessionCookieOptions(req, 60 * 60 * 24 * 30)
    );
    return response;
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json(
      { error: "Failed to register account." },
      { status: 500 }
    );
  }
}

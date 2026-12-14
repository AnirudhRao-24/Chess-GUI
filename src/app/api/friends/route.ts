import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { FriendRecord, getDb } from "@/lib/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  sanitizeText,
} from "@/lib/security";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ friends: [], authenticated: false });
  }

  const db = getDb();
  const friends = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_color, u.avatar_url, u.country,
              u.rapid_rating, u.blitz_rating, u.bullet_rating, f.created_at
       FROM friends f
       JOIN users u ON u.id = f.friend_user_id
       WHERE f.user_id = ?
       ORDER BY u.display_name ASC`
    )
    .all(user.id) as unknown as FriendRecord[];

  return NextResponse.json({ friends, authenticated: true });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to add friends." },
      { status: 401 }
    );
  }

  const rl = checkRateLimit("friends-add", `u-${user.id}:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const body = (await req.json()) as { username?: string };
    const username = sanitizeText(body.username, 30);
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
      return NextResponse.json({ error: "Valid username required." }, { status: 400 });
    }

    const db = getDb();
    const target = db
      .prepare("SELECT id, username, display_name FROM users WHERE username = ?")
      .get(username) as { id: number; username: string; display_name: string } | undefined;

    if (!target) {
      return NextResponse.json({ error: "Player not found." }, { status: 404 });
    }
    if (target.id === user.id) {
      return NextResponse.json(
        { error: "You cannot add yourself as a friend." },
        { status: 400 }
      );
    }

    db.prepare(
      `INSERT OR IGNORE INTO friends (user_id, friend_user_id) VALUES (?, ?)`
    ).run(user.id, target.id);

    return NextResponse.json({ ok: true, added: target }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to add friend." }, { status: 500 });
  }
}

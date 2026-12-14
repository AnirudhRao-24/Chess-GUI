import { NextResponse } from "next/server";
import { SAFE_PUBLIC_USER_COLUMNS } from "@/lib/auth";
import { GameRecord, getDb, UserRecord } from "@/lib/db";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/security";

export async function GET(
  req: Request,
  context: { params: Promise<{ username: string }> }
) {
  const rl = checkRateLimit("users-lookup", getClientIp(req), 60, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  const { username } = await context.params;
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }

  const db = getDb();
  const user = db
    .prepare(`SELECT ${SAFE_PUBLIC_USER_COLUMNS} FROM users WHERE username = ?`)
    .get(username) as unknown as UserRecord | undefined;

  if (!user) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }

  const games = db
    .prepare(
      `SELECT * FROM games
       WHERE white_user_id = ? OR black_user_id = ?
       ORDER BY id DESC LIMIT 20`
    )
    .all(user.id, user.id) as unknown as GameRecord[];

  return NextResponse.json({ user, games });
}

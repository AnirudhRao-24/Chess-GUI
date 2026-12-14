import { NextResponse } from "next/server";
import { SAFE_PUBLIC_USER_COLUMNS } from "@/lib/auth";
import { getDb, UserRecord } from "@/lib/db";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/security";

const SORT_MAP: Record<string, string> = {
  rapid: "rapid_rating",
  blitz: "blitz_rating",
  bullet: "bullet_rating",
  puzzles: "puzzle_rating",
  rush: "puzzle_rush_best",
};

export async function GET(req: Request) {
  const rl = checkRateLimit("leaderboard", getClientIp(req), 60, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category") || "rapid";
  const orderCol = SORT_MAP[category] || "rapid_rating";

  const db = getDb();
  const players = db
    .prepare(
      `SELECT ${SAFE_PUBLIC_USER_COLUMNS} FROM users
       ORDER BY ${orderCol} DESC, wins DESC
       LIMIT 50`
    )
    .all() as unknown as UserRecord[];

  return NextResponse.json({ category, players });
}

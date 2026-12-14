import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { GameRecord, getDb } from "@/lib/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  sanitizeText,
} from "@/lib/security";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid game id" }, { status: 400 });
  }

  const db = getDb();
  const game = db
    .prepare("SELECT * FROM games WHERE id = ?")
    .get(numericId) as unknown as GameRecord | undefined;

  if (!game) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  return NextResponse.json({ game });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const rl = checkRateLimit("games-patch-review", getClientIp(req), 40, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid game id" }, { status: 400 });
  }

  try {
    const db = getDb();
    const existing = db
      .prepare("SELECT id, white_user_id, black_user_id FROM games WHERE id = ?")
      .get(numericId) as
      | { id: number; white_user_id: number | null; black_user_id: number | null }
      | undefined;

    if (!existing) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }

    const currentUser = await getCurrentUser();
    const isUserGame =
      existing.white_user_id !== null || existing.black_user_id !== null;
    if (isUserGame) {
      if (!currentUser) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const isParticipant =
        currentUser.id === existing.white_user_id ||
        currentUser.id === existing.black_user_id ||
        currentUser.role === "admin";
      if (!isParticipant) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const body = (await req.json()) as {
      accuracyWhite?: number | null;
      accuracyBlack?: number | null;
      openingAccWhite?: number | null;
      openingAccBlack?: number | null;
      middlegameAccWhite?: number | null;
      middlegameAccBlack?: number | null;
      endgameAccWhite?: number | null;
      endgameAccBlack?: number | null;
      countsW?: Record<string, number>;
      countsB?: Record<string, number>;
      brilliantMoves?: Array<{
        ply: number;
        moveNumber: number;
        color: "w" | "b";
        san: string;
        quality: string;
      }>;
    };

    const numOrNull = (val: unknown) =>
      typeof val === "number" && Number.isFinite(val)
        ? Math.max(0, Math.min(100, Number(val.toFixed(1))))
        : null;
    const intOrNull = (val: unknown) =>
      typeof val === "number" && Number.isFinite(val)
        ? Math.max(0, Math.min(500, Math.floor(val)))
        : null;

    const wAcc = numOrNull(body.accuracyWhite);
    const bAcc = numOrNull(body.accuracyBlack);

    if (wAcc === null && bAcc === null) {
      return NextResponse.json(
        { error: "No accuracy values provided" },
        { status: 400 }
      );
    }

    let safeBrilliantJson: string | null = null;
    if (Array.isArray(body.brilliantMoves)) {
      const sanitizedList = body.brilliantMoves
        .slice(0, 200)
        .filter((item) => item && typeof item === "object")
        .map((item) => ({
          ply: intOrNull(item.ply) ?? 0,
          moveNumber: intOrNull(item.moveNumber) ?? 1,
          color: item.color === "b" ? "b" : "w",
          san: sanitizeText(item.san, 12),
          quality: item.quality === "Brilliant" ? "Brilliant" : "Great",
        }));
      safeBrilliantJson = JSON.stringify(sanitizedList);
    }

    db.prepare(
      `UPDATE games
       SET accuracy_white = COALESCE(?, accuracy_white),
           accuracy_black = COALESCE(?, accuracy_black),
           opening_acc_white = COALESCE(?, opening_acc_white),
           opening_acc_black = COALESCE(?, opening_acc_black),
           middlegame_acc_white = COALESCE(?, middlegame_acc_white),
           middlegame_acc_black = COALESCE(?, middlegame_acc_black),
           endgame_acc_white = COALESCE(?, endgame_acc_white),
           endgame_acc_black = COALESCE(?, endgame_acc_black),
           brilliant_white = COALESCE(?, brilliant_white),
           brilliant_black = COALESCE(?, brilliant_black),
           great_white = COALESCE(?, great_white),
           great_black = COALESCE(?, great_black),
           best_white = COALESCE(?, best_white),
           best_black = COALESCE(?, best_black),
           inaccuracy_white = COALESCE(?, inaccuracy_white),
           inaccuracy_black = COALESCE(?, inaccuracy_black),
           mistake_white = COALESCE(?, mistake_white),
           mistake_black = COALESCE(?, mistake_black),
           blunder_white = COALESCE(?, blunder_white),
           blunder_black = COALESCE(?, blunder_black),
           miss_white = COALESCE(?, miss_white),
           miss_black = COALESCE(?, miss_black),
           brilliant_moves_json = COALESCE(?, brilliant_moves_json)
       WHERE id = ?`
    ).run(
      wAcc,
      bAcc,
      numOrNull(body.openingAccWhite),
      numOrNull(body.openingAccBlack),
      numOrNull(body.middlegameAccWhite),
      numOrNull(body.middlegameAccBlack),
      numOrNull(body.endgameAccWhite),
      numOrNull(body.endgameAccBlack),
      intOrNull(body.countsW?.Brilliant),
      intOrNull(body.countsB?.Brilliant),
      intOrNull(body.countsW?.Great),
      intOrNull(body.countsB?.Great),
      intOrNull(body.countsW?.Best),
      intOrNull(body.countsB?.Best),
      intOrNull(body.countsW?.Inaccuracy),
      intOrNull(body.countsB?.Inaccuracy),
      intOrNull(body.countsW?.Mistake),
      intOrNull(body.countsB?.Mistake),
      intOrNull(body.countsW?.Blunder),
      intOrNull(body.countsB?.Blunder),
      intOrNull(body.countsW?.Miss),
      intOrNull(body.countsB?.Miss),
      safeBrilliantJson,
      numericId
    );

    const updated = db
      .prepare("SELECT * FROM games WHERE id = ?")
      .get(numericId) as unknown as GameRecord;

    return NextResponse.json({ game: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update game" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { pickBotMoveWithServerStockfish } from "@/lib/stockfish-server";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  validateFenSafe,
} from "@/lib/security";

export async function POST(req: NextRequest) {
  const rl = checkRateLimit("api-bot-move", getClientIp(req), 60, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const body = (await req.json()) as {
      fen?: string;
      rating?: number;
      blunderRate?: number;
    };

    const fenCheck = validateFenSafe(body.fen);
    if (!fenCheck.ok) {
      return NextResponse.json({ error: fenCheck.error }, { status: 400 });
    }

    const rating = Number.isFinite(body.rating)
      ? Math.max(250, Math.min(3200, Math.round(Number(body.rating))))
      : 1500;
    const blunderRate = Number.isFinite(body.blunderRate)
      ? Math.max(0, Math.min(0.85, Number(body.blunderRate)))
      : 0;

    const move = await pickBotMoveWithServerStockfish(fenCheck.fen, rating, blunderRate);
    return NextResponse.json(move);
  } catch (err) {
    console.error("POST /api/bot-move error:", err);
    return NextResponse.json(
      { error: "Failed to compute engine move" },
      { status: 500 }
    );
  }
}

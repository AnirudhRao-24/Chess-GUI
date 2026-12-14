import { NextRequest, NextResponse } from "next/server";
import { evaluateFenWithServerStockfish } from "@/lib/stockfish-server";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  validateFenSafe,
} from "@/lib/security";

export async function POST(req: NextRequest) {
  const rl = checkRateLimit("api-analyze", getClientIp(req), 90, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const body = (await req.json()) as {
      fen?: string;
      depth?: number;
      multiPv?: number;
    };

    const fenCheck = validateFenSafe(body.fen);
    if (!fenCheck.ok) {
      return NextResponse.json({ error: fenCheck.error }, { status: 400 });
    }

    const depth = Number.isFinite(body.depth)
      ? Math.max(4, Math.min(18, Math.round(Number(body.depth))))
      : 14;
    const multiPv = Number.isFinite(body.multiPv)
      ? Math.max(1, Math.min(4, Math.round(Number(body.multiPv))))
      : 2;

    const result = await evaluateFenWithServerStockfish(fenCheck.fen, depth, multiPv);
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/analyze error:", err);
    return NextResponse.json(
      { error: "Failed to evaluate position" },
      { status: 500 }
    );
  }
}

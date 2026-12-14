import { NextRequest, NextResponse } from "next/server";
import { detectOpening } from "@/lib/openings";
import {
  buildRichGameSummaryFromEvals,
  parseMovesForReview,
} from "@/lib/review-math";
import { evaluateFensBatchServer } from "@/lib/stockfish-server";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  validateFenSafe,
} from "@/lib/security";

async function evaluateGameAdaptive(
  fens: string[],
  history: ReturnType<typeof parseMovesForReview>["history"],
  depth: number,
  onProgress?: (done: number, total: number) => void
) {
  const totalMoves = history.length;
  const sans = history.map((h) => h.san);
  const opening = detectOpening(sans);
  const bookEndPly = Math.min(14, opening.matchedPlies);

  // Pass 1: Evaluate all positions with MultiPV 1 for maximum search depth and best-move accuracy
  const evals = await evaluateFensBatchServer(fens, depth, 1, (done, batchTotal) => {
    const mapped = Math.min(
      totalMoves,
      Math.round((done / Math.max(1, batchTotal)) * totalMoves)
    );
    onProgress?.(mapped, totalMoves);
  });

  // Pass 2: For non-book moves matching the engine's top move, fetch MultiPV 2 to detect "Great (!)"
  const multiPvIndices: number[] = [];
  for (let i = bookEndPly; i < totalMoves; i++) {
    const played = history[i];
    const uci = `${played.from}${played.to}${played.promotion ?? ""}`;
    const e = evals[i];
    if (e && (e.bestUci === uci || e.bestSan === played.san)) {
      multiPvIndices.push(i);
    }
  }

  if (multiPvIndices.length > 0) {
    const subFens = multiPvIndices.map((idx) => fens[idx]);
    const subEvals = await evaluateFensBatchServer(
      subFens,
      Math.max(12, depth - 1),
      2
    );
    multiPvIndices.forEach((origIdx, k) => {
      if (subEvals[k]) {
        evals[origIdx] = {
          ...evals[origIdx],
          secondBestEvalCp: subEvals[k].secondBestEvalCp,
          secondBestMateIn: subEvals[k].secondBestMateIn,
          secondBestSan: subEvals[k].secondBestSan,
        };
      }
    });
  }

  return evals;
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit("api-review", getClientIp(req), 10, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const body = (await req.json()) as {
      pgnOrSans?: string | string[];
      depth?: number;
      startFen?: string;
      whiteRating?: number | null;
      blackRating?: number | null;
      stream?: boolean;
    };

    if (!body.pgnOrSans) {
      return NextResponse.json(
        { error: "pgnOrSans is required" },
        { status: 400 }
      );
    }

    if (typeof body.pgnOrSans === "string" && body.pgnOrSans.length > 32_768) {
      return NextResponse.json(
        { error: "PGN input exceeds maximum allowed size" },
        { status: 413 }
      );
    }
    if (Array.isArray(body.pgnOrSans) && body.pgnOrSans.length > 400) {
      return NextResponse.json(
        { error: "Move list exceeds maximum allowed length (400 plies)" },
        { status: 413 }
      );
    }

    let safeStartFen: string | undefined;
    if (body.startFen) {
      const fenCheck = validateFenSafe(body.startFen);
      if (!fenCheck.ok) {
        return NextResponse.json({ error: fenCheck.error }, { status: 400 });
      }
      safeStartFen = fenCheck.fen;
    }

    const depth = Math.max(
      8,
      Math.min(20, Number.isFinite(body.depth) ? Number(body.depth) : 16)
    );
    const { fens, history } = parseMovesForReview(body.pgnOrSans, safeStartFen);
    if (history.length > 400) {
      return NextResponse.json(
        { error: "Game exceeds maximum review length of 400 plies" },
        { status: 413 }
      );
    }

    if (body.stream) {
      const encoder = new TextEncoder();
      const readable = new ReadableStream({
        async start(controller) {
          const send = (obj: unknown) => {
            controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
          };

          try {
            const evals = await evaluateGameAdaptive(
              fens,
              history,
              depth,
              (done, batchTotal) => {
                send({ type: "progress", done, total: batchTotal });
              }
            );

            const summary = buildRichGameSummaryFromEvals({
              fens,
              history,
              evals,
              depth,
              whiteRating: body.whiteRating,
              blackRating: body.blackRating,
              engineLabel: "Game Review",
            });

            send({ type: "result", summary });
            controller.close();
          } catch (err) {
            console.error("Review stream error:", err);
            send({
              type: "error",
              error: "Review failed",
            });
            controller.close();
          }
        },
      });

      return new Response(readable, {
        headers: {
          "Content-Type": "application/x-ndjson",
          "Cache-Control": "no-store",
        },
      });
    }

    const evals = await evaluateGameAdaptive(fens, history, depth);
    const summary = buildRichGameSummaryFromEvals({
      fens,
      history,
      evals,
      depth,
      whiteRating: body.whiteRating,
      blackRating: body.blackRating,
      engineLabel: "Game Review",
    });

    return NextResponse.json({ summary });
  } catch (err) {
    console.error("POST /api/review error:", err);
    return NextResponse.json(
      { error: "Failed to review game" },
      { status: 500 }
    );
  }
}

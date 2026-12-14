import { findBestMoveAnirudhV1 } from "../lib/anirudh-chess-v1";
import { analyzeGamePgn, findBestMove } from "../lib/engine";

type WorkerRequest =
  | {
      id: string;
      type: "bestMove";
      fen: string;
      engine?: "default" | "anirudh-v1";
      depth?: number;
      quiescence?: boolean;
      blunderRate?: number;
    }
  | {
      id: string;
      type: "analyzeGame";
      pgn: string;
      depth?: number;
    };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;

  if (req.type === "bestMove") {
    if (req.engine === "anirudh-v1") {
      const v1 = findBestMoveAnirudhV1(req.fen, {
        maxDepth: req.depth ?? 7,
        softLimitMs: 550,
        hardLimitMs: 1400,
      });
      self.postMessage({
        id: req.id,
        type: "bestMoveResult",
        result: v1
          ? {
              from: v1.from,
              to: v1.to,
              promotion: v1.promotion,
              san: v1.san,
              evalCp: v1.evalCp,
              depth: v1.depth,
              nodes: v1.nodes,
            }
          : null,
      });
      return;
    }

    const result = findBestMove(req.fen, {
      depth: req.depth,
      quiescence: req.quiescence,
      blunderRate: req.blunderRate,
    });
    self.postMessage({ id: req.id, type: "bestMoveResult", result });
    return;
  }

  if (req.type === "analyzeGame") {
    const summary = analyzeGamePgn(req.pgn, req.depth ?? 2, (current, total) => {
      self.postMessage({
        id: req.id,
        type: "analyzeProgress",
        current,
        total,
      });
    });
    self.postMessage({ id: req.id, type: "analyzeResult", summary });
  }
};

import { findBestMoveAnirudhV1 } from "../lib/anirudh-chess-v1";
import { findBestMoveAnirudhV2 } from "../lib/anirudh-chess-v2";
import { findBestMoveAnirudhV3 } from "../lib/anirudh-chess-v3";
import { isAnirudhV3NnueLoaded, loadAnirudhV3Nnue } from "../lib/anirudh-chess-v3-nnue";
import { analyzeGamePgn, findBestMove } from "../lib/engine";

type WorkerRequest =
  | {
      id: string;
      type: "bestMove";
      fen: string;
      engine?: "default" | "anirudh-v1" | "anirudh-v2" | "anirudh-v3";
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

let v3NnueLoadPromise: Promise<boolean> | null = null;

function ensureAnirudhV3NnueLoaded(): Promise<boolean> {
  if (isAnirudhV3NnueLoaded()) return Promise.resolve(true);
  if (!v3NnueLoadPromise) {
    v3NnueLoadPromise = fetch("/engines/chess_v3.nnue")
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => (buf ? loadAnirudhV3Nnue(buf) : false))
      .catch(() => false);
  }
  return v3NnueLoadPromise;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;

  if (req.type === "bestMove") {
    if (req.engine === "anirudh-v1" || req.engine === "anirudh-v2" || req.engine === "anirudh-v3") {
      let res:
        | {
            from: string;
            to: string;
            promotion?: string;
            san: string;
            evalCp: number;
            depth: number;
            nodes: number;
          }
        | null = null;

      if (req.engine === "anirudh-v1") {
        res = findBestMoveAnirudhV1(req.fen, {
          maxDepth: req.depth ?? 7,
          softLimitMs: 550,
          hardLimitMs: 1400,
        });
      } else if (req.engine === "anirudh-v2") {
        res = findBestMoveAnirudhV2(req.fen, {
          maxDepth: req.depth ?? 18,
          softLimitMs: 650,
          hardLimitMs: 1550,
        });
      } else {
        await ensureAnirudhV3NnueLoaded();
        res = findBestMoveAnirudhV3(req.fen, {
          maxDepth: req.depth ?? 20,
          softLimitMs: 800,
          hardLimitMs: 1900,
        });
      }

      self.postMessage({
        id: req.id,
        type: "bestMoveResult",
        result: res
          ? {
              from: res.from,
              to: res.to,
              promotion: res.promotion,
              san: res.san,
              evalCp: res.evalCp,
              depth: res.depth,
              nodes: res.nodes,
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

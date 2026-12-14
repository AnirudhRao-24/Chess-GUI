import { analyzeGamePgn, findBestMove } from "../lib/engine";

type WorkerRequest =
  | {
      id: string;
      type: "bestMove";
      fen: string;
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

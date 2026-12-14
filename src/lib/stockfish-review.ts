import {
  buildRichGameSummaryFromEvals,
  cpToWinPct,
  estimateGameRating,
  evalFromWhiteToWinPct,
  parseMovesForReview,
  parseUciInfoLine,
  PhaseSummary,
  PositionEvalResult,
  RichAnalyzedMove,
  RichGameSummary,
  RichQuality,
  terminalEvalForFen,
  uciLineToSan,
} from "@/lib/review-math";
import { Chess } from "chess.js";

export type {
  PhaseSummary,
  PositionEvalResult,
  RichAnalyzedMove,
  RichGameSummary,
  RichQuality,
};
export { cpToWinPct, estimateGameRating, evalFromWhiteToWinPct };

/**
 * Client-side interface to Game Review & Live Analysis.
 * Routes through server-side Stockfish 19 Full NNUE (`/api/analyze` & `/api/review`),
 * with local Stockfish WASM worker fallback if offline or unavailable.
 */
export class StockfishWasmClient {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private activeCancelToken = 0;
  private activeAbortController: AbortController | null = null;
  private evalCache = new Map<string, PositionEvalResult>();

  private ensureWorker(): Promise<void> {
    if (this.ready && this.worker) return Promise.resolve();
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve, reject) => {
      if (typeof window === "undefined" || typeof Worker === "undefined") {
        reject(new Error("Web Workers unavailable"));
        return;
      }
      const worker = new Worker("/stockfish/stockfish-19-lite-single.js");
      this.worker = worker;
      let uciOk = false;
      const timeout = setTimeout(() => {
        reject(new Error("Stockfish WASM init timeout"));
      }, 15000);

      const handleInitMsg = (e: MessageEvent) => {
        const line = String(e.data ?? "").trim();
        if (line === "uciok") {
          uciOk = true;
          worker.postMessage("setoption name MultiPV value 2");
          worker.postMessage("isready");
        } else if (line === "readyok" && uciOk) {
          clearTimeout(timeout);
          worker.removeEventListener("message", handleInitMsg);
          this.ready = true;
          resolve();
        }
      };

      worker.addEventListener("message", handleInitMsg);
      worker.addEventListener("error", (err) => {
        clearTimeout(timeout);
        this.worker = null;
        this.ready = false;
        this.initPromise = null;
        reject(err);
      });

      worker.postMessage("uci");
    });

    return this.initPromise;
  }

  public stopSearch(): void {
    this.activeCancelToken++;
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    if (this.worker && this.ready) {
      this.worker.postMessage("stop");
    }
  }

  public terminate(): void {
    this.stopSearch();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
      this.ready = false;
      this.initPromise = null;
    }
  }

  public async evaluatePosition(
    fen: string,
    depth = 14,
    opts?: { multiPv?: number; cancelToken?: number }
  ): Promise<PositionEvalResult> {
    const multiPv = opts?.multiPv ?? 2;
    const cancelToken = opts?.cancelToken ?? this.activeCancelToken;

    const terminal = terminalEvalForFen(fen, depth);
    if (terminal) return terminal;

    const cacheKey = `${fen}|${depth}|${multiPv}`;
    const cached = this.evalCache.get(cacheKey);
    if (cached) return cached;

    try {
      const controller = new AbortController();
      this.activeAbortController = controller;
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fen, depth, multiPv }),
        signal: controller.signal,
      });
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
      if (cancelToken !== this.activeCancelToken) {
        throw new DOMException("Aborted", "AbortError");
      }
      if (res.ok) {
        const data = (await res.json()) as PositionEvalResult;
        this.cacheResult(cacheKey, data);
        return data;
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        throw err;
      }
      // Fall back to browser WASM worker if server endpoint is unreachable
    }

    const task = this.queue.then(() =>
      this.runWorkerEvalInternal(fen, depth, multiPv, cancelToken)
    );
    this.queue = task.catch(() => {});
    const fallbackRes = await task;
    this.cacheResult(cacheKey, fallbackRes);
    return fallbackRes;
  }

  private cacheResult(key: string, val: PositionEvalResult): void {
    if (this.evalCache.size >= 400) {
      const first = this.evalCache.keys().next().value;
      if (first) this.evalCache.delete(first);
    }
    this.evalCache.set(key, val);
  }

  private async runWorkerEvalInternal(
    fen: string,
    depth: number,
    multiPv: number,
    cancelToken?: number
  ): Promise<PositionEvalResult> {
    if (cancelToken !== undefined && cancelToken !== this.activeCancelToken) {
      throw new DOMException("Aborted", "AbortError");
    }

    await this.ensureWorker();
    const worker = this.worker;
    if (!worker) throw new Error("Stockfish worker missing");

    const chess = new Chess();
    chess.load(fen);
    const turn = chess.turn();

    const terminal = terminalEvalForFen(fen, depth);
    if (terminal) return terminal;

    return new Promise<PositionEvalResult>((resolve, reject) => {
      let bestEvalCp = 0;
      let bestMateIn: number | undefined;
      let bestPvUcis: string[] = [];
      let secondEvalCp: number | undefined;
      let secondMateIn: number | undefined;
      let secondPvUcis: string[] = [];
      let bestDepth = 0;
      let settled = false;

      const finish = (bestUci: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.removeEventListener("message", onMessage);

        const pvUcis = bestPvUcis.length > 0 ? bestPvUcis : bestUci ? [bestUci] : [];
        const pvSans = uciLineToSan(fen, pvUcis, 6);
        const secondSan =
          secondPvUcis.length > 0 ? uciLineToSan(fen, [secondPvUcis[0]], 1)[0] : undefined;

        const leadUci = pvUcis[0] ?? bestUci ?? "";
        resolve({
          fen,
          depth: bestDepth || depth,
          evalCp: bestEvalCp,
          mateIn: bestMateIn,
          bestUci: leadUci,
          bestFrom: leadUci.slice(0, 2),
          bestTo: leadUci.slice(2, 4),
          bestSan: pvSans[0] ?? "",
          pvUcis,
          pvSans,
          secondBestEvalCp: secondEvalCp,
          secondBestMateIn: secondMateIn,
          secondBestSan: secondSan,
        });
      };

      const timer = setTimeout(() => {
        worker.postMessage("stop");
        setTimeout(() => {
          if (!settled) finish(bestPvUcis[0] ?? "");
        }, 250);
      }, 15000);

      const onMessage = (e: MessageEvent) => {
        const line = String(e.data ?? "").trim();
        const parsed = parseUciInfoLine(line, turn);
        if (parsed) {
          if (parsed.pvNum === 1) {
            bestDepth = parsed.depth;
            bestEvalCp = parsed.evalWhite;
            bestMateIn = parsed.mateWhite;
            bestPvUcis = parsed.pvMoves;
          } else if (parsed.pvNum === 2) {
            secondEvalCp = parsed.evalWhite;
            secondMateIn = parsed.mateWhite;
            secondPvUcis = parsed.pvMoves;
          }
        } else if (line.startsWith("bestmove ")) {
          const moveToken = line.split(/\s+/)[1] ?? "";
          finish(moveToken === "(none)" ? "" : moveToken);
        }
      };

      worker.addEventListener("message", onMessage);
      try {
        worker.postMessage(`setoption name MultiPV value ${multiPv}`);
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(`go depth ${depth}`);
      } catch (err) {
        clearTimeout(timer);
        worker.removeEventListener("message", onMessage);
        reject(err);
      }
    });
  }
}

/**
 * Full Game Review powered by server-side Stockfish 19 Full NNUE (`/api/review`)
 * with automatic fallback to client WASM Stockfish if needed.
 */
export async function reviewGameWithStockfish(
  client: StockfishWasmClient,
  pgnOrSans: string | string[],
  options?: {
    depth?: number;
    startFen?: string;
    whiteRating?: number | null;
    blackRating?: number | null;
    onProgress?: (done: number, total: number) => void;
    isCancelled?: () => boolean;
  }
): Promise<RichGameSummary> {
  const depth = options?.depth ?? 16;

  // Primary path: Server-side Stockfish 19 Full NNUE with real-time NDJSON progress
  try {
    const controller = new AbortController();
    const cancelPoll =
      typeof window !== "undefined" && options?.isCancelled
        ? window.setInterval(() => {
            if (options.isCancelled?.()) controller.abort();
          }, 150)
        : null;

    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pgnOrSans,
          depth,
          startFen: options?.startFen,
          whiteRating: options?.whiteRating,
          blackRating: options?.blackRating,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finalSummary: RichGameSummary | null = null;

        while (true) {
          if (options?.isCancelled?.()) {
            controller.abort();
            throw new DOMException("Review cancelled", "AbortError");
          }
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline = buffer.indexOf("\n");
          while (newline !== -1) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            if (line) {
              const msg = JSON.parse(line) as
                | { type: "progress"; done: number; total: number }
                | { type: "result"; summary: RichGameSummary }
                | { type: "error"; error: string };
              if (msg.type === "progress") {
                options?.onProgress?.(msg.done, msg.total);
              } else if (msg.type === "result") {
                finalSummary = msg.summary;
              } else if (msg.type === "error") {
                throw new Error(msg.error);
              }
            }
            newline = buffer.indexOf("\n");
          }
        }

        if (finalSummary) return finalSummary;
      }
    } finally {
      if (cancelPoll !== null) window.clearInterval(cancelPoll);
    }
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      throw err;
    }
    // Fall back to local browser WASM evaluation
  }

  // Fallback path: local WASM evaluation
  const { fens, history } = parseMovesForReview(pgnOrSans, options?.startFen);
  const evals: PositionEvalResult[] = [];
  for (let i = 0; i < fens.length; i++) {
    if (options?.isCancelled?.()) {
      throw new DOMException("Review cancelled", "AbortError");
    }
    const res = await client.evaluatePosition(fens[i], depth, { multiPv: 2 });
    evals.push(res);
    if (i > 0) {
      options?.onProgress?.(i, history.length);
    }
  }

  return buildRichGameSummaryFromEvals({
    fens,
    history,
    evals,
    depth,
    whiteRating: options?.whiteRating,
    blackRating: options?.blackRating,
    engineLabel: "Game Review",
  });
}

const REVIEW_CACHE_PREFIX = "chessclone_game_review_v7:";

function makeReviewCacheKeys(
  gameId?: number | string | null,
  sans?: string[]
): string[] {
  const keys: string[] = [];
  if (gameId !== null && gameId !== undefined && String(gameId).trim() !== "") {
    keys.push(`${REVIEW_CACHE_PREFIX}id:${gameId}`);
  }
  if (sans && sans.length > 0) {
    keys.push(`${REVIEW_CACHE_PREFIX}sans:${sans.join(" ")}`);
  }
  return keys;
}

export function getCachedGameReview(
  gameId?: number | string | null,
  sans?: string[]
): RichGameSummary | null {
  if (typeof window === "undefined") return null;
  for (const key of makeReviewCacheKeys(gameId, sans)) {
    try {
      const raw = window.sessionStorage.getItem(key);
      if (raw) {
        return JSON.parse(raw) as RichGameSummary;
      }
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

export function saveCachedGameReview(
  summary: RichGameSummary,
  gameId?: number | string | null,
  sans?: string[]
): void {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(summary);
  for (const key of makeReviewCacheKeys(gameId, sans)) {
    try {
      window.sessionStorage.setItem(key, serialized);
    } catch {
      // ignore quota errors
    }
  }
}

export async function patchGameAccuracy(
  gameId: number,
  summary: RichGameSummary
): Promise<void> {
  try {
    const brilliantMoves = summary.moves
      .filter((m) => m.quality === "Brilliant" || m.quality === "Great")
      .map((m) => ({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        san: m.san,
        quality: m.quality,
      }));
    await fetch(`/api/games/${encodeURIComponent(gameId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accuracyWhite: summary.whiteAccuracy,
        accuracyBlack: summary.blackAccuracy,
        openingAccWhite: summary.phases.w.opening.accuracy,
        openingAccBlack: summary.phases.b.opening.accuracy,
        middlegameAccWhite: summary.phases.w.middlegame.accuracy,
        middlegameAccBlack: summary.phases.b.middlegame.accuracy,
        endgameAccWhite: summary.phases.w.endgame.accuracy,
        endgameAccBlack: summary.phases.b.endgame.accuracy,
        countsW: summary.counts.w,
        countsB: summary.counts.b,
        brilliantMoves,
      }),
    });
  } catch {
    // ignore network errors
  }
}

/**
 * Requests a calibrated move from the server-side Stockfish 19 Full NNUE engine.
 */
export async function requestServerBotMove(
  fen: string,
  rating: number,
  blunderRate = 0
): Promise<{
  uci: string;
  san: string;
  from: string;
  to: string;
  promotion?: string;
  evalCp: number;
} | null> {
  try {
    const res = await fetch("/api/bot-move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fen, rating, blunderRate }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      uci?: string;
      san?: string;
      from?: string;
      to?: string;
      promotion?: string;
      evalCp?: number;
    };
    if (!data.from || !data.to) return null;
    return {
      uci: data.uci || `${data.from}${data.to}${data.promotion ?? ""}`,
      san: data.san || "",
      from: data.from,
      to: data.to,
      promotion: data.promotion,
      evalCp: data.evalCp ?? 0,
    };
  } catch {
    return null;
  }
}

/**
 * Automatically reviews a completed full game (>= 2 plies) using Stockfish 19 Full NNUE,
 * caches the review for instant viewing in /analysis, and persists accuracy to SQLite.
 */
export async function autoReviewFinishedGame(params: {
  sans: string[];
  gameId?: number | null;
  whiteRating?: number | null;
  blackRating?: number | null;
  depth?: number;
  isCancelled?: () => boolean;
}): Promise<RichGameSummary | null> {
  const { sans, gameId, whiteRating, blackRating, depth = 14, isCancelled } = params;
  if (sans.length < 2) return null;

  const existing = getCachedGameReview(gameId, sans);
  if (existing) {
    if (gameId) void patchGameAccuracy(gameId, existing);
    return existing;
  }

  const client = new StockfishWasmClient();
  try {
    const summary = await reviewGameWithStockfish(client, sans, {
      depth,
      whiteRating,
      blackRating,
      isCancelled,
    });
    if (isCancelled?.()) return null;
    saveCachedGameReview(summary, gameId, sans);
    if (gameId) {
      await patchGameAccuracy(gameId, summary);
    }
    return summary;
  } catch {
    return null;
  } finally {
    client.terminate();
  }
}

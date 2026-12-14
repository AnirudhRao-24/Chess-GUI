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
import { detectOpening } from "@/lib/openings";
import { validateFenSafe } from "@/lib/security";
import { saveGameReviewMetrics } from "@/lib/firestore-db";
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
 * 100% Client-Side Full NNUE Stockfish 19 WebAssembly Engine Worker.
 * Runs directly on the user's phone/APK or browser with zero server calls.
 */
export class StockfishWasmClient {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private activeCancelToken = 0;
  private evalCache = new Map<string, PositionEvalResult>();

  private ensureWorker(): Promise<void> {
    if (this.ready && this.worker) return Promise.resolve();
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve, reject) => {
      if (typeof window === "undefined" || typeof Worker === "undefined") {
        reject(new Error("Web Workers unavailable"));
        return;
      }
      const worker = new Worker("/stockfish/stockfish-19-single.js");
      this.worker = worker;
      let uciOk = false;
      const timeout = setTimeout(() => {
        reject(new Error("Stockfish Full NNUE init timeout"));
      }, 30000);

      const handleInitMsg = (e: MessageEvent) => {
        const line = String(e.data ?? "").trim();
        if (line === "uciok") {
          uciOk = true;
          worker.postMessage("setoption name Hash value 32");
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
    if (this.worker && this.ready) {
      this.worker.postMessage("stop");
    }
  }

  public terminate(): void {
    this.activeCancelToken++;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
    this.initPromise = null;
  }

  /**
   * Evaluates a FEN using client-side Stockfish 19 Full NNUE WASM.
   */
  public evaluatePosition(
    rawFen: string,
    depth = 14,
    multiPvOrOpts: number | { multiPv?: number } = 2
  ): Promise<PositionEvalResult> {
    const multiPv =
      typeof multiPvOrOpts === "number"
        ? multiPvOrOpts
        : (multiPvOrOpts?.multiPv ?? 2);
    const fenCheck = validateFenSafe(rawFen);
    if (!fenCheck.ok) {
      return Promise.reject(new Error(fenCheck.error));
    }
    const fen = fenCheck.fen;
    const clampedDepth = Math.max(4, Math.min(20, Math.round(depth)));
    const clampedPv = Math.max(1, Math.min(4, Math.round(multiPv)));

    const terminal = terminalEvalForFen(fen, clampedDepth);
    if (terminal) return Promise.resolve(terminal);

    const cacheKey = `${fen}|d=${clampedDepth}|pv=${clampedPv}`;
    const cached = this.evalCache.get(cacheKey);
    if (cached) return Promise.resolve(cached);

    const task = this.queue.then(async (): Promise<PositionEvalResult> => {
      const again = this.evalCache.get(cacheKey);
      if (again) return again;

      await this.ensureWorker();
      const worker = this.worker!;
      const board = new Chess(fen);
      const turn = board.turn();
      const myToken = this.activeCancelToken;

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
          worker.removeEventListener("message", onMsg);

          const pvUcis = bestPvUcis.length > 0 ? bestPvUcis : bestUci ? [bestUci] : [];
          const pvSans = uciLineToSan(fen, pvUcis, 6);
          const secondSan =
            secondPvUcis.length > 0 ? uciLineToSan(fen, [secondPvUcis[0]], 1)[0] : undefined;
          const leadUci = pvUcis[0] ?? bestUci ?? "";

          const result: PositionEvalResult = {
            fen,
            depth: bestDepth || clampedDepth,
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
          };

          if (this.evalCache.size >= 3000) {
            const firstKey = this.evalCache.keys().next().value;
            if (firstKey) this.evalCache.delete(firstKey);
          }
          this.evalCache.set(cacheKey, result);
          resolve(result);
        };

        const timer = setTimeout(() => {
          worker.postMessage("stop");
          setTimeout(() => {
            if (!settled) finish(bestPvUcis[0] ?? "");
          }, 250);
        }, 12000);

        const onMsg = (e: MessageEvent) => {
          if (this.activeCancelToken !== myToken) {
            worker.postMessage("stop");
            settled = true;
            clearTimeout(timer);
            worker.removeEventListener("message", onMsg);
            reject(new DOMException("Search cancelled", "AbortError"));
            return;
          }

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
            return;
          }

          if (line.startsWith("bestmove ")) {
            const token = line.split(/\s+/)[1] ?? "";
            finish(token === "(none)" ? "" : token);
          }
        };

        worker.addEventListener("message", onMsg);
        worker.postMessage("setoption name UCI_LimitStrength value false");
        worker.postMessage("setoption name Skill Level value 20");
        worker.postMessage(`setoption name MultiPV value ${clampedPv}`);
        worker.postMessage(`position fen ${fen}`);
        const moveCapMs =
          clampedPv === 1
            ? clampedDepth >= 16
              ? 1400
              : clampedDepth >= 14
                ? 950
                : 600
            : clampedDepth >= 16
              ? 1600
              : clampedDepth >= 14
                ? 1100
                : 700;
        worker.postMessage(`go depth ${clampedDepth} movetime ${moveCapMs}`);
      });
    });

    this.queue = task.catch(() => {});
    return task;
  }

  /**
   * Selects a calibrated bot/coach move using client-side Stockfish 19 Full NNUE.
   */
  public pickBotMove(
    rawFen: string,
    rating = 1500,
    blunderRate = 0
  ): Promise<{
    uci: string;
    san: string;
    from: string;
    to: string;
    promotion?: string;
    evalCp: number;
  }> {
    const fenCheck = validateFenSafe(rawFen);
    if (!fenCheck.ok) {
      return Promise.reject(new Error(fenCheck.error));
    }
    const fen = fenCheck.fen;
    const chess = new Chess(fen);
    const legalMoves = chess.moves({ verbose: true });
    if (legalMoves.length === 0) {
      return Promise.resolve({ uci: "", san: "", from: "", to: "", evalCp: 0 });
    }

    if (blunderRate > 0 && Math.random() < Math.min(0.85, blunderRate)) {
      return this.evaluatePosition(fen, 8, 2).then((evalRes) => {
        const turn = chess.turn();
        const nonBest = legalMoves.filter(
          (m) => `${m.from}${m.to}${m.promotion ?? ""}` !== evalRes.bestUci
        );
        const pick =
          nonBest.length > 0
            ? nonBest[Math.floor(Math.random() * nonBest.length)]
            : legalMoves[0];
        return {
          uci: `${pick.from}${pick.to}${pick.promotion ?? ""}`,
          san: pick.san,
          from: pick.from,
          to: pick.to,
          promotion: pick.promotion,
          evalCp: turn === "w" ? evalRes.evalCp : -evalRes.evalCp,
        };
      });
    }

    const clampedElo = Math.max(1320, Math.min(3190, Math.round(rating)));
    const useUciElo = rating >= 1320;
    const skillLevel = useUciElo
      ? 20
      : Math.max(0, Math.min(8, Math.round(((rating - 250) / 1070) * 8)));
    const moveTimeMs = rating >= 2400 ? 320 : rating >= 1600 ? 220 : 140;

    const task = this.queue.then(async () => {
      await this.ensureWorker();
      const worker = this.worker!;
      const turn = chess.turn();

      return new Promise<{
        uci: string;
        san: string;
        from: string;
        to: string;
        promotion?: string;
        evalCp: number;
      }>((resolve) => {
        let evalCp = 0;
        let settled = false;

        const finish = (uci: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          worker.removeEventListener("message", onMsg);
          const match =
            legalMoves.find((m) => `${m.from}${m.to}${m.promotion ?? ""}` === uci) ??
            legalMoves[0];
          resolve({
            uci: `${match.from}${match.to}${match.promotion ?? ""}`,
            san: match.san,
            from: match.from,
            to: match.to,
            promotion: match.promotion,
            evalCp,
          });
        };

        const timer = setTimeout(() => {
          worker.postMessage("stop");
          setTimeout(() => {
            if (!settled) finish("");
          }, 200);
        }, 6000);

        const onMsg = (e: MessageEvent) => {
          const line = String(e.data ?? "").trim();
          const parsed = parseUciInfoLine(line, turn);
          if (parsed && parsed.pvNum === 1) {
            evalCp = parsed.evalWhite;
            return;
          }
          if (line.startsWith("bestmove ")) {
            const token = line.split(/\s+/)[1] ?? "";
            finish(token === "(none)" ? "" : token);
          }
        };

        worker.addEventListener("message", onMsg);
        worker.postMessage("setoption name MultiPV value 1");
        if (useUciElo) {
          worker.postMessage("setoption name UCI_LimitStrength value true");
          worker.postMessage(`setoption name UCI_Elo value ${clampedElo}`);
          worker.postMessage("setoption name Skill Level value 20");
        } else {
          worker.postMessage("setoption name UCI_LimitStrength value false");
          worker.postMessage(`setoption name Skill Level value ${skillLevel}`);
        }
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(`go movetime ${moveTimeMs}`);
      });
    });

    this.queue = task.catch(() => {});
    return task;
  }
}

let sharedBotClient: StockfishWasmClient | null = null;

function getSharedBotClient(): StockfishWasmClient {
  if (!sharedBotClient) {
    sharedBotClient = new StockfishWasmClient();
  }
  return sharedBotClient;
}

/**
 * Full Game Review powered 100% client-side by Stockfish 19 Full NNUE WASM.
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
  const depth = Math.max(8, Math.min(18, options?.depth ?? 15));
  const { fens, history } = parseMovesForReview(pgnOrSans, options?.startFen);
  const totalMoves = history.length;
  const evals: PositionEvalResult[] = new Array(fens.length);

  // Deduplicate repeated FENs while preserving progress updates
  const cache = new Map<string, PositionEvalResult>();
  for (let i = 0; i < fens.length; i++) {
    if (options?.isCancelled?.()) {
      throw new DOMException("Review cancelled", "AbortError");
    }
    const existing = cache.get(fens[i]);
    if (existing) {
      evals[i] = existing;
    } else {
      const res = await client.evaluatePosition(fens[i], depth, 1);
      cache.set(fens[i], res);
      evals[i] = res;
    }
    options?.onProgress?.(Math.min(totalMoves, i + 1), totalMoves);
  }

  // Pass 2: MultiPV 2 on non-book positions where top engine move was played (to spot "Great (!)")
  const opening = detectOpening(history.map((h) => h.san));
  const bookEndPly = Math.min(14, opening.matchedPlies);
  for (let i = bookEndPly; i < totalMoves; i++) {
    if (options?.isCancelled?.()) {
      throw new DOMException("Review cancelled", "AbortError");
    }
    const played = history[i];
    const uci = `${played.from}${played.to}${played.promotion ?? ""}`;
    const e = evals[i];
    if (e && (e.bestUci === uci || e.bestSan === played.san)) {
      const sub = await client.evaluatePosition(fens[i], Math.max(12, depth - 1), 2);
      evals[i] = {
        ...e,
        secondBestEvalCp: sub.secondBestEvalCp,
        secondBestMateIn: sub.secondBestMateIn,
        secondBestSan: sub.secondBestSan,
      };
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

function reviewCacheKey(
  gameId?: string | number | null,
  sans?: string[]
): string | null {
  if (gameId) return `cc_review_v4_game_${gameId}`;
  if (sans && sans.length > 0) {
    const joined = sans.join(" ");
    let hash = 0;
    for (let i = 0; i < joined.length; i++) {
      hash = (hash * 31 + joined.charCodeAt(i)) | 0;
    }
    return `cc_review_v4_sans_${sans.length}_${hash}`;
  }
  return null;
}

export function getCachedGameReview(
  gameId?: string | number | null,
  sans?: string[]
): RichGameSummary | null {
  if (typeof window === "undefined") return null;
  const key = reviewCacheKey(gameId, sans);
  if (!key) return null;
  try {
    const raw = window.sessionStorage.getItem(key) || window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RichGameSummary;
    if (parsed && Array.isArray(parsed.moves) && parsed.moves.length > 0) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveCachedGameReview(
  summary: RichGameSummary,
  gameId?: string | number | null,
  sans?: string[]
): void {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(summary);
  const keys = [reviewCacheKey(gameId, undefined), reviewCacheKey(null, sans)].filter(
    (k): k is string => Boolean(k)
  );
  for (const key of keys) {
    try {
      window.localStorage.setItem(key, serialized);
    } catch {
      try {
        window.sessionStorage.setItem(key, serialized);
      } catch {
        // ignore quota errors
      }
    }
  }
}

export async function patchGameAccuracy(
  gameId: string,
  summary: RichGameSummary
): Promise<void> {
  await saveGameReviewMetrics(gameId, summary);
}

/**
 * Evaluates a position for in-game hints using the shared client-side Full NNUE engine.
 */
export async function evaluateHintPosition(
  fen: string,
  depth = 12
): Promise<PositionEvalResult | null> {
  try {
    return await getSharedBotClient().evaluatePosition(fen, depth, 1);
  } catch {
    return null;
  }
}

/**
 * Requests a calibrated move from the client-side Stockfish 19 Full NNUE WASM engine.
 */
export async function requestClientBotMove(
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
    return await getSharedBotClient().pickBotMove(fen, rating, blunderRate);
  } catch {
    return null;
  }
}

/**
 * Automatically reviews a completed full game (>= 2 plies) using client-side
 * Stockfish 19 Full NNUE, caches the review, and persists accuracy to Firestore/local storage.
 */
export async function autoReviewFinishedGame(params: {
  sans: string[];
  gameId?: string | null;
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

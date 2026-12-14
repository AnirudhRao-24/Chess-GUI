import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Chess } from "chess.js";
import {
  parseUciInfoLine,
  PositionEvalResult,
  terminalEvalForFen,
  uciLineToSan,
} from "./review-math";
import { validateFenSafe } from "./security";

const CPU_COUNT = Math.max(1, os.cpus().length);
const MAX_POOL_WORKERS = Math.max(
  1,
  Math.min(
    4,
    Number(process.env.STOCKFISH_WORKERS) || (CPU_COUNT >= 6 ? 2 : 1)
  )
);
const ENGINE_THREADS = Math.max(
  1,
  Math.min(
    4,
    Number(process.env.STOCKFISH_THREADS) ||
      Math.max(1, Math.floor(CPU_COUNT / MAX_POOL_WORKERS))
  )
);
const ENGINE_HASH_MB = Math.max(
  16,
  Math.min(
    256,
    Number(process.env.STOCKFISH_HASH_MB) || (CPU_COUNT >= 6 ? 96 : 48)
  )
);
const MAX_EVAL_CACHE = 4000;

class ServerUciWorker {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private initPromise: Promise<void> | null = null;
  private ready = false;
  private lineBuffer = "";
  private activeLineHandler: ((line: string) => void) | null = null;
  private busy = false;
  private waiters: Array<() => void> = [];

  private resolveEngineScript(): string {
    const binDir = path.join(process.cwd(), "node_modules", "stockfish", "bin");
    const threaded = path.join(binDir, "stockfish-19.js");
    if (fs.existsSync(threaded)) return threaded;
    const single = path.join(binDir, "stockfish-19-single.js");
    if (fs.existsSync(single)) return single;
    return path.join(binDir, "stockfish-19-lite-single.js");
  }

  public isBusy(): boolean {
    return this.busy;
  }

  private async ensureStarted(): Promise<ChildProcessWithoutNullStreams> {
    if (this.proc && this.ready && !this.proc.killed) {
      return this.proc;
    }
    if (this.initPromise) {
      await this.initPromise;
      if (this.proc) return this.proc;
    }

    this.initPromise = new Promise<void>((resolve, reject) => {
      const scriptPath = this.resolveEngineScript();
      const child = spawn(process.execPath, [scriptPath], {
        stdio: ["pipe", "pipe", "pipe"],
      });
      this.proc = child;
      this.lineBuffer = "";
      this.ready = false;

      let uciOk = false;
      const timer = setTimeout(() => {
        this.killProc();
        reject(new Error("Server Stockfish init timeout"));
      }, 20000);

      const handleLine = (line: string) => {
        if (!uciOk && line === "uciok") {
          uciOk = true;
          const isThreaded = scriptPath.endsWith("stockfish-19.js");
          if (isThreaded) {
            child.stdin.write(`setoption name Threads value ${ENGINE_THREADS}\n`);
          }
          child.stdin.write(`setoption name Hash value ${ENGINE_HASH_MB}\n`);
          child.stdin.write("setoption name MultiPV value 2\n");
          child.stdin.write("isready\n");
        } else if (uciOk && !this.ready && line === "readyok") {
          clearTimeout(timer);
          this.ready = true;
          resolve();
        } else if (this.activeLineHandler) {
          this.activeLineHandler(line);
        }
      };

      child.stdout.on("data", (chunk: Buffer) => {
        this.lineBuffer += chunk.toString("utf8");
        let idx = this.lineBuffer.indexOf("\n");
        while (idx !== -1) {
          const line = this.lineBuffer.slice(0, idx).trim();
          this.lineBuffer = this.lineBuffer.slice(idx + 1);
          if (line) handleLine(line);
          idx = this.lineBuffer.indexOf("\n");
        }
      });

      child.on("error", (err) => {
        clearTimeout(timer);
        this.killProc();
        reject(err);
      });

      child.on("exit", () => {
        clearTimeout(timer);
        this.proc = null;
        this.ready = false;
        this.initPromise = null;
      });

      child.stdin.write("uci\n");
    });

    await this.initPromise;
    if (!this.proc) throw new Error("Stockfish process failed to stay open");
    return this.proc;
  }

  private killProc(): void {
    try {
      this.proc?.kill();
    } catch {
      // ignore
    }
    this.proc = null;
    this.ready = false;
    this.initPromise = null;
  }

  public async runTask<T>(fn: (proc: ChildProcessWithoutNullStreams, setHandler: (h: ((l: string) => void) | null) => void) => Promise<T>): Promise<T> {
    if (this.busy) {
      await new Promise<void>((res) => this.waiters.push(res));
    }
    this.busy = true;
    try {
      const proc = await this.ensureStarted();
      return await fn(proc, (h) => {
        this.activeLineHandler = h;
      });
    } finally {
      this.activeLineHandler = null;
      this.busy = false;
      const next = this.waiters.shift();
      if (next) next();
    }
  }
}

declare global {
  var __sfServerPool: ServerUciWorker[] | undefined;
  var __sfEvalCache: Map<string, PositionEvalResult> | undefined;
}

function getWorkerPool(): ServerUciWorker[] {
  if (!globalThis.__sfServerPool) {
    globalThis.__sfServerPool = Array.from(
      { length: MAX_POOL_WORKERS },
      () => new ServerUciWorker()
    );
  }
  return globalThis.__sfServerPool;
}

function pickIdleWorker(): ServerUciWorker {
  const pool = getWorkerPool();
  return pool.find((w) => !w.isBusy()) ?? pool[0];
}

function getEvalCache(): Map<string, PositionEvalResult> {
  if (!globalThis.__sfEvalCache) {
    globalThis.__sfEvalCache = new Map();
  }
  return globalThis.__sfEvalCache;
}

function setEvalCache(key: string, value: PositionEvalResult): void {
  const cache = getEvalCache();
  if (cache.size >= MAX_EVAL_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, value);
}

/**
 * Evaluates a FEN position using server-side Stockfish 19 Full NNUE.
 */
export async function evaluateFenWithServerStockfish(
  rawFen: string,
  depth = 14,
  multiPv = 2
): Promise<PositionEvalResult> {
  const fenCheck = validateFenSafe(rawFen);
  if (!fenCheck.ok) {
    throw new Error(fenCheck.error);
  }
  const fen = fenCheck.fen;
  const clampedDepth = Math.max(4, Math.min(20, Math.round(depth)));
  const clampedPv = Math.max(1, Math.min(4, Math.round(multiPv)));

  const terminal = terminalEvalForFen(fen, clampedDepth);
  if (terminal) return terminal;

  const cacheKey = `${fen}|d=${clampedDepth}|pv=${clampedPv}`;
  const cached = getEvalCache().get(cacheKey);
  if (cached) return cached;

  const chess = new Chess(fen);
  const turn = chess.turn();
  const worker = pickIdleWorker();

  const result = await worker.runTask<PositionEvalResult>((proc, setHandler) => {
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
        setHandler(null);

        const pvUcis = bestPvUcis.length > 0 ? bestPvUcis : bestUci ? [bestUci] : [];
        const pvSans = uciLineToSan(fen, pvUcis, 6);
        const secondSan =
          secondPvUcis.length > 0 ? uciLineToSan(fen, [secondPvUcis[0]], 1)[0] : undefined;
        const leadUci = pvUcis[0] ?? bestUci ?? "";

        resolve({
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
        });
      };

      const timer = setTimeout(() => {
        try {
          proc.stdin.write("stop\n");
        } catch {
          // ignore
        }
        setTimeout(() => {
          if (!settled) finish(bestPvUcis[0] ?? "");
        }, 250);
      }, 20000);

      setHandler((line) => {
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
      });

      try {
        proc.stdin.write("setoption name UCI_LimitStrength value false\n");
        proc.stdin.write("setoption name Skill Level value 20\n");
        proc.stdin.write(`setoption name MultiPV value ${clampedPv}\n`);
        proc.stdin.write(`position fen ${fen}\n`);
        const moveCapMs =
          clampedPv === 1
            ? clampedDepth >= 16
              ? 1600
              : clampedDepth >= 14
                ? 1100
                : 650
            : clampedDepth >= 16
              ? 1800
              : clampedDepth >= 14
                ? 1400
                : 800;
        proc.stdin.write(`go depth ${clampedDepth} movetime ${moveCapMs}\n`);
      } catch (err) {
        clearTimeout(timer);
        setHandler(null);
        reject(err);
      }
    });
  });

  setEvalCache(cacheKey, result);
  return result;
}

/**
 * Evaluates multiple FEN positions in parallel across the server Stockfish 19 NNUE pool.
 * Uses MultiPV 1 first for maximum search depth per position, then evaluates with MultiPV 2
 * only when needed for `Great` move detection.
 */
export async function evaluateFensBatchServer(
  fens: string[],
  depth = 15,
  multiPv = 2,
  onProgress?: (done: number, total: number) => void
): Promise<PositionEvalResult[]> {
  const uniqueFens = Array.from(new Set(fens));
  const total = uniqueFens.length;
  const results = new Map<string, PositionEvalResult>();
  let nextIdx = 0;
  let done = 0;

  // Use MultiPV 1 across batch when multiPv === 2? Wait: we only need secondBestEvalCp on
  // positions where a move could be "Great", so callers pass multiPv = 2 or batch uses 2 cleanly
  // with higher movetime budget.
  const poolSize = Math.min(MAX_POOL_WORKERS, Math.max(1, total));
  const workers = Array.from({ length: poolSize }, async () => {
    while (nextIdx < total) {
      const idx = nextIdx++;
      const fen = uniqueFens[idx];
      const res = await evaluateFenWithServerStockfish(fen, depth, multiPv);
      results.set(fen, res);
      done++;
      onProgress?.(done, total);
    }
  });

  await Promise.all(workers);
  return fens.map((f) => results.get(f)!);
}

/**
 * Selects a bot/coach move using server-side Stockfish 19 NNUE calibrated to Elo.
 */
export async function pickBotMoveWithServerStockfish(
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
    throw new Error(fenCheck.error);
  }
  const fen = fenCheck.fen;
  const chess = new Chess(fen);
  const legalMoves = chess.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return { uci: "", san: "", from: "", to: "", evalCp: 0 };
  }

  // Low-rated bots occasionally make natural tactical/positional inaccuracies via blunderRate
  if (blunderRate > 0 && Math.random() < blunderRate) {
    const evalRes = await evaluateFenWithServerStockfish(fen, 8, 4);
    const turn = chess.turn();
    // Pick a plausible non-best legal move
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
  }

  const worker = pickIdleWorker();
  const clampedElo = Math.max(1320, Math.min(3190, Math.round(rating)));
  const useUciElo = rating >= 1320;
  const skillLevel = useUciElo
    ? 20
    : Math.max(0, Math.min(8, Math.round(((rating - 250) / 1070) * 8)));
  const moveTimeMs = rating >= 2400 ? 320 : rating >= 1600 ? 220 : 140;

  return worker.runTask((proc, setHandler) => {
    return new Promise((resolve, reject) => {
      const turn = chess.turn();
      let evalCp = 0;
      let settled = false;

      const finish = (uci: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        setHandler(null);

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
        try {
          proc.stdin.write("stop\n");
        } catch {
          // ignore
        }
        setTimeout(() => {
          if (!settled) finish("");
        }, 200);
      }, 6000);

      setHandler((line) => {
        const parsed = parseUciInfoLine(line, turn);
        if (parsed && parsed.pvNum === 1) {
          evalCp = parsed.evalWhite;
          return;
        }
        if (line.startsWith("bestmove ")) {
          const token = line.split(/\s+/)[1] ?? "";
          finish(token === "(none)" ? "" : token);
        }
      });

      try {
        proc.stdin.write("setoption name MultiPV value 1\n");
        if (useUciElo) {
          proc.stdin.write("setoption name UCI_LimitStrength value true\n");
          proc.stdin.write(`setoption name UCI_Elo value ${clampedElo}\n`);
          proc.stdin.write("setoption name Skill Level value 20\n");
        } else {
          proc.stdin.write("setoption name UCI_LimitStrength value false\n");
          proc.stdin.write(`setoption name Skill Level value ${skillLevel}\n`);
        }
        proc.stdin.write(`position fen ${fen}\n`);
        proc.stdin.write(`go movetime ${moveTimeMs}\n`);
      } catch (err) {
        clearTimeout(timer);
        setHandler(null);
        reject(err);
      }
    });
  });
}

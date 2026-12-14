import { Chess, Move, PieceSymbol } from "chess.js";

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (rank 8 at index 0, rank 1 at index 7)
const PAWN_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 27, 27, 10, 5, 5],
  [0, 0, 0, 24, 24, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -22, -22, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 12, 16, 16, 12, 0, -30],
  [-30, 6, 16, 22, 22, 16, 6, -30],
  [-30, 0, 16, 22, 22, 16, 0, -30],
  [-30, 6, 12, 16, 16, 12, 6, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const BISHOP_PST = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 8, 12, 12, 8, 0, -10],
  [-10, 6, 6, 12, 12, 6, 6, -10],
  [-10, 0, 12, 12, 12, 12, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 6, 0, 0, 0, 0, 6, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const ROOK_PST = [
  [0, 0, 0, 4, 4, 0, 0, 0],
  [8, 14, 14, 14, 14, 14, 14, 8],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [0, 0, 4, 10, 10, 4, 0, 0],
];

const QUEEN_PST = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 5, 5, 5, 5, 0, -10],
  [-5, 0, 5, 5, 5, 5, 0, -5],
  [0, 0, 5, 5, 5, 5, 0, -5],
  [-10, 5, 5, 5, 5, 5, 0, -10],
  [-10, 0, 5, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const KING_MID_PST = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 30, 10, 0, 0, 10, 30, 20],
];

const KING_END_PST = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

const PST: Record<Exclude<PieceSymbol, "k">, number[][]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
};

/**
 * Static board evaluation from White's perspective in centipawns.
 */
export function evaluateBoardWhiteCp(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === "w" ? -100000 : 100000;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const board = chess.board();
  let nonKingMaterial = 0;
  let score = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      if (sq.type !== "k") {
        nonKingMaterial += PIECE_VALUES[sq.type];
      }
    }
  }

  const isEndgame = nonKingMaterial <= 2600;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;

      const pstRow = sq.color === "w" ? r : 7 - r;
      let val = PIECE_VALUES[sq.type];

      if (sq.type === "k") {
        val += isEndgame
          ? KING_END_PST[pstRow][c]
          : KING_MID_PST[pstRow][c];
      } else {
        val += PST[sq.type][pstRow][c];
      }

      score += sq.color === "w" ? val : -val;
    }
  }

  return score;
}

function scoreMoveOrder(move: Move): number {
  let s = 0;
  if (move.captured) {
    s += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece];
  }
  if (move.promotion) {
    s += PIECE_VALUES[move.promotion];
  }
  if (move.san.includes("+")) {
    s += 60;
  }
  if (move.san === "O-O" || move.san === "O-O-O") {
    s += 45;
  }
  return s;
}

function orderedMoves(chess: Chess, capturesOnly = false): Move[] {
  const moves = chess.moves({ verbose: true });
  const filtered = capturesOnly
    ? moves.filter((m) => m.captured || m.promotion)
    : moves;
  filtered.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));
  return filtered;
}

interface SearchContext {
  deadline: number;
  nodes: number;
  aborted: boolean;
  enforceBudget: boolean;
}

function checkBudget(ctx: SearchContext): boolean {
  if (!ctx.enforceBudget) return false;
  if ((ctx.nodes++ & 63) === 0 && performance.now() >= ctx.deadline) {
    ctx.aborted = true;
    return true;
  }
  return ctx.aborted;
}

function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  maximizing: boolean,
  qDepth: number,
  ctx: SearchContext
): number {
  if (checkBudget(ctx)) return 0;
  const standPat = evaluateBoardWhiteCp(chess);
  if (qDepth <= 0) return standPat;

  if (maximizing) {
    if (standPat >= beta) return beta;
    if (alpha < standPat) alpha = standPat;

    const captures = orderedMoves(chess, true);
    for (const move of captures) {
      chess.move(move);
      const score = quiescence(chess, alpha, beta, false, qDepth - 1, ctx);
      chess.undo();
      if (ctx.aborted) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  } else {
    if (standPat <= alpha) return alpha;
    if (beta > standPat) beta = standPat;

    const captures = orderedMoves(chess, true);
    for (const move of captures) {
      chess.move(move);
      const score = quiescence(chess, alpha, beta, true, qDepth - 1, ctx);
      chess.undo();
      if (ctx.aborted) return 0;
      if (score <= alpha) return alpha;
      if (score < beta) beta = score;
    }
    return beta;
  }
}

function alphabeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  useQuiescence: boolean,
  ply: number,
  ctx: SearchContext,
  extensions = 0
): number {
  if (checkBudget(ctx)) return 0;

  if (depth <= 0) {
    return useQuiescence
      ? quiescence(chess, alpha, beta, maximizing, 2, ctx)
      : evaluateBoardWhiteCp(chess);
  }

  const moves = orderedMoves(chess);
  if (moves.length === 0) {
    return chess.inCheck()
      ? maximizing
        ? -100000 + ply
        : 100000 - ply
      : 0;
  }

  const extend = extensions === 0 && chess.inCheck() ? 1 : 0;
  const nextDepth = depth - 1 + extend;
  const nextExt = extensions + extend;

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      chess.move(move);
      const score = alphabeta(
        chess,
        nextDepth,
        alpha,
        beta,
        false,
        useQuiescence,
        ply + 1,
        ctx,
        nextExt
      );
      chess.undo();
      if (ctx.aborted) return 0;
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of moves) {
      chess.move(move);
      const score = alphabeta(
        chess,
        nextDepth,
        alpha,
        beta,
        true,
        useQuiescence,
        ply + 1,
        ctx,
        nextExt
      );
      chess.undo();
      if (ctx.aborted) return 0;
      if (score < best) best = score;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export interface EngineMoveResult {
  from: string;
  to: string;
  san: string;
  promotion?: string;
  evalCp: number; // Always from White's perspective
  mateIn?: number;
}

export function findBestMove(
  fen: string,
  options?: {
    depth?: number;
    quiescence?: boolean;
    blunderRate?: number;
    maxMs?: number;
  }
): EngineMoveResult | null {
  const targetDepth = Math.max(1, Math.min(4, options?.depth ?? 2));
  const useQ = options?.quiescence ?? true;
  const blunderRate = options?.blunderRate ?? 0;
  const maxMs =
    options?.maxMs ?? (targetDepth <= 1 ? 80 : targetDepth === 2 ? 220 : 380);

  const chess = new Chess(fen);
  let rootMoves = orderedMoves(chess);
  if (rootMoves.length === 0) return null;

  const maximizing = chess.turn() === "w";
  const deadline = performance.now() + maxMs;
  let completedScored: Array<{ move: Move; score: number }> = [];

  for (let curDepth = 1; curDepth <= targetDepth; curDepth++) {
    if (curDepth > 1 && performance.now() >= deadline) break;

    const ctx: SearchContext = {
      deadline,
      nodes: 0,
      aborted: false,
      enforceBudget: curDepth > 1,
    };

    const iterScored: Array<{ move: Move; score: number }> = [];
    let alpha = -Infinity;
    let beta = Infinity;

    for (const move of rootMoves) {
      chess.move(move);
      const score = alphabeta(
        chess,
        curDepth - 1,
        alpha,
        beta,
        !maximizing,
        useQ,
        1,
        ctx
      );
      chess.undo();
      if (ctx.aborted) break;

      iterScored.push({ move, score });
      if (maximizing && score > alpha) alpha = score;
      if (!maximizing && score < beta) beta = score;
    }

    if (!ctx.aborted && iterScored.length === rootMoves.length) {
      iterScored.sort((a, b) => (maximizing ? b.score - a.score : a.score - b.score));
      completedScored = iterScored;
      // Search strongest previous-iteration moves first on the next iteration
      rootMoves = iterScored.map((s) => s.move);
      if (Math.abs(iterScored[0].score) > 90000) break; // Mate already found
    } else {
      break;
    }
  }

  const scored =
    completedScored.length > 0
      ? completedScored
      : [{ move: rootMoves[0], score: evaluateBoardWhiteCp(chess) }];

  let chosen = scored[0];

  // Controlled human-like inaccuracies for weaker bots
  if (blunderRate > 0 && scored.length > 1 && Math.random() < blunderRate) {
    const poolSize = Math.min(scored.length, Math.max(2, Math.ceil(scored.length * 0.45)));
    const idx = Math.floor(Math.random() * poolSize);
    chosen = scored[idx];
  } else if (targetDepth === 1 && scored.length > 1) {
    // Small tie-breaking jitter among equal moves
    const topScore = scored[0].score;
    const tied = scored.filter((s) => Math.abs(s.score - topScore) <= 8);
    chosen = tied[Math.floor(Math.random() * tied.length)];
  }

  let mateIn: number | undefined;
  if (Math.abs(chosen.score) > 90000) {
    const pliesToMate = 100000 - Math.abs(chosen.score);
    const movesToMate = Math.max(1, Math.ceil(pliesToMate / 2));
    mateIn = chosen.score > 0 ? movesToMate : -movesToMate;
  }

  return {
    from: chosen.move.from,
    to: chosen.move.to,
    san: chosen.move.san,
    promotion: chosen.move.promotion,
    evalCp: chosen.score,
    mateIn,
  };
}

export type MoveQuality =
  | "Best"
  | "Excellent"
  | "Good"
  | "Inaccuracy"
  | "Mistake"
  | "Blunder"
  | "Book";

export interface AnalyzedMove {
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  san: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalCpAfter: number; // White's perspective
  mateIn?: number;
  bestMoveSan: string;
  bestMoveFrom: string;
  bestMoveTo: string;
  cpLoss: number;
  quality: MoveQuality;
}

export interface GameAnalysisSummary {
  moves: AnalyzedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: {
    w: Record<MoveQuality, number>;
    b: Record<MoveQuality, number>;
  };
}

function classifyCpLoss(cpLoss: number, isBest: boolean, ply: number): MoveQuality {
  if (ply <= 4 && cpLoss <= 25) return "Book";
  if (isBest || cpLoss <= 12) return "Best";
  if (cpLoss <= 35) return "Excellent";
  if (cpLoss <= 75) return "Good";
  if (cpLoss <= 150) return "Inaccuracy";
  if (cpLoss <= 300) return "Mistake";
  return "Blunder";
}

function moveAccuracyFromLoss(cpLoss: number): number {
  const clamped = Math.max(0, Math.min(800, cpLoss));
  const acc = 103.1668 * Math.exp(-0.004354 * clamped) - 3.1668;
  return Math.max(5, Math.min(100, acc));
}

export function analyzeGamePgn(
  pgn: string,
  depth = 2,
  onProgress?: (current: number, total: number) => void
): GameAnalysisSummary {
  const loader = new Chess();
  loader.loadPgn(pgn);
  const history = loader.history({ verbose: true });

  const replay = new Chess();
  const analyzed: AnalyzedMove[] = [];

  const emptyCounts = (): Record<MoveQuality, number> => ({
    Book: 0,
    Best: 0,
    Excellent: 0,
    Good: 0,
    Inaccuracy: 0,
    Mistake: 0,
    Blunder: 0,
  });

  const counts = { w: emptyCounts(), b: emptyCounts() };
  const wAccList: number[] = [];
  const bAccList: number[] = [];

  for (let i = 0; i < history.length; i++) {
    const played = history[i];
    const fenBefore = replay.fen();
    const bestBefore = findBestMove(fenBefore, { depth, quiescence: true });

    replay.move(played);
    const fenAfter = replay.fen();

    // Evaluate position after played move
    let evalAfter: number;
    let mateIn: number | undefined;
    if (replay.isCheckmate()) {
      evalAfter = replay.turn() === "w" ? -100000 : 100000;
      mateIn = replay.turn() === "w" ? -1 : 1;
    } else if (replay.isDraw() || replay.isStalemate()) {
      evalAfter = 0;
    } else {
      const reply = findBestMove(fenAfter, {
        depth: Math.max(1, depth - 1),
        quiescence: true,
      });
      evalAfter = reply ? reply.evalCp : evaluateBoardWhiteCp(replay);
      mateIn = reply?.mateIn;
    }

    const bestEval = bestBefore ? bestBefore.evalCp : evalAfter;
    const rawLoss =
      played.color === "w" ? bestEval - evalAfter : evalAfter - bestEval;
    const cpLoss = Math.max(0, Math.min(1200, Math.round(rawLoss)));

    const isBest =
      !!bestBefore &&
      bestBefore.from === played.from &&
      bestBefore.to === played.to;
    const quality = classifyCpLoss(cpLoss, isBest, i + 1);
    counts[played.color][quality]++;

    const acc = moveAccuracyFromLoss(isBest ? 0 : cpLoss);
    if (played.color === "w") wAccList.push(acc);
    else bAccList.push(acc);

    analyzed.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: played.color,
      san: played.san,
      from: played.from,
      to: played.to,
      fenBefore,
      fenAfter,
      evalCpAfter: evalAfter,
      mateIn,
      bestMoveSan: bestBefore?.san ?? played.san,
      bestMoveFrom: bestBefore?.from ?? played.from,
      bestMoveTo: bestBefore?.to ?? played.to,
      cpLoss,
      quality,
    });

    onProgress?.(i + 1, history.length);
  }

  const avg = (arr: number[]) =>
    arr.length === 0
      ? 100
      : Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1));

  return {
    moves: analyzed,
    whiteAccuracy: avg(wAccList),
    blackAccuracy: avg(bAccList),
    counts,
  };
}

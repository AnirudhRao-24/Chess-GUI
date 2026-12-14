import { Chess, Move, PieceSymbol } from "chess.js";
import { detectOpening } from "@/lib/openings";

export type RichQuality =
  | "Brilliant"
  | "Great"
  | "Best"
  | "Excellent"
  | "Good"
  | "Book"
  | "Inaccuracy"
  | "Mistake"
  | "Blunder"
  | "Miss";

export interface PositionEvalResult {
  fen: string;
  depth: number;
  evalCp: number; // White's perspective
  mateIn?: number; // White's perspective (+ for White mates, - for Black mates)
  bestUci: string;
  bestFrom: string;
  bestTo: string;
  bestSan: string;
  pvUcis: string[];
  pvSans: string[];
  secondBestEvalCp?: number;
  secondBestMateIn?: number;
  secondBestSan?: string;
}

export interface RichAnalyzedMove {
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  san: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalCpBefore: number;
  evalCpAfter: number; // White's perspective
  mateInAfter?: number;
  bestMoveSan: string;
  bestMoveFrom: string;
  bestMoveTo: string;
  bestMoveUci: string;
  pvSans: string[];
  pvUcis: string[];
  cpLoss: number;
  winPctBefore: number;
  winPctAfter: number;
  winPctLoss: number;
  accuracy: number;
  quality: RichQuality;
  coachSummary: string;
  phase: "Opening" | "Middlegame" | "Endgame";
}

export interface PhaseSummary {
  opening: { accuracy: number | null; badge: string };
  middlegame: { accuracy: number | null; badge: string };
  endgame: { accuracy: number | null; badge: string };
}

export interface RichGameSummary {
  moves: RichAnalyzedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteGameRating: number;
  blackGameRating: number;
  counts: {
    w: Record<RichQuality, number>;
    b: Record<RichQuality, number>;
  };
  phases: {
    w: PhaseSummary;
    b: PhaseSummary;
  };
  opening: { eco: string; name: string };
  engineLabel: string;
  depthUsed: number;
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

/**
 * Converts centipawns (from mover's perspective) to win probability [0..100].
 * Standard Lichess / Chess.com logistic win-expectation curve.
 */
export function cpToWinPct(cpFromMover: number): number {
  const clamped = Math.max(-2500, Math.min(2500, cpFromMover));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function evalFromWhiteToWinPct(
  evalCpWhite: number,
  color: "w" | "b",
  mateInWhite?: number
): number {
  if (mateInWhite !== undefined) {
    const moverMating =
      (color === "w" && mateInWhite > 0) || (color === "b" && mateInWhite < 0);
    return moverMating ? 100 : 0;
  }
  const perspectiveCp = color === "w" ? evalCpWhite : -evalCpWhite;
  return cpToWinPct(perspectiveCp);
}

export function uciLineToSan(fen: string, pvUcis: string[], maxPlies = 6): string[] {
  const board = new Chess();
  try {
    board.load(fen);
  } catch {
    return [];
  }
  const sans: string[] = [];
  for (const uci of pvUcis.slice(0, maxPlies)) {
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const m = board.move({ from, to, promotion });
      if (!m) break;
      sans.push(m.san);
    } catch {
      break;
    }
  }
  return sans;
}

export function terminalEvalForFen(fen: string, depth: number): PositionEvalResult | null {
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return null;
  }
  const turn = chess.turn();
  if (chess.isCheckmate()) {
    const evalCp = turn === "w" ? -100000 : 100000;
    const mateIn = turn === "w" ? -1 : 1;
    return {
      fen,
      depth,
      evalCp,
      mateIn,
      bestUci: "",
      bestFrom: "",
      bestTo: "",
      bestSan: "",
      pvUcis: [],
      pvSans: [],
    };
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return {
      fen,
      depth,
      evalCp: 0,
      bestUci: "",
      bestFrom: "",
      bestTo: "",
      bestSan: "",
      pvUcis: [],
      pvSans: [],
    };
  }
  return null;
}

export function parseUciInfoLine(
  line: string,
  turn: "w" | "b"
): {
  depth: number;
  pvNum: number;
  evalWhite: number;
  mateWhite?: number;
  pvMoves: string[];
} | null {
  if (!line.startsWith("info ") || !line.includes(" pv ")) return null;
  const depthMatch = line.match(/\bdepth (\d+)/);
  const multipvMatch = line.match(/\bmultipv (\d+)/);
  const cpMatch = line.match(/\bscore cp (-?\d+)/);
  const mateMatch = line.match(/\bscore mate (-?\d+)/);
  const pvIndex = line.indexOf(" pv ");
  const pvMoves = pvIndex >= 0 ? line.slice(pvIndex + 4).trim().split(/\s+/) : [];
  const depth = depthMatch ? parseInt(depthMatch[1], 10) : 0;
  const pvNum = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;

  let evalWhite = 0;
  let mateWhite: number | undefined;
  if (mateMatch) {
    const rawMate = parseInt(mateMatch[1], 10);
    mateWhite = turn === "w" ? rawMate : -rawMate;
    evalWhite =
      mateWhite > 0 ? 100000 - Math.abs(mateWhite) : -100000 + Math.abs(mateWhite);
  } else if (cpMatch) {
    const rawCp = parseInt(cpMatch[1], 10);
    evalWhite = turn === "w" ? rawCp : -rawCp;
  } else {
    return null;
  }

  return { depth, pvNum, evalWhite, mateWhite, pvMoves };
}

function getMaterialForSide(fen: string, color: "w" | "b"): number {
  const b = new Chess();
  try {
    b.load(fen);
  } catch {
    return 0;
  }
  let sum = 0;
  for (const row of b.board()) {
    for (const sq of row) {
      if (sq && sq.color === color) {
        sum += PIECE_VALUES[sq.type];
      }
    }
  }
  return sum;
}

function getTotalNonKingMaterial(fen: string): number {
  return getMaterialForSide(fen, "w") + getMaterialForSide(fen, "b");
}

function phaseBadge(acc: number | null): string {
  if (acc === null) return "—";
  if (acc >= 93) return "Great";
  if (acc >= 84) return "Best";
  if (acc >= 74) return "Good";
  if (acc >= 62) return "Inaccuracy";
  return "Mistake";
}

/**
 * Estimates Chess.com-style performance Game Rating [300..2950] from game accuracy %.
 */
export function estimateGameRating(
  accuracy: number,
  ownRating?: number | null,
  opponentRating?: number | null
): number {
  const clamped = Math.max(10, Math.min(100, accuracy));
  // Calibrated directly against Chess.com Game Rating scale [100..2850]:
  // <=42% -> 100, ~54% -> ~220-260, ~69% -> ~780-1050, ~82% -> ~1450, ~96% -> ~1950-2280
  const raw =
    clamped <= 42
      ? 100
      : 100 + 2450 * Math.pow((clamped - 42) / 58, 1.68);

  const anchor =
    ownRating && opponentRating
      ? ownRating * 0.45 + opponentRating * 0.55
      : ownRating ?? opponentRating ?? null;

  const anchorWeight = raw < 300 ? 0.1 : 0.22;
  const blended =
    anchor && anchor > 100
      ? raw * (1 - anchorWeight) + anchor * anchorWeight
      : raw;

  return Math.max(100, Math.min(2850, Math.round(blended / 10) * 10));
}

/**
 * Sliding-window volatility weights + damped harmonic mean (CAPS2-calibrated):
 * Prevents a 1-2 blunder short game from collapsing unrealistically while still
 * penalizing repeated mistakes across the game.
 */
export function computeCapsAccuracy(moveAccs: number[], winWeights: number[]): number {
  if (moveAccs.length === 0) return 0;

  let wSum = 0;
  let weightedAccSum = 0;
  let invSum = 0;

  for (let i = 0; i < moveAccs.length; i++) {
    const acc = Math.max(10, Math.min(100, moveAccs[i]));
    const w = Math.max(0.5, Math.min(12, winWeights[i] ?? 1));
    wSum += w;
    weightedAccSum += acc * w;
    invSum += 1 / acc;
  }

  const weightedMean = weightedAccSum / Math.max(0.0001, wSum);
  const harmonicMean = moveAccs.length / Math.max(0.0001, invSum);
  const combined = weightedMean * 0.65 + harmonicMean * 0.35;
  return Number(Math.max(5, Math.min(100, combined)).toFixed(1));
}

function computeSlidingVolatilityWeights(winPctsWhite: number[]): number[] {
  const n = winPctsWhite.length;
  if (n === 0) return [];
  const winSize = Math.max(2, Math.min(8, Math.floor(n / 10) || 2));
  const weights: number[] = [];

  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i - Math.floor(winSize / 2));
    const end = Math.min(n, start + winSize);
    const slice = winPctsWhite.slice(start, end);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance =
      slice.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / slice.length;
    const stdDev = Math.sqrt(variance);
    weights.push(Math.max(0.5, Math.min(12, stdDev)));
  }

  return weights;
}

function buildCoachSummary(
  quality: RichQuality,
  san: string,
  bestSan: string,
  pvSans: string[],
  color: "w" | "b",
  mateInAfter?: number
): string {
  const side = color === "w" ? "White" : "Black";
  const lineHint = pvSans.length > 1 ? ` Key continuation: ${pvSans.slice(0, 4).join(" ")}.` : "";

  if (mateInAfter !== undefined && Math.abs(mateInAfter) <= 5) {
    const winner = mateInAfter > 0 ? "White" : "Black";
    if ((color === "w" && mateInAfter > 0) || (color === "b" && mateInAfter < 0)) {
      return `${san} seals a forced mate in ${Math.abs(mateInAfter)} for ${winner}!`;
    }
    return `${san} allows a forced mate in ${Math.abs(mateInAfter)}. Better was ${bestSan}.${lineHint}`;
  }

  switch (quality) {
    case "Brilliant":
      return `${san} is a Brilliant sacrifice! It surrenders material to unleash decisive initiative.${lineHint}`;
    case "Great":
      return `${san} is a Great move — the only precise resource that swings or holds the position.${lineHint}`;
    case "Book":
      return `${san} follows established opening theory.`;
    case "Best":
      return `${san} is the strongest move in this position.${lineHint}`;
    case "Excellent":
      return `${san} is an accurate move keeping full control.${bestSan !== san ? ` Slightly more precise was ${bestSan}.` : ""}`;
    case "Good":
      return `${san} is solid, though ${bestSan} offered a bit more precision.${lineHint}`;
    case "Inaccuracy":
      return `${san} is a slight inaccuracy. ${bestSan} kept better piece harmony and pressure.${lineHint}`;
    case "Mistake":
      return `${san} is a mistake that gives up significant advantage. ${side} needed ${bestSan}.${lineHint}`;
    case "Miss":
      return `${san} misses a golden tactical opportunity! ${bestSan} punished the opponent's error.${lineHint}`;
    case "Blunder":
      return `${san} is a critical blunder! ${bestSan} was required to avoid serious trouble.${lineHint}`;
  }
}

export function emptyRichCounts(): Record<RichQuality, number> {
  return {
    Brilliant: 0,
    Great: 0,
    Best: 0,
    Excellent: 0,
    Good: 0,
    Book: 0,
    Inaccuracy: 0,
    Mistake: 0,
    Blunder: 0,
    Miss: 0,
  };
}

export function parseMovesForReview(
  pgnOrSans: string | string[],
  startFen?: string
): { fens: string[]; history: Move[]; sans: string[] } {
  const loader = new Chess();
  if (typeof pgnOrSans === "string") {
    loader.loadPgn(pgnOrSans);
  } else {
    if (startFen) loader.load(startFen);
    for (const san of pgnOrSans) {
      loader.move(san);
    }
  }
  const history = loader.history({ verbose: true });
  const replay = new Chess();
  if (startFen && typeof pgnOrSans !== "string") {
    replay.load(startFen);
  }
  const fens: string[] = [replay.fen()];
  for (const mv of history) {
    replay.move(mv);
    fens.push(replay.fen());
  }
  return {
    fens,
    history,
    sans: history.map((h) => h.san),
  };
}

export function buildRichGameSummaryFromEvals(params: {
  fens: string[];
  history: Move[];
  evals: PositionEvalResult[];
  depth: number;
  whiteRating?: number | null;
  blackRating?: number | null;
  engineLabel?: string;
}): RichGameSummary {
  const {
    fens,
    history,
    evals,
    depth,
    whiteRating,
    blackRating,
    engineLabel = "Game Review",
  } = params;

  const total = history.length;
  const sans = history.map((h) => h.san);
  const opening = detectOpening(sans);
  const bookEndPly = Math.min(14, opening.matchedPlies);

  const analyzed: RichAnalyzedMove[] = [];
  const counts = { w: emptyRichCounts(), b: emptyRichCounts() };
  const phaseAcc = {
    w: { Opening: [] as number[], Middlegame: [] as number[], Endgame: [] as number[] },
    b: { Opening: [] as number[], Middlegame: [] as number[], Endgame: [] as number[] },
  };
  const accList = { w: [] as number[], b: [] as number[] };
  const whiteWinPcts = fens.map((_, idx) =>
    evalFromWhiteToWinPct(evals[idx].evalCp, "w", evals[idx].mateIn)
  );
  const volatilityWeights = computeSlidingVolatilityWeights(whiteWinPcts);
  const accWeights = { w: [] as number[], b: [] as number[] };

  for (let i = 0; i < total; i++) {
    const played = history[i];
    const fenBefore = fens[i];
    const fenAfter = fens[i + 1];
    const evalBeforeRes = evals[i];
    const evalAfterRes = evals[i + 1];

    const playedUci = `${played.from}${played.to}${played.promotion ?? ""}`;
    const matBeforeMover = getMaterialForSide(fenBefore, played.color);

    const legalCountBefore = (() => {
      try {
        return new Chess(fenBefore).moves().length;
      } catch {
        return 2;
      }
    })();

    const winPctBefore = evalFromWhiteToWinPct(
      evalBeforeRes.evalCp,
      played.color,
      evalBeforeRes.mateIn
    );
    const winPctAfter = evalFromWhiteToWinPct(
      evalAfterRes.evalCp,
      played.color,
      evalAfterRes.mateIn
    );

    const winPctLoss = Math.max(0, winPctBefore - winPctAfter);
    const moverEvalBefore =
      played.color === "w" ? evalBeforeRes.evalCp : -evalBeforeRes.evalCp;
    const moverEvalAfter =
      played.color === "w" ? evalAfterRes.evalCp : -evalAfterRes.evalCp;
    const cpLoss = Math.max(0, moverEvalBefore - moverEvalAfter);

    const isBest =
      evalBeforeRes.bestUci === playedUci || evalBeforeRes.bestSan === played.san;

    // Detect if the mover walked into a forced mate against them when a better defense existed
    const oppMatingAfter =
      evalAfterRes.mateIn !== undefined &&
      ((played.color === "w" && evalAfterRes.mateIn < 0) ||
        (played.color === "b" && evalAfterRes.mateIn > 0));
    const oppAlreadyMatingBefore =
      evalBeforeRes.mateIn !== undefined &&
      ((played.color === "w" && evalBeforeRes.mateIn < 0) ||
        (played.color === "b" && evalBeforeRes.mateIn > 0));
    const walkedIntoMate =
      oppMatingAfter &&
      !isBest &&
      (!oppAlreadyMatingBefore ||
        Math.abs(evalAfterRes.mateIn!) < Math.abs(evalBeforeRes.mateIn!));

    // Only apply secondary centipawn dampening when the position is already decided
    // (|eval| >= 300 cp) where logistic Win% saturates; balanced positions use pure Win% loss.
    const effectiveCpLoss =
      evalAfterRes.mateIn !== undefined || evalBeforeRes.mateIn !== undefined
        ? 0
        : Math.min(cpLoss, 900);
    const decidedPosExtraLoss =
      !isBest && Math.abs(moverEvalBefore) >= 300 && effectiveCpLoss >= 75
        ? (effectiveCpLoss / (1 + Math.abs(moverEvalBefore) / 380)) * 0.145
        : 0;
    const matePenaltyLoss = walkedIntoMate
      ? !oppAlreadyMatingBefore
        ? 18
        : 14
      : 0;
    const effectiveWinLoss = Math.min(
      100,
      Math.max(winPctLoss, decidedPosExtraLoss, matePenaltyLoss)
    );

    // Detect Miss: opponent just made a Mistake/Blunder (>= 10% win swing) & player missed top tactic
    const prevMove = analyzed[i - 1];
    const opponentJustErred = prevMove && prevMove.winPctLoss >= 10;

    // Detect Great: non-trivial only-good-move when player isn't already lost
    const secondWinPct =
      evalBeforeRes.secondBestEvalCp !== undefined ||
      evalBeforeRes.secondBestMateIn !== undefined
        ? evalFromWhiteToWinPct(
            evalBeforeRes.secondBestEvalCp ?? 0,
            played.color,
            evalBeforeRes.secondBestMateIn
          )
        : undefined;
    const onlyGoodMove =
      legalCountBefore > 1 &&
      isBest &&
      moverEvalAfter >= -120 &&
      Math.abs(evalBeforeRes.evalCp) < 1200 &&
      secondWinPct !== undefined &&
      winPctBefore - secondWinPct >= 8.5;

    // Detect Brilliant: sound piece sacrifice maintaining strong evaluation
    const matAfterMover = getMaterialForSide(fenAfter, played.color);
    const netMatBefore =
      matBeforeMover - getMaterialForSide(fenBefore, played.color === "w" ? "b" : "w");
    const netMatAfter =
      matAfterMover - getMaterialForSide(fenAfter, played.color === "w" ? "b" : "w");
    const isMaterialSacrifice =
      netMatAfter - netMatBefore <= -250 ||
      (played.captured === undefined &&
        evalBeforeRes.pvSans.length >= 2 &&
        evalBeforeRes.pvSans[1]?.includes("x"));
    const isBrilliant =
      legalCountBefore > 1 &&
      !played.san.includes("=") &&
      winPctLoss <= 2.0 &&
      isBest &&
      i >= 6 &&
      netMatAfter < netMatBefore - 90 &&
      moverEvalAfter >= -50 &&
      moverEvalBefore < 800 &&
      isMaterialSacrifice;

    // Chess.com Classification V2 Expected Points thresholds
    let quality: RichQuality;
    if (i < bookEndPly && effectiveWinLoss <= 3.5) {
      quality = "Book";
    } else if (isBrilliant) {
      quality = "Brilliant";
    } else if (onlyGoodMove) {
      quality = "Great";
    } else if (opponentJustErred && effectiveWinLoss >= 10 && !isBest) {
      quality = "Miss";
    } else if (isBest) {
      quality = "Best";
    } else if (effectiveWinLoss <= 2.0) {
      quality = "Excellent";
    } else if (effectiveWinLoss <= 5.0) {
      quality = "Good";
    } else if (effectiveWinLoss <= 10.0) {
      quality = "Inaccuracy";
    } else if (effectiveWinLoss <= 20.0) {
      quality = "Mistake";
    } else {
      quality = "Blunder";
    }

    const moveAcc =
      quality === "Book" ||
      quality === "Brilliant" ||
      quality === "Great" ||
      quality === "Best"
        ? 100
        : Math.max(
            10,
            Math.min(100, 103.1668 * Math.exp(-0.04354 * effectiveWinLoss) - 3.1669)
          );

    // Down-weight forced scramble moves when <8% / >92% win chance
    const extremePosDampen =
      winPctBefore < 8 || winPctBefore > 92 ? 0.55 : 1.0;
    const balanceWeight = Math.max(0.5, (volatilityWeights[i] ?? 1) * extremePosDampen);

    const totalNonKingMat = getTotalNonKingMaterial(fenBefore);
    const phase: "Opening" | "Middlegame" | "Endgame" =
      i < 16 && totalNonKingMat >= 5200
        ? "Opening"
        : totalNonKingMat <= 2600
          ? "Endgame"
          : "Middlegame";

    counts[played.color][quality]++;
    accList[played.color].push(moveAcc);
    accWeights[played.color].push(balanceWeight);
    phaseAcc[played.color][phase].push(moveAcc);

    const pvSans = evalBeforeRes.pvSans.length > 0 ? evalBeforeRes.pvSans : [played.san];
    const coachSummary = buildCoachSummary(
      quality,
      played.san,
      evalBeforeRes.bestSan || played.san,
      pvSans,
      played.color,
      evalAfterRes.mateIn
    );

    analyzed.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: played.color,
      san: played.san,
      from: played.from,
      to: played.to,
      fenBefore,
      fenAfter,
      evalCpBefore: evalBeforeRes.evalCp,
      evalCpAfter: evalAfterRes.evalCp,
      mateInAfter: evalAfterRes.mateIn,
      bestMoveSan: evalBeforeRes.bestSan || played.san,
      bestMoveFrom: evalBeforeRes.bestFrom || played.from,
      bestMoveTo: evalBeforeRes.bestTo || played.to,
      bestMoveUci: evalBeforeRes.bestUci || playedUci,
      pvSans,
      pvUcis: evalBeforeRes.pvUcis,
      cpLoss: Math.round(cpLoss),
      winPctBefore,
      winPctAfter,
      winPctLoss: Number(effectiveWinLoss.toFixed(1)),
      accuracy: Number(moveAcc.toFixed(1)),
      quality,
      coachSummary,
      phase,
    });
  }

  const avgOrNull = (arr: number[]) =>
    arr.length === 0 ? null : Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1));

  const whiteAccuracy = computeCapsAccuracy(accList.w, accWeights.w);
  const blackAccuracy = computeCapsAccuracy(accList.b, accWeights.b);

  return {
    moves: analyzed,
    whiteAccuracy,
    blackAccuracy,
    whiteGameRating: estimateGameRating(whiteAccuracy, whiteRating, blackRating),
    blackGameRating: estimateGameRating(blackAccuracy, blackRating, whiteRating),
    counts,
    phases: {
      w: {
        opening: {
          accuracy: avgOrNull(phaseAcc.w.Opening),
          badge: phaseBadge(avgOrNull(phaseAcc.w.Opening)),
        },
        middlegame: {
          accuracy: avgOrNull(phaseAcc.w.Middlegame),
          badge: phaseBadge(avgOrNull(phaseAcc.w.Middlegame)),
        },
        endgame: {
          accuracy: avgOrNull(phaseAcc.w.Endgame),
          badge: phaseBadge(avgOrNull(phaseAcc.w.Endgame)),
        },
      },
      b: {
        opening: {
          accuracy: avgOrNull(phaseAcc.b.Opening),
          badge: phaseBadge(avgOrNull(phaseAcc.b.Opening)),
        },
        middlegame: {
          accuracy: avgOrNull(phaseAcc.b.Middlegame),
          badge: phaseBadge(avgOrNull(phaseAcc.b.Middlegame)),
        },
        endgame: {
          accuracy: avgOrNull(phaseAcc.b.Endgame),
          badge: phaseBadge(avgOrNull(phaseAcc.b.Endgame)),
        },
      },
    },
    opening: { eco: opening.eco, name: opening.name },
    engineLabel,
    depthUsed: depth,
  };
}

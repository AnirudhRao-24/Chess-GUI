import { Chess, PieceSymbol } from "chess.js";

const INITIAL_COUNTS: Record<Exclude<PieceSymbol, "k">, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const MATERIAL_VALUES: Record<Exclude<PieceSymbol, "k">, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

export interface MaterialSummary {
  capturedByWhite: PieceSymbol[]; // Black pieces captured by White
  capturedByBlack: PieceSymbol[]; // White pieces captured by Black
  whiteAdvantage: number; // positive = White up, negative = Black up
}

export function computeMaterialSummary(fen: string): MaterialSummary {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    chess = new Chess();
  }

  const wCount: Record<Exclude<PieceSymbol, "k">, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const bCount: Record<Exclude<PieceSymbol, "k">, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.type === "k") continue;
      if (sq.color === "w") wCount[sq.type]++;
      else bCount[sq.type]++;
    }
  }

  const order: Array<Exclude<PieceSymbol, "k">> = ["q", "r", "b", "n", "p"];
  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];

  let wTotal = 0;
  let bTotal = 0;

  for (const p of order) {
    wTotal += wCount[p] * MATERIAL_VALUES[p];
    bTotal += bCount[p] * MATERIAL_VALUES[p];

    const missingBlack = Math.max(0, INITIAL_COUNTS[p] - bCount[p]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(p);

    const missingWhite = Math.max(0, INITIAL_COUNTS[p] - wCount[p]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(p);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: wTotal - bTotal,
  };
}

export interface MovePair {
  moveNumber: number;
  white?: { san: string; ply: number };
  black?: { san: string; ply: number };
}

export function groupMovesIntoPairs(sans: string[]): MovePair[] {
  const pairs: MovePair[] = [];
  for (let i = 0; i < sans.length; i += 2) {
    pairs.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: { san: sans[i], ply: i + 1 },
      black: sans[i + 1] ? { san: sans[i + 1], ply: i + 2 } : undefined,
    });
  }
  return pairs;
}

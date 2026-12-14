import { Chess, PieceSymbol } from "chess.js";

/**
 * Faithful TypeScript port of AnirudhRao-24/Chess-Engine-v1 (Pure Java UCI Engine ~1467 Elo).
 * Features: 8x8 Board, full legal MoveGenerator, Iterative Deepening, PV + MVV-LVA move ordering,
 * Alpha-Beta Negamax, Quiescence Search with Delta Pruning, and Tapered PeSTO Evaluation.
 */

const EMPTY = 0;
const WP = 1, WN = 2, WB = 3, WR = 4, WQ = 5, WK = 6;
const BP = -1, BN = -2, BB = -3, BR = -4, BQ = -5, BK = -6;

const PAWN_VAL = 100;
const KNIGHT_VAL = 320;
const BISHOP_VAL = 330;
const ROOK_VAL = 500;
const QUEEN_VAL = 900;

const MATE_SCORE = 30000;
const INF = 50000;
const MAX_DEPTH = 32;

const PV_BONUS = 1_000_000;
const PROMOTION_BONUS = 50_000;
const CAPTURE_BONUS = 10_000;

const MAX_PHASE = 24;
const PHASE_WEIGHT = [0, 0, 1, 1, 2, 4, 0];
const MG_VALUE = [0, 82, 337, 365, 477, 1025, 0];
const EG_VALUE = [0, 94, 281, 297, 512, 936, 0];

const MG_PAWN = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [98, 134, 61, 95, 68, 126, 34, -11],
  [-6, 7, 26, 31, 65, 56, 25, -20],
  [-14, 13, 6, 21, 23, 12, 17, -23],
  [-27, -2, -5, 12, 17, 6, 10, -25],
  [-26, -4, -4, -10, 3, 3, 33, -12],
  [-35, -1, -20, -23, -15, 24, 38, -22],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const EG_PAWN = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [178, 173, 158, 134, 147, 132, 165, 187],
  [94, 100, 85, 67, 56, 53, 82, 84],
  [32, 24, 13, 5, -2, 4, 17, 17],
  [13, 9, -3, -7, -7, -8, 3, -1],
  [4, 7, -6, 1, 0, -5, -1, -8],
  [13, 8, 8, 10, 13, 0, 2, -7],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const MG_KNIGHT = [
  [-167, -89, -34, -49, 61, -97, -15, -107],
  [-73, -41, 72, 36, 23, 62, 7, -17],
  [-47, 60, 37, 65, 84, 129, 73, 44],
  [-9, 17, 19, 53, 37, 69, 18, 22],
  [-13, 4, 16, 13, 28, 19, 21, -8],
  [-23, -9, 12, 10, 19, 17, 25, -16],
  [-29, -53, -12, -3, -1, 18, -14, -19],
  [-105, -21, -58, -33, -17, -28, -19, -23],
];

const EG_KNIGHT = [
  [-58, -38, -13, -28, -31, -27, -63, -99],
  [-25, -8, -25, -2, -9, -25, -24, -52],
  [-24, -20, 10, 9, -1, -9, -19, -41],
  [-17, 3, 22, 22, 22, 11, 8, -18],
  [-18, -6, 16, 25, 16, 17, 4, -18],
  [-23, -3, -1, 15, 10, -3, -20, -22],
  [-42, -20, -10, -5, -2, -20, -23, -44],
  [-29, -51, -23, -15, -22, -18, -50, -64],
];

const MG_BISHOP = [
  [-29, 4, -82, -37, -25, -42, 7, -8],
  [-26, 16, -18, -13, 30, 59, 18, -47],
  [-16, 37, 43, 40, 35, 50, 37, -2],
  [-4, 5, 19, 50, 37, 37, 7, -2],
  [-6, 13, 13, 26, 34, 12, 10, 4],
  [0, 15, 15, 15, 14, 27, 18, 10],
  [4, 15, 16, 0, 7, 21, 33, 1],
  [-33, -3, -14, -21, -13, -12, -39, -21],
];

const EG_BISHOP = [
  [-14, -21, -11, -8, -7, -9, -17, -24],
  [-8, -4, 7, -12, -3, -13, -4, -14],
  [2, -8, 0, -1, -2, 6, 0, 4],
  [-3, 9, 12, 9, 14, 10, 3, 2],
  [-6, 3, 13, 19, 7, 10, -3, -9],
  [-12, -3, 8, 10, 13, 3, -7, -15],
  [-14, -18, -7, -1, 4, -9, -15, -27],
  [-23, -9, -23, -5, -9, -16, -5, -17],
];

const MG_ROOK = [
  [32, 42, 32, 51, 63, 9, 31, 43],
  [27, 32, 58, 62, 80, 67, 26, 44],
  [-5, 19, 26, 36, 17, 45, 61, 16],
  [-24, -11, 7, 26, 24, 35, -8, -20],
  [-36, -26, -12, -1, 9, -7, 6, -23],
  [-45, -25, -16, -17, 3, 0, -5, -33],
  [-44, -16, -20, -9, -1, 11, -6, -71],
  [-19, -13, 1, 17, 16, 7, -37, -26],
];

const EG_ROOK = [
  [13, 10, 18, 15, 12, 12, 8, 5],
  [11, 13, 13, 11, -3, 3, 8, 3],
  [7, 7, 7, 5, 4, -3, -5, -3],
  [4, 3, 13, 1, 2, 1, -1, 2],
  [3, 5, 8, 4, -5, -6, -8, -11],
  [-4, 0, -5, -1, -7, -12, -8, -16],
  [-6, -6, 0, 2, -9, -9, -11, -3],
  [-9, 2, 3, -1, -5, -13, 4, -20],
];

const MG_QUEEN = [
  [-28, 0, 29, 12, 59, 44, 43, 45],
  [-24, -39, -5, 1, -16, 57, 28, 54],
  [-13, -17, 7, 8, 29, 56, 47, 57],
  [-27, -27, -16, -16, -1, 17, -2, 1],
  [-9, -26, -9, -10, -2, -4, 3, -3],
  [-14, 2, -11, -2, -5, 2, 14, 5],
  [-35, -8, 11, 2, 8, 15, -3, 1],
  [-1, -18, -9, 10, -15, -25, -31, -50],
];

const EG_QUEEN = [
  [-9, 22, 22, 27, 27, 19, 10, 20],
  [-17, 20, 32, 41, 58, 25, 30, 0],
  [-20, 6, 9, 49, 47, 35, 19, 9],
  [3, 22, 24, 45, 57, 40, 57, 36],
  [-18, 28, 19, 47, 31, 34, 39, 23],
  [-16, -27, 15, 6, 9, 17, 10, 5],
  [-22, -23, -30, -16, -16, -23, -36, -32],
  [-33, -28, -22, -43, -5, -32, -20, -41],
];

const MG_KING = [
  [-65, 23, 16, -15, -56, -34, 2, 13],
  [29, -1, -20, -7, -8, -4, -38, -29],
  [-9, 24, 2, -16, -20, 6, 22, -22],
  [-17, -20, -12, -27, -30, -25, -14, -36],
  [-49, -1, -27, -39, -46, -44, -33, -51],
  [-14, -14, -22, -46, -44, -30, -15, -27],
  [1, 7, -8, -64, -43, -16, 9, 8],
  [-15, 36, 12, -54, 8, -28, 24, 14],
];

const EG_KING = [
  [-74, -35, -18, -18, -11, 15, 4, -17],
  [-12, 17, 14, 17, 17, 38, 23, 11],
  [10, 17, 23, 15, 20, 45, 44, 13],
  [-8, 22, 24, 27, 26, 33, 26, 3],
  [-18, -4, 21, 24, 27, 23, 9, -11],
  [-19, -3, 11, 21, 23, 16, 7, -9],
  [-27, -11, 4, 13, 14, 4, -5, -17],
  [-53, -33, -12, -1, -11, -14, -39, -58],
];

const MG_TABLES = [null, MG_PAWN, MG_KNIGHT, MG_BISHOP, MG_ROOK, MG_QUEEN, MG_KING];
const EG_TABLES = [null, EG_PAWN, EG_KNIGHT, EG_BISHOP, EG_ROOK, EG_QUEEN, EG_KING];

const KNIGHT_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];

const KING_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
];

const BISHOP_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];

const ROOK_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];

interface V1Move {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  promotion: number;
  isEnPassant: boolean;
  isCastling: boolean;
}

interface V1Board {
  squares: Int8Array; // 64 squares (row * 8 + col)
  whiteToMove: boolean;
  whiteKingSide: boolean;
  whiteQueenSide: boolean;
  blackKingSide: boolean;
  blackQueenSide: boolean;
  epRow: number;
  epCol: number;
  halfMoveClock: number;
  fullMoveNumber: number;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function squareName(r: number, c: number): string {
  return String.fromCharCode(97 + c) + String(8 - r);
}

function charToPiece(ch: string): number {
  switch (ch) {
    case "P": return WP;
    case "N": return WN;
    case "B": return WB;
    case "R": return WR;
    case "Q": return WQ;
    case "K": return WK;
    case "p": return BP;
    case "n": return BN;
    case "b": return BB;
    case "r": return BR;
    case "q": return BQ;
    case "k": return BK;
    default: return EMPTY;
  }
}

function loadFenBoard(fen: string): V1Board {
  const squares = new Int8Array(64);
  const parts = fen.trim().split(/\s+/);
  let row = 0;
  let col = 0;
  for (let i = 0; i < parts[0].length; i++) {
    const ch = parts[0][i];
    if (ch === "/") {
      row++;
      col = 0;
    } else if (ch >= "1" && ch <= "8") {
      col += Number(ch);
    } else {
      squares[row * 8 + col] = charToPiece(ch);
      col++;
    }
  }

  const whiteToMove = parts.length > 1 ? parts[1] === "w" : true;
  const castling = parts.length > 2 ? parts[2] : "-";
  const ep = parts.length > 3 ? parts[3] : "-";
  const epCol = ep !== "-" && ep.length >= 2 ? ep.charCodeAt(0) - 97 : -1;
  const epRow = ep !== "-" && ep.length >= 2 ? 8 - Number(ep[1]) : -1;

  return {
    squares,
    whiteToMove,
    whiteKingSide: castling.includes("K"),
    whiteQueenSide: castling.includes("Q"),
    blackKingSide: castling.includes("k"),
    blackQueenSide: castling.includes("q"),
    epRow,
    epCol,
    halfMoveClock: parts.length > 4 ? Number(parts[4]) || 0 : 0,
    fullMoveNumber: parts.length > 5 ? Number(parts[5]) || 1 : 1,
  };
}

function copyBoard(b: V1Board): V1Board {
  return {
    squares: new Int8Array(b.squares),
    whiteToMove: b.whiteToMove,
    whiteKingSide: b.whiteKingSide,
    whiteQueenSide: b.whiteQueenSide,
    blackKingSide: b.blackKingSide,
    blackQueenSide: b.blackQueenSide,
    epRow: b.epRow,
    epCol: b.epCol,
    halfMoveClock: b.halfMoveClock,
    fullMoveNumber: b.fullMoveNumber,
  };
}

function isSquareAttacked(b: V1Board, row: number, col: number, byWhite: boolean): boolean {
  const sq = b.squares;
  const pawnRow = byWhite ? row + 1 : row - 1;
  const enemyPawn = byWhite ? WP : BP;
  if (inBounds(pawnRow, col - 1) && sq[pawnRow * 8 + col - 1] === enemyPawn) return true;
  if (inBounds(pawnRow, col + 1) && sq[pawnRow * 8 + col + 1] === enemyPawn) return true;

  const enemyKnight = byWhite ? WN : BN;
  for (let i = 0; i < 8; i++) {
    const nr = row + KNIGHT_OFFSETS[i][0];
    const nc = col + KNIGHT_OFFSETS[i][1];
    if (inBounds(nr, nc) && sq[nr * 8 + nc] === enemyKnight) return true;
  }

  const enemyKing = byWhite ? WK : BK;
  for (let i = 0; i < 8; i++) {
    const nr = row + KING_OFFSETS[i][0];
    const nc = col + KING_OFFSETS[i][1];
    if (inBounds(nr, nc) && sq[nr * 8 + nc] === enemyKing) return true;
  }

  const enemyBishop = byWhite ? WB : BB;
  const enemyQueen = byWhite ? WQ : BQ;
  for (let i = 0; i < 4; i++) {
    let nr = row + BISHOP_DIRS[i][0];
    let nc = col + BISHOP_DIRS[i][1];
    while (inBounds(nr, nc)) {
      const p = sq[nr * 8 + nc];
      if (p !== EMPTY) {
        if (p === enemyBishop || p === enemyQueen) return true;
        break;
      }
      nr += BISHOP_DIRS[i][0];
      nc += BISHOP_DIRS[i][1];
    }
  }

  const enemyRook = byWhite ? WR : BR;
  for (let i = 0; i < 4; i++) {
    let nr = row + ROOK_DIRS[i][0];
    let nc = col + ROOK_DIRS[i][1];
    while (inBounds(nr, nc)) {
      const p = sq[nr * 8 + nc];
      if (p !== EMPTY) {
        if (p === enemyRook || p === enemyQueen) return true;
        break;
      }
      nr += ROOK_DIRS[i][0];
      nc += ROOK_DIRS[i][1];
    }
  }

  return false;
}

function isKingInCheck(b: V1Board, whiteKing: boolean): boolean {
  const kingPiece = whiteKing ? WK : BK;
  for (let i = 0; i < 64; i++) {
    if (b.squares[i] === kingPiece) {
      return isSquareAttacked(b, i >> 3, i & 7, !whiteKing);
    }
  }
  return false;
}

function makeMove(b: V1Board, m: V1Move): V1Board {
  const next = copyBoard(b);
  const sq = next.squares;
  const fromIdx = m.fromRow * 8 + m.fromCol;
  const toIdx = m.toRow * 8 + m.toCol;
  const piece = sq[fromIdx];
  const captured = sq[toIdx];

  sq[fromIdx] = EMPTY;
  sq[toIdx] = m.promotion !== EMPTY ? m.promotion : piece;

  if (m.isEnPassant) {
    sq[m.fromRow * 8 + m.toCol] = EMPTY;
  }

  if (m.isCastling) {
    if (m.toCol === 6) {
      sq[m.fromRow * 8 + 5] = sq[m.fromRow * 8 + 7];
      sq[m.fromRow * 8 + 7] = EMPTY;
    } else if (m.toCol === 2) {
      sq[m.fromRow * 8 + 3] = sq[m.fromRow * 8];
      sq[m.fromRow * 8] = EMPTY;
    }
  }

  next.epRow = -1;
  next.epCol = -1;
  if (Math.abs(piece) === 1 && Math.abs(m.toRow - m.fromRow) === 2) {
    next.epRow = (m.fromRow + m.toRow) >> 1;
    next.epCol = m.fromCol;
  }

  if (piece === WK) {
    next.whiteKingSide = false;
    next.whiteQueenSide = false;
  } else if (piece === BK) {
    next.blackKingSide = false;
    next.blackQueenSide = false;
  }

  if ((m.fromRow === 7 && m.fromCol === 7) || (m.toRow === 7 && m.toCol === 7)) {
    next.whiteKingSide = false;
  }
  if ((m.fromRow === 7 && m.fromCol === 0) || (m.toRow === 7 && m.toCol === 0)) {
    next.whiteQueenSide = false;
  }
  if ((m.fromRow === 0 && m.fromCol === 7) || (m.toRow === 0 && m.toCol === 7)) {
    next.blackKingSide = false;
  }
  if ((m.fromRow === 0 && m.fromCol === 0) || (m.toRow === 0 && m.toCol === 0)) {
    next.blackQueenSide = false;
  }

  if (Math.abs(piece) === 1 || captured !== EMPTY || m.isEnPassant) {
    next.halfMoveClock = 0;
  } else {
    next.halfMoveClock++;
  }

  if (!b.whiteToMove) {
    next.fullMoveNumber++;
  }
  next.whiteToMove = !b.whiteToMove;
  return next;
}

function addPromotions(
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number,
  white: boolean,
  moves: V1Move[]
): void {
  moves.push({ fromRow, fromCol, toRow, toCol, promotion: white ? WQ : BQ, isEnPassant: false, isCastling: false });
  moves.push({ fromRow, fromCol, toRow, toCol, promotion: white ? WR : BR, isEnPassant: false, isCastling: false });
  moves.push({ fromRow, fromCol, toRow, toCol, promotion: white ? WB : BB, isEnPassant: false, isCastling: false });
  moves.push({ fromRow, fromCol, toRow, toCol, promotion: white ? WN : BN, isEnPassant: false, isCastling: false });
}

function generatePseudoLegalMoves(b: V1Board, capturesOnly: boolean): V1Move[] {
  const moves: V1Move[] = [];
  const sq = b.squares;
  const white = b.whiteToMove;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = sq[r * 8 + c];
      if (piece === EMPTY) continue;
      if (white && piece < 0) continue;
      if (!white && piece > 0) continue;

      const absType = Math.abs(piece);
      if (absType === 1) {
        const dir = white ? -1 : 1;
        const startRow = white ? 6 : 1;
        const promoRow = white ? 0 : 7;
        const oneStep = r + dir;

        if (inBounds(oneStep, c) && sq[oneStep * 8 + c] === EMPTY) {
          if (oneStep === promoRow) {
            addPromotions(r, c, oneStep, c, white, moves);
          } else if (!capturesOnly) {
            moves.push({ fromRow: r, fromCol: c, toRow: oneStep, toCol: c, promotion: EMPTY, isEnPassant: false, isCastling: false });
          }

          if (!capturesOnly && r === startRow) {
            const twoStep = r + 2 * dir;
            if (sq[twoStep * 8 + c] === EMPTY) {
              moves.push({ fromRow: r, fromCol: c, toRow: twoStep, toCol: c, promotion: EMPTY, isEnPassant: false, isCastling: false });
            }
          }
        }

        for (let k = -1; k <= 1; k += 2) {
          const nc = c + k;
          if (!inBounds(oneStep, nc)) continue;
          const target = sq[oneStep * 8 + nc];
          const isEnemy = white ? target < 0 : target > 0;
          if (isEnemy) {
            if (oneStep === promoRow) {
              addPromotions(r, c, oneStep, nc, white, moves);
            } else {
              moves.push({ fromRow: r, fromCol: c, toRow: oneStep, toCol: nc, promotion: EMPTY, isEnPassant: false, isCastling: false });
            }
          } else if (oneStep === b.epRow && nc === b.epCol) {
            moves.push({ fromRow: r, fromCol: c, toRow: oneStep, toCol: nc, promotion: EMPTY, isEnPassant: true, isCastling: false });
          }
        }
      } else if (absType === 2) {
        for (let i = 0; i < 8; i++) {
          const nr = r + KNIGHT_OFFSETS[i][0];
          const nc = c + KNIGHT_OFFSETS[i][1];
          if (!inBounds(nr, nc)) continue;
          const target = sq[nr * 8 + nc];
          if ((target !== EMPTY && (white ? target < 0 : target > 0)) || (!capturesOnly && target === EMPTY)) {
            moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, promotion: EMPTY, isEnPassant: false, isCastling: false });
          }
        }
      } else if (absType === 3 || absType === 4 || absType === 5) {
        const dirs =
          absType === 3
            ? BISHOP_DIRS
            : absType === 4
              ? ROOK_DIRS
              : [...BISHOP_DIRS, ...ROOK_DIRS];
        for (let i = 0; i < dirs.length; i++) {
          let nr = r + dirs[i][0];
          let nc = c + dirs[i][1];
          while (inBounds(nr, nc)) {
            const target = sq[nr * 8 + nc];
            if (target === EMPTY) {
              if (!capturesOnly) {
                moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, promotion: EMPTY, isEnPassant: false, isCastling: false });
              }
            } else {
              if (white ? target < 0 : target > 0) {
                moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, promotion: EMPTY, isEnPassant: false, isCastling: false });
              }
              break;
            }
            nr += dirs[i][0];
            nc += dirs[i][1];
          }
        }
      } else if (absType === 6) {
        for (let i = 0; i < 8; i++) {
          const nr = r + KING_OFFSETS[i][0];
          const nc = c + KING_OFFSETS[i][1];
          if (!inBounds(nr, nc)) continue;
          const target = sq[nr * 8 + nc];
          if ((target !== EMPTY && (white ? target < 0 : target > 0)) || (!capturesOnly && target === EMPTY)) {
            moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, promotion: EMPTY, isEnPassant: false, isCastling: false });
          }
        }

        if (!capturesOnly) {
          if (white && r === 7 && c === 4) {
            if (
              b.whiteKingSide &&
              sq[61] === EMPTY &&
              sq[62] === EMPTY &&
              sq[63] === WR &&
              !isSquareAttacked(b, 7, 4, false) &&
              !isSquareAttacked(b, 7, 5, false) &&
              !isSquareAttacked(b, 7, 6, false)
            ) {
              moves.push({ fromRow: 7, fromCol: 4, toRow: 7, toCol: 6, promotion: EMPTY, isEnPassant: false, isCastling: true });
            }
            if (
              b.whiteQueenSide &&
              sq[59] === EMPTY &&
              sq[58] === EMPTY &&
              sq[57] === EMPTY &&
              sq[56] === WR &&
              !isSquareAttacked(b, 7, 4, false) &&
              !isSquareAttacked(b, 7, 3, false) &&
              !isSquareAttacked(b, 7, 2, false)
            ) {
              moves.push({ fromRow: 7, fromCol: 4, toRow: 7, toCol: 2, promotion: EMPTY, isEnPassant: false, isCastling: true });
            }
          } else if (!white && r === 0 && c === 4) {
            if (
              b.blackKingSide &&
              sq[5] === EMPTY &&
              sq[6] === EMPTY &&
              sq[7] === BR &&
              !isSquareAttacked(b, 0, 4, true) &&
              !isSquareAttacked(b, 0, 5, true) &&
              !isSquareAttacked(b, 0, 6, true)
            ) {
              moves.push({ fromRow: 0, fromCol: 4, toRow: 0, toCol: 6, promotion: EMPTY, isEnPassant: false, isCastling: true });
            }
            if (
              b.blackQueenSide &&
              sq[3] === EMPTY &&
              sq[2] === EMPTY &&
              sq[1] === EMPTY &&
              sq[0] === BR &&
              !isSquareAttacked(b, 0, 4, true) &&
              !isSquareAttacked(b, 0, 3, true) &&
              !isSquareAttacked(b, 0, 2, true)
            ) {
              moves.push({ fromRow: 0, fromCol: 4, toRow: 0, toCol: 2, promotion: EMPTY, isEnPassant: false, isCastling: true });
            }
          }
        }
      }
    }
  }

  return moves;
}

function generateLegalMoves(b: V1Board): V1Move[] {
  const pseudo = generatePseudoLegalMoves(b, false);
  const legal: V1Move[] = [];
  const side = b.whiteToMove;
  for (let i = 0; i < pseudo.length; i++) {
    const next = makeMove(b, pseudo[i]);
    if (!isKingInCheck(next, side)) {
      legal.push(pseudo[i]);
    }
  }
  return legal;
}

function pieceValue(piece: number): number {
  switch (Math.abs(piece)) {
    case WP: return PAWN_VAL;
    case WN: return KNIGHT_VAL;
    case WB: return BISHOP_VAL;
    case WR: return ROOK_VAL;
    case WQ: return QUEEN_VAL;
    default: return 0;
  }
}

function evaluateBoard(b: V1Board): number {
  let mgWhite = 0;
  let egWhite = 0;
  let phase = 0;
  const sq = b.squares;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = sq[r * 8 + c];
      if (piece === EMPTY) continue;

      const type = Math.abs(piece);
      phase += PHASE_WEIGHT[type];

      const tableRow = piece > 0 ? r : 7 - r;
      const mgTable = MG_TABLES[type]!;
      const egTable = EG_TABLES[type]!;
      const mg = MG_VALUE[type] + mgTable[tableRow][c];
      const eg = EG_VALUE[type] + egTable[tableRow][c];

      if (piece > 0) {
        mgWhite += mg;
        egWhite += eg;
      } else {
        mgWhite -= mg;
        egWhite -= eg;
      }
    }
  }

  const mgPhase = Math.min(phase, MAX_PHASE);
  const egPhase = MAX_PHASE - mgPhase;
  const whiteScore = Math.trunc((mgWhite * mgPhase + egWhite * egPhase) / MAX_PHASE);
  return b.whiteToMove ? whiteScore : -whiteScore;
}

function sameMove(a: V1Move | null, b: V1Move | null): boolean {
  if (!a || !b) return false;
  return (
    a.fromRow === b.fromRow &&
    a.fromCol === b.fromCol &&
    a.toRow === b.toRow &&
    a.toCol === b.toCol &&
    a.promotion === b.promotion
  );
}

function scoreMove(b: V1Board, m: V1Move, pvHint: V1Move | null): number {
  if (sameMove(m, pvHint)) return PV_BONUS;
  let score = 0;
  const attacker = b.squares[m.fromRow * 8 + m.fromCol];
  const victim = b.squares[m.toRow * 8 + m.toCol];

  if (victim !== EMPTY) {
    score += CAPTURE_BONUS + 10 * pieceValue(victim) - pieceValue(attacker);
  } else if (m.isEnPassant) {
    score += CAPTURE_BONUS + 10 * PAWN_VAL - PAWN_VAL;
  }

  if (m.promotion !== EMPTY) {
    score += PROMOTION_BONUS + pieceValue(m.promotion);
  }

  return score;
}

function orderMoves(b: V1Board, moves: V1Move[], pvHint: V1Move | null): void {
  const n = moves.length;
  if (n <= 1) return;
  const scores = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    scores[i] = scoreMove(b, moves[i], pvHint);
  }
  for (let i = 1; i < n; i++) {
    const keyMove = moves[i];
    const keyScore = scores[i];
    let j = i - 1;
    while (j >= 0 && scores[j] < keyScore) {
      moves[j + 1] = moves[j];
      scores[j + 1] = scores[j];
      j--;
    }
    moves[j + 1] = keyMove;
    scores[j + 1] = keyScore;
  }
}

export interface AnirudhV1Result {
  from: string;
  to: string;
  promotion?: PieceSymbol;
  san: string;
  evalCp: number;
  depth: number;
  nodes: number;
}

export function findBestMoveAnirudhV1(
  fen: string,
  options: { maxDepth?: number; softLimitMs?: number; hardLimitMs?: number } = {}
): AnirudhV1Result | null {
  const board = loadFenBoard(fen);
  const rootMoves = generateLegalMoves(board);
  if (rootMoves.length === 0) return null;

  const maxDepth = Math.min(Math.max(1, options.maxDepth ?? 7), MAX_DEPTH);
  const softLimitMs = options.softLimitMs ?? 550;
  const hardLimitMs = options.hardLimitMs ?? 1400;

  const startMs = performance.now();
  const hardDeadlineMs = startMs + hardLimitMs;

  let nodesSearched = 0;
  let timeExceeded = false;
  let allowAbort = false;

  const pvTable: Array<Array<V1Move | null>> = Array.from({ length: MAX_DEPTH + 1 }, () =>
    new Array<V1Move | null>(MAX_DEPTH + 1).fill(null)
  );
  const pvLength = new Int32Array(MAX_DEPTH + 1);
  const prevPv: Array<V1Move | null> = new Array<V1Move | null>(MAX_DEPTH + 1).fill(null);
  let prevPvLength = 0;

  const updatePv = (ply: number, bestMove: V1Move) => {
    pvTable[ply][ply] = bestMove;
    const childLen = ply + 1 < MAX_DEPTH ? pvLength[ply + 1] : ply + 1;
    for (let nextPly = ply + 1; nextPly < childLen; nextPly++) {
      pvTable[ply][nextPly] = pvTable[ply + 1][nextPly];
    }
    pvLength[ply] = Math.max(ply + 1, childLen);
  };

  const shouldStop = (): boolean => {
    if (!allowAbort) return false;
    if (timeExceeded) return true;
    if ((nodesSearched & 1023) === 0 && performance.now() >= hardDeadlineMs) {
      timeExceeded = true;
      return true;
    }
    return false;
  };

  const quiescence = (b: V1Board, alpha: number, beta: number, ply: number): number => {
    nodesSearched++;
    if (shouldStop()) return 0;
    if (ply >= MAX_DEPTH) return evaluateBoard(b);

    const inCheck = isKingInCheck(b, b.whiteToMove);
    let moves: V1Move[];
    let bestScore: number;
    let standPat = 0;

    if (inCheck) {
      moves = generateLegalMoves(b);
      if (moves.length === 0) return -MATE_SCORE + ply;
      if (b.halfMoveClock >= 100) return 0;
      bestScore = -INF;
    } else {
      if (b.halfMoveClock >= 100) return 0;
      standPat = evaluateBoard(b);
      if (standPat >= beta) return standPat;
      if (standPat > alpha) alpha = standPat;
      bestScore = standPat;
      moves = generatePseudoLegalMoves(b, true);
    }

    orderMoves(b, moves, null);

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (!inCheck && m.promotion === EMPTY) {
        const victim = b.squares[m.toRow * 8 + m.toCol];
        const gain = victim !== EMPTY ? pieceValue(victim) : PAWN_VAL;
        if (standPat + gain + 200 < alpha) continue;
      }

      const next = makeMove(b, m);
      if (!inCheck && isKingInCheck(next, b.whiteToMove)) continue;

      const score = -quiescence(next, -beta, -alpha, ply + 1);
      if (allowAbort && timeExceeded) return 0;

      if (score > bestScore) bestScore = score;
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) break;
      }
    }
    return bestScore;
  };

  const negamax = (
    b: V1Board,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
    followPv: boolean
  ): number => {
    if (ply < MAX_DEPTH) pvLength[ply] = ply;
    nodesSearched++;
    if (shouldStop()) return 0;

    if (ply >= MAX_DEPTH || depth === 0) {
      return quiescence(b, alpha, beta, ply);
    }

    const moves = generateLegalMoves(b);
    if (moves.length === 0) {
      if (isKingInCheck(b, b.whiteToMove)) return -MATE_SCORE + ply;
      return 0;
    }
    if (b.halfMoveClock >= 100) return 0;

    const pvHint = followPv && ply < prevPvLength ? prevPv[ply] : null;
    orderMoves(b, moves, pvHint);

    let bestScore = -INF;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const childFollowPv = followPv && pvHint !== null && sameMove(m, pvHint);
      const next = makeMove(b, m);
      const score = -negamax(next, depth - 1, -beta, -alpha, ply + 1, childFollowPv);
      if (allowAbort && timeExceeded) return 0;

      if (score > bestScore) bestScore = score;
      if (score > alpha) {
        alpha = score;
        updatePv(ply, m);
        if (alpha >= beta) break;
      }
    }
    return bestScore;
  };

  orderMoves(board, rootMoves, null);
  let completedBestMove = rootMoves[0];
  let completedBestScore = 0;
  let completedDepth = 1;

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (depth > 1 && (timeExceeded || performance.now() - startMs >= softLimitMs)) {
      break;
    }

    allowAbort = depth > 1;
    const pvHint = prevPvLength > 0 ? prevPv[0] : completedBestMove;
    orderMoves(board, rootMoves, pvHint);

    pvLength[0] = 0;
    let bestMoveThisDepth = rootMoves[0];
    let bestScoreThisDepth = -INF;
    let alpha = -INF;
    const beta = INF;

    for (let i = 0; i < rootMoves.length; i++) {
      const m = rootMoves[i];
      const followPv = prevPvLength > 1 && sameMove(m, pvHint);
      const next = makeMove(board, m);
      const score = -negamax(next, depth - 1, -beta, -alpha, 1, followPv);
      if (allowAbort && timeExceeded) break;

      if (score > bestScoreThisDepth) {
        bestScoreThisDepth = score;
        bestMoveThisDepth = m;
      }
      if (score > alpha) {
        alpha = score;
        updatePv(0, m);
      }
    }

    if (allowAbort && timeExceeded) break;

    completedBestMove = bestMoveThisDepth;
    completedBestScore = bestScoreThisDepth;
    completedDepth = depth;

    prevPvLength = pvLength[0];
    if (prevPvLength > 0) {
      for (let i = 0; i < prevPvLength; i++) {
        prevPv[i] = pvTable[0][i];
      }
    } else {
      prevPv[0] = completedBestMove;
      prevPvLength = 1;
    }

    if (Math.abs(completedBestScore) >= MATE_SCORE - MAX_DEPTH) break;
  }

  const from = squareName(completedBestMove.fromRow, completedBestMove.fromCol);
  const to = squareName(completedBestMove.toRow, completedBestMove.toCol);
  let promotion: PieceSymbol | undefined;
  switch (Math.abs(completedBestMove.promotion)) {
    case WQ: promotion = "q"; break;
    case WR: promotion = "r"; break;
    case WB: promotion = "b"; break;
    case WN: promotion = "n"; break;
  }

  let san = `${from}${to}`;
  try {
    const chess = new Chess(fen);
    const played = chess.move({ from, to, promotion: promotion || "q" });
    if (played) san = played.san;
  } catch {
    // keep UCI fallback
  }

  // Convert side-to-move score to White-perspective centipawns
  const evalCp = board.whiteToMove ? completedBestScore : -completedBestScore;

  return {
    from,
    to,
    promotion,
    san,
    evalCp,
    depth: completedDepth,
    nodes: nodesSearched,
  };
}

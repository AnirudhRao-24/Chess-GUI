import { Chess, PieceSymbol } from "chess.js";

/**
 * Faithful TypeScript port of AnirudhRao-24/Chess-Engine-v2 (~2672 CCRL Blitz Elo).
 * Features:
 * - Zero-allocation Int32Array[64] board with make/unmake & repetition history
 * - Exact 64-bit SplitMix64 Zobrist hashing (split uint32 hi/lo, zero BigInt overhead)
 * - Persistent Power-of-2 Transposition Table (main search + quiescence)
 * - Iterative Deepening, Aspiration Windows, PVS, SEE move splitting, Countermove +
 *   Capture History + History Malus, RFP, Razoring, NMP, ProbCut, IIR, LMR,
 *   Singular/Double/Negative Extensions + Multi-Cut, and QSearch with SEE + delta pruning
 * - Tapered PeSTO + safe mobility, outposts, pawn structure, king safety & tempo evaluation
 */

const EMPTY = 0;
const WP = 1,
  WN = 2,
  WB = 3,
  WR = 4,
  WQ = 5,
  WK = 6;
const BP = -1,
  BN = -2,
  BB = -3,
  BR = -4,
  BQ = -5,
  BK = -6;

const WK_CASTLE = 1;
const WQ_CASTLE = 2;
const BK_CASTLE = 4;
const BQ_CASTLE = 8;

const FLAG_EP = 1 << 16;
const FLAG_CASTLE = 1 << 17;
const FLAG_CAPTURE = 1 << 18;
const MOVE_NONE = 0;

const MATE_SCORE = 30000;
const MAX_DEPTH = 64;
const MATE_THRESHOLD = MATE_SCORE - MAX_DEPTH;
const INF = 50000;

const TT_MOVE_SCORE = 10_000_000;
const PV_MOVE_SCORE = 5_000_000;
const GOOD_CAP_BASE = 2_000_000;
const PROMO_BASE = 1_500_000;
const KILLER_1_SCORE = 900_000;
const KILLER_2_SCORE = 800_000;
const COUNTERMOVE_SCORE = 700_000;
const BAD_CAP_BASE = -500_000;
const MAX_HISTORY = 32_768;

const PAWN_VAL = 100;
const KNIGHT_VAL = 320;
const BISHOP_VAL = 330;
const ROOK_VAL = 500;
const QUEEN_VAL = 900;
const SEE_VALUES = [0, 100, 320, 330, 500, 900, 20000];

const MAX_PHASE = 24;
const PHASE_WEIGHT = [0, 0, 1, 1, 2, 4, 0];
const MG_VALUE = [0, 82, 337, 365, 477, 1025, 0];
const EG_VALUE = [0, 94, 281, 297, 512, 936, 0];

const BISHOP_PAIR_MG = 28;
const BISHOP_PAIR_EG = 42;
const DOUBLED_PAWN_MG = -10;
const DOUBLED_PAWN_EG = -16;
const ISOLATED_PAWN_MG = -12;
const ISOLATED_PAWN_EG = -16;
const PASSED_MG = [0, 5, 10, 18, 32, 55, 95, 0];
const PASSED_EG = [0, 10, 20, 35, 60, 100, 160, 0];
const ROOK_OPEN_MG = 20;
const ROOK_OPEN_EG = 10;
const ROOK_SEMIOPEN_MG = 10;
const ROOK_SEMIOPEN_EG = 5;
const ROOK_7TH_MG = 16;
const ROOK_7TH_EG = 22;
const SHIELD_CLOSE_MG = 12;
const SHIELD_FAR_MG = 6;
const KING_OPEN_FILE_MG = -14;
const CONNECTED_PAWN_MG = 8;
const CONNECTED_PAWN_EG = 10;
const BACKWARD_PAWN_MG = -8;
const BACKWARD_PAWN_EG = -10;
const OUTPOST_KNIGHT_MG = 22;
const OUTPOST_KNIGHT_EG = 14;
const OUTPOST_BISHOP_MG = 14;
const OUTPOST_BISHOP_EG = 8;
const BAD_BISHOP_MG = -3;
const BAD_BISHOP_EG = -4;
const TEMPO_BONUS = 14;

const MOB_KNIGHT_MG = 4,
  MOB_KNIGHT_EG = 4;
const MOB_BISHOP_MG = 5,
  MOB_BISHOP_EG = 5;
const MOB_ROOK_MG = 2,
  MOB_ROOK_EG = 4;
const MOB_QUEEN_MG = 1,
  MOB_QUEEN_EG = 2;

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

const KNIGHT_DR = [-2, -2, -1, -1, 1, 1, 2, 2];
const KNIGHT_DC = [-1, 1, -2, 2, -2, 2, -1, 1];
const KING_DR = [-1, -1, -1, 0, 0, 1, 1, 1];
const KING_DC = [-1, 0, 1, -1, 1, -1, 0, 1];
const DIAG_DR = [-1, -1, 1, 1];
const DIAG_DC = [-1, 1, -1, 1];
const ORTHO_DR = [-1, 1, 0, 0];
const ORTHO_DC = [0, 0, -1, 1];

const CASTLING_MASK = new Uint8Array(64).fill(0xf);
CASTLING_MASK[0] = 0xf ^ BQ_CASTLE;
CASTLING_MASK[4] = 0xf ^ (BK_CASTLE | BQ_CASTLE);
CASTLING_MASK[7] = 0xf ^ BK_CASTLE;
CASTLING_MASK[56] = 0xf ^ WQ_CASTLE;
CASTLING_MASK[60] = 0xf ^ (WK_CASTLE | WQ_CASTLE);
CASTLING_MASK[63] = 0xf ^ WK_CASTLE;

const LMR_TABLE: number[][] = Array.from({ length: 64 }, () => new Array(64).fill(0));
for (let d = 1; d < 64; d++) {
  for (let m = 1; m < 64; m++) {
    LMR_TABLE[d][m] = Math.trunc(0.75 + (Math.log(d) * Math.log(m)) / 2.25);
  }
}

// ---------------------------------------------------------------------------
// 64-bit SplitMix64 Zobrist keys split into (hi32, lo32) pairs for zero-alloc XOR
// ---------------------------------------------------------------------------
const PIECE_KEYS_LO = new Uint32Array(13 * 64);
const PIECE_KEYS_HI = new Uint32Array(13 * 64);
const CASTLE_KEYS_LO = new Uint32Array(16);
const CASTLE_KEYS_HI = new Uint32Array(16);
const EP_KEYS_LO = new Uint32Array(8);
const EP_KEYS_HI = new Uint32Array(8);
let SIDE_KEY_LO = 0;
let SIDE_KEY_HI = 0;

(function initZobrist() {
  const mulHi32 = (a: number, b: number): number => {
    const a0 = a & 0xffff,
      a1 = a >>> 16;
    const b0 = b & 0xffff,
      b1 = b >>> 16;
    const lo0 = Math.imul(a0, b0) >>> 0;
    const mid1 = Math.imul(a1, b0) >>> 0;
    const mid2 = Math.imul(a0, b1) >>> 0;
    const mid = (lo0 >>> 16) + (mid1 & 0xffff) + (mid2 & 0xffff);
    return ((mid1 >>> 16) + (mid2 >>> 16) + (mid >>> 16) + Math.imul(a1, b1)) >>> 0;
  };
  const mixStep = (zLo: number, zHi: number, shift: number, mLo: number, mHi: number): [number, number] => {
    const xLo = (zLo ^ ((zLo >>> shift) | (zHi << (32 - shift)))) >>> 0;
    const xHi = (zHi ^ (zHi >>> shift)) >>> 0;
    const pLo = Math.imul(xLo, mLo) >>> 0;
    const pHi = (mulHi32(xLo, mLo) + Math.imul(xHi, mLo) + Math.imul(xLo, mHi)) >>> 0;
    return [pLo, pHi];
  };

  let sLo = 0x7f4a7c15;
  let sHi = 0x9e3779b9;
  const nextRand = (out: [number, number]): void => {
    const lo = (sLo >>> 0) + 0x7f4a7c15;
    sLo = lo >>> 0;
    sHi = ((sHi >>> 0) + 0x9e3779b9 + (lo > 0xffffffff ? 1 : 0)) >>> 0;
    let [zLo, zHi] = mixStep(sLo, sHi, 30, 0x1ce4e5b9, 0xbf58476d);
    [zLo, zHi] = mixStep(zLo, zHi, 27, 0x133111eb, 0x94d049bb);
    out[0] = (zLo ^ ((zLo >>> 31) | (zHi << 1))) >>> 0;
    out[1] = (zHi ^ (zHi >>> 31)) >>> 0;
  };

  const tmp: [number, number] = [0, 0];
  for (let p = 0; p < 13; p++) {
    for (let sq = 0; sq < 64; sq++) {
      if (p === 6) continue;
      nextRand(tmp);
      const idx = p * 64 + sq;
      PIECE_KEYS_LO[idx] = tmp[0];
      PIECE_KEYS_HI[idx] = tmp[1];
    }
  }
  for (let c = 0; c < 16; c++) {
    nextRand(tmp);
    CASTLE_KEYS_LO[c] = tmp[0];
    CASTLE_KEYS_HI[c] = tmp[1];
  }
  for (let f = 0; f < 8; f++) {
    nextRand(tmp);
    EP_KEYS_LO[f] = tmp[0];
    EP_KEYS_HI[f] = tmp[1];
  }
  nextRand(tmp);
  SIDE_KEY_LO = tmp[0];
  SIDE_KEY_HI = tmp[1];
})();

// Move packing helpers (32-bit int matching Java Move.java)
function packMove(from: number, to: number, promo = 0, flags = 0): number {
  return from | (to << 6) | (promo << 12) | flags;
}
function moveFrom(m: number): number {
  return m & 0x3f;
}
function moveTo(m: number): number {
  return (m >>> 6) & 0x3f;
}
function movePromo(m: number): number {
  return (m >>> 12) & 0xf;
}
function isTacticalMove(m: number): boolean {
  return (m & (FLAG_CAPTURE | FLAG_EP)) !== 0 || movePromo(m) !== 0;
}

const MAX_HISTORY_PLY = 2048;

interface V2Board {
  squares: Int32Array;
  kingSq: Int32Array;
  nonPawnCount: Int32Array;
  whiteToMove: boolean;
  castlingRights: number;
  epSquare: number;
  halfMoveClock: number;
  fullMoveNumber: number;
  hashLo: number;
  hashHi: number;
  historyPly: number;
  histHashLo: Uint32Array;
  histHashHi: Uint32Array;
  histCastling: Uint8Array;
  histEp: Int8Array;
  histHalfMove: Int32Array;
  histCaptured: Int8Array;
}

function charToPiece(ch: string): number {
  switch (ch) {
    case "P":
      return WP;
    case "N":
      return WN;
    case "B":
      return WB;
    case "R":
      return WR;
    case "Q":
      return WQ;
    case "K":
      return WK;
    case "p":
      return BP;
    case "n":
      return BN;
    case "b":
      return BB;
    case "r":
      return BR;
    case "q":
      return BQ;
    case "k":
      return BK;
    default:
      return EMPTY;
  }
}

function createV2Board(fen: string): V2Board {
  const b: V2Board = {
    squares: new Int32Array(64),
    kingSq: new Int32Array([-1, -1]),
    nonPawnCount: new Int32Array([0, 0]),
    whiteToMove: true,
    castlingRights: 0,
    epSquare: -1,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    hashLo: 0,
    hashHi: 0,
    historyPly: 0,
    histHashLo: new Uint32Array(MAX_HISTORY_PLY),
    histHashHi: new Uint32Array(MAX_HISTORY_PLY),
    histCastling: new Uint8Array(MAX_HISTORY_PLY),
    histEp: new Int8Array(MAX_HISTORY_PLY).fill(-1),
    histHalfMove: new Int32Array(MAX_HISTORY_PLY),
    histCaptured: new Int8Array(MAX_HISTORY_PLY),
  };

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
      const piece = charToPiece(ch);
      const sq = (row << 3) | col;
      b.squares[sq] = piece;
      if (piece === WK) b.kingSq[1] = sq;
      else if (piece === BK) b.kingSq[0] = sq;
      else if (piece !== EMPTY) {
        const type = Math.abs(piece);
        if (type >= WN && type <= WQ) {
          b.nonPawnCount[piece > 0 ? 1 : 0]++;
        }
      }
      col++;
    }
  }

  if (parts.length > 1) b.whiteToMove = parts[1] === "w";
  if (parts.length > 2 && parts[2] !== "-") {
    if (parts[2].includes("K")) b.castlingRights |= WK_CASTLE;
    if (parts[2].includes("Q")) b.castlingRights |= WQ_CASTLE;
    if (parts[2].includes("k")) b.castlingRights |= BK_CASTLE;
    if (parts[2].includes("q")) b.castlingRights |= BQ_CASTLE;
  }
  if (parts.length > 3 && parts[3] !== "-") {
    const epCol = parts[3].charCodeAt(0) - 97;
    const epRow = 8 - Number(parts[3][1]);
    b.epSquare = (epRow << 3) | epCol;
  }
  if (parts.length > 4) b.halfMoveClock = parseInt(parts[4], 10) || 0;
  if (parts.length > 5) b.fullMoveNumber = parseInt(parts[5], 10) || 1;

  let hLo = 0;
  let hHi = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = b.squares[sq];
    if (p !== EMPTY) {
      const idx = (p + 6) * 64 + sq;
      hLo = (hLo ^ PIECE_KEYS_LO[idx]) >>> 0;
      hHi = (hHi ^ PIECE_KEYS_HI[idx]) >>> 0;
    }
  }
  hLo = (hLo ^ CASTLE_KEYS_LO[b.castlingRights]) >>> 0;
  hHi = (hHi ^ CASTLE_KEYS_HI[b.castlingRights]) >>> 0;
  if (b.epSquare !== -1) {
    hLo = (hLo ^ EP_KEYS_LO[b.epSquare & 7]) >>> 0;
    hHi = (hHi ^ EP_KEYS_HI[b.epSquare & 7]) >>> 0;
  }
  if (!b.whiteToMove) {
    hLo = (hLo ^ SIDE_KEY_LO) >>> 0;
    hHi = (hHi ^ SIDE_KEY_HI) >>> 0;
  }
  b.hashLo = hLo;
  b.hashHi = hHi;
  return b;
}

function isRepetition(b: V2Board): boolean {
  const limit = Math.max(0, b.historyPly - b.halfMoveClock);
  for (let i = b.historyPly - 2; i >= limit; i -= 2) {
    if (b.histHashLo[i] === b.hashLo && b.histHashHi[i] === b.hashHi) {
      return true;
    }
  }
  return false;
}

function isSquareAttacked(b: V2Board, sq: number, byWhite: boolean): boolean {
  const row = sq >>> 3;
  const col = sq & 7;
  const sqs = b.squares;

  const pawnRow = byWhite ? row + 1 : row - 1;
  const enemyPawn = byWhite ? WP : BP;
  if ((pawnRow & ~7) === 0) {
    if (col - 1 >= 0 && sqs[(pawnRow << 3) | (col - 1)] === enemyPawn) return true;
    if (col + 1 <= 7 && sqs[(pawnRow << 3) | (col + 1)] === enemyPawn) return true;
  }

  const enemyKnight = byWhite ? WN : BN;
  for (let k = 0; k < 8; k++) {
    const nr = row + KNIGHT_DR[k];
    const nc = col + KNIGHT_DC[k];
    if ((nr & ~7) === 0 && (nc & ~7) === 0 && sqs[(nr << 3) | nc] === enemyKnight) return true;
  }

  const enemyKing = byWhite ? WK : BK;
  for (let k = 0; k < 8; k++) {
    const nr = row + KING_DR[k];
    const nc = col + KING_DC[k];
    if ((nr & ~7) === 0 && (nc & ~7) === 0 && sqs[(nr << 3) | nc] === enemyKing) return true;
  }

  const enemyBishop = byWhite ? WB : BB;
  const enemyQueen = byWhite ? WQ : BQ;
  for (let d = 0; d < 4; d++) {
    const dr = DIAG_DR[d];
    const dc = DIAG_DC[d];
    let nr = row + dr;
    let nc = col + dc;
    while ((nr & ~7) === 0 && (nc & ~7) === 0) {
      const p = sqs[(nr << 3) | nc];
      if (p !== EMPTY) {
        if (p === enemyBishop || p === enemyQueen) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  const enemyRook = byWhite ? WR : BR;
  for (let d = 0; d < 4; d++) {
    const dr = ORTHO_DR[d];
    const dc = ORTHO_DC[d];
    let nr = row + dr;
    let nc = col + dc;
    while ((nr & ~7) === 0 && (nc & ~7) === 0) {
      const p = sqs[(nr << 3) | nc];
      if (p !== EMPTY) {
        if (p === enemyRook || p === enemyQueen) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

function isKingInCheck(b: V2Board, whiteKing: boolean): boolean {
  const kSq = b.kingSq[whiteKing ? 1 : 0];
  return kSq >= 0 && isSquareAttacked(b, kSq, !whiteKing);
}

function addPromotions(from: number, to: number, flags: number, moves: Int32Array, idx: number): number {
  moves[idx++] = packMove(from, to, WQ, flags);
  moves[idx++] = packMove(from, to, WR, flags);
  moves[idx++] = packMove(from, to, WB, flags);
  moves[idx++] = packMove(from, to, WN, flags);
  return idx;
}

function generatePseudoMoves(b: V2Board, moves: Int32Array, capturesOnly: boolean): number {
  let idx = 0;
  const white = b.whiteToMove;
  const sqs = b.squares;

  for (let sq = 0; sq < 64; sq++) {
    const piece = sqs[sq];
    if (piece === EMPTY) continue;
    if (white ? piece < 0 : piece > 0) continue;

    const r = sq >>> 3;
    const c = sq & 7;
    const absType = piece > 0 ? piece : -piece;

    if (absType === WP) {
      const dir = white ? -1 : 1;
      const startRow = white ? 6 : 1;
      const promoRow = white ? 0 : 7;
      const oneStep = r + dir;

      if ((oneStep & ~7) === 0) {
        const to = (oneStep << 3) | c;
        if (sqs[to] === EMPTY) {
          if (oneStep === promoRow) {
            idx = addPromotions(sq, to, 0, moves, idx);
          } else if (!capturesOnly) {
            moves[idx++] = packMove(sq, to);
          }
          if (!capturesOnly && r === startRow) {
            const twoTo = ((r + 2 * dir) << 3) | c;
            if (sqs[twoTo] === EMPTY) {
              moves[idx++] = packMove(sq, twoTo);
            }
          }
        }

        if (c > 0) {
          const capL = (oneStep << 3) | (c - 1);
          const t = sqs[capL];
          if (white ? t < 0 : t > 0) {
            idx = oneStep === promoRow ? addPromotions(sq, capL, FLAG_CAPTURE, moves, idx) : ((moves[idx++] = packMove(sq, capL, 0, FLAG_CAPTURE)), idx);
          } else if (capL === b.epSquare) {
            moves[idx++] = packMove(sq, capL, 0, FLAG_EP | FLAG_CAPTURE);
          }
        }
        if (c < 7) {
          const capR = (oneStep << 3) | (c + 1);
          const t = sqs[capR];
          if (white ? t < 0 : t > 0) {
            idx = oneStep === promoRow ? addPromotions(sq, capR, FLAG_CAPTURE, moves, idx) : ((moves[idx++] = packMove(sq, capR, 0, FLAG_CAPTURE)), idx);
          } else if (capR === b.epSquare) {
            moves[idx++] = packMove(sq, capR, 0, FLAG_EP | FLAG_CAPTURE);
          }
        }
      }
    } else if (absType === WN) {
      for (let k = 0; k < 8; k++) {
        const nr = r + KNIGHT_DR[k];
        const nc = c + KNIGHT_DC[k];
        if ((nr & ~7) !== 0 || (nc & ~7) !== 0) continue;
        const to = (nr << 3) | nc;
        const t = sqs[to];
        if (t !== EMPTY) {
          if (white ? t < 0 : t > 0) moves[idx++] = packMove(sq, to, 0, FLAG_CAPTURE);
        } else if (!capturesOnly) {
          moves[idx++] = packMove(sq, to);
        }
      }
    } else if (absType === WB || absType === WR || absType === WQ) {
      if (absType !== WR) {
        for (let d = 0; d < 4; d++) {
          const dr = DIAG_DR[d];
          const dc = DIAG_DC[d];
          let nr = r + dr;
          let nc = c + dc;
          while ((nr & ~7) === 0 && (nc & ~7) === 0) {
            const to = (nr << 3) | nc;
            const t = sqs[to];
            if (t === EMPTY) {
              if (!capturesOnly) moves[idx++] = packMove(sq, to);
            } else {
              if (white ? t < 0 : t > 0) moves[idx++] = packMove(sq, to, 0, FLAG_CAPTURE);
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      }
      if (absType !== WB) {
        for (let d = 0; d < 4; d++) {
          const dr = ORTHO_DR[d];
          const dc = ORTHO_DC[d];
          let nr = r + dr;
          let nc = c + dc;
          while ((nr & ~7) === 0 && (nc & ~7) === 0) {
            const to = (nr << 3) | nc;
            const t = sqs[to];
            if (t === EMPTY) {
              if (!capturesOnly) moves[idx++] = packMove(sq, to);
            } else {
              if (white ? t < 0 : t > 0) moves[idx++] = packMove(sq, to, 0, FLAG_CAPTURE);
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      }
    } else {
      for (let k = 0; k < 8; k++) {
        const nr = r + KING_DR[k];
        const nc = c + KING_DC[k];
        if ((nr & ~7) !== 0 || (nc & ~7) !== 0) continue;
        const to = (nr << 3) | nc;
        const t = sqs[to];
        if (t !== EMPTY) {
          if (white ? t < 0 : t > 0) moves[idx++] = packMove(sq, to, 0, FLAG_CAPTURE);
        } else if (!capturesOnly) {
          moves[idx++] = packMove(sq, to);
        }
      }
      if (!capturesOnly) {
        if (white && sq === 60) {
          if (
            (b.castlingRights & WK_CASTLE) !== 0 &&
            sqs[61] === EMPTY &&
            sqs[62] === EMPTY &&
            sqs[63] === WR &&
            !isSquareAttacked(b, 60, false) &&
            !isSquareAttacked(b, 61, false) &&
            !isSquareAttacked(b, 62, false)
          ) {
            moves[idx++] = packMove(60, 62, 0, FLAG_CASTLE);
          }
          if (
            (b.castlingRights & WQ_CASTLE) !== 0 &&
            sqs[59] === EMPTY &&
            sqs[58] === EMPTY &&
            sqs[57] === EMPTY &&
            sqs[56] === WR &&
            !isSquareAttacked(b, 60, false) &&
            !isSquareAttacked(b, 59, false) &&
            !isSquareAttacked(b, 58, false)
          ) {
            moves[idx++] = packMove(60, 58, 0, FLAG_CASTLE);
          }
        } else if (!white && sq === 4) {
          if (
            (b.castlingRights & BK_CASTLE) !== 0 &&
            sqs[5] === EMPTY &&
            sqs[6] === EMPTY &&
            sqs[7] === BR &&
            !isSquareAttacked(b, 4, true) &&
            !isSquareAttacked(b, 5, true) &&
            !isSquareAttacked(b, 6, true)
          ) {
            moves[idx++] = packMove(4, 6, 0, FLAG_CASTLE);
          }
          if (
            (b.castlingRights & BQ_CASTLE) !== 0 &&
            sqs[3] === EMPTY &&
            sqs[2] === EMPTY &&
            sqs[1] === EMPTY &&
            sqs[0] === BR &&
            !isSquareAttacked(b, 4, true) &&
            !isSquareAttacked(b, 3, true) &&
            !isSquareAttacked(b, 2, true)
          ) {
            moves[idx++] = packMove(4, 2, 0, FLAG_CASTLE);
          }
        }
      }
    }
  }
  return idx;
}

function makeMove(b: V2Board, move: number): void {
  const ply = b.historyPly++;
  b.histHashLo[ply] = b.hashLo;
  b.histHashHi[ply] = b.hashHi;
  b.histCastling[ply] = b.castlingRights;
  b.histEp[ply] = b.epSquare;
  b.histHalfMove[ply] = b.halfMoveClock;

  const from = moveFrom(move);
  const to = moveTo(move);
  const promo = movePromo(move);
  const isEp = (move & FLAG_EP) !== 0;
  const isCastle = (move & FLAG_CASTLE) !== 0;

  const piece = b.squares[from];
  const captured = b.squares[to];
  b.histCaptured[ply] = captured;

  let hLo = b.hashLo;
  let hHi = b.hashHi;

  if (b.epSquare !== -1) {
    hLo ^= EP_KEYS_LO[b.epSquare & 7];
    hHi ^= EP_KEYS_HI[b.epSquare & 7];
  }
  hLo ^= CASTLE_KEYS_LO[b.castlingRights];
  hHi ^= CASTLE_KEYS_HI[b.castlingRights];

  const fIdx = (piece + 6) * 64 + from;
  hLo ^= PIECE_KEYS_LO[fIdx];
  hHi ^= PIECE_KEYS_HI[fIdx];
  b.squares[from] = EMPTY;

  if (captured !== EMPTY) {
    const cIdx = (captured + 6) * 64 + to;
    hLo ^= PIECE_KEYS_LO[cIdx];
    hHi ^= PIECE_KEYS_HI[cIdx];
    const capType = Math.abs(captured);
    if (capType >= WN && capType <= WQ) {
      b.nonPawnCount[captured > 0 ? 1 : 0]--;
    }
  }

  let placed = piece;
  if (promo !== 0) {
    placed = b.whiteToMove ? promo : -promo;
    b.nonPawnCount[b.whiteToMove ? 1 : 0]++;
  }
  b.squares[to] = placed;
  const tIdx = (placed + 6) * 64 + to;
  hLo ^= PIECE_KEYS_LO[tIdx];
  hHi ^= PIECE_KEYS_HI[tIdx];

  if (piece === WK) b.kingSq[1] = to;
  else if (piece === BK) b.kingSq[0] = to;

  if (isEp) {
    const capSq = b.whiteToMove ? to + 8 : to - 8;
    const epPawn = b.squares[capSq];
    const epIdx = (epPawn + 6) * 64 + capSq;
    hLo ^= PIECE_KEYS_LO[epIdx];
    hHi ^= PIECE_KEYS_HI[epIdx];
    b.squares[capSq] = EMPTY;
  }

  if (isCastle) {
    const rookFrom = (to & 7) === 6 ? to + 1 : to - 2;
    const rookTo = (to & 7) === 6 ? to - 1 : to + 1;
    const rook = b.squares[rookFrom];
    const rfIdx = (rook + 6) * 64 + rookFrom;
    const rtIdx = (rook + 6) * 64 + rookTo;
    hLo ^= PIECE_KEYS_LO[rfIdx] ^ PIECE_KEYS_LO[rtIdx];
    hHi ^= PIECE_KEYS_HI[rfIdx] ^ PIECE_KEYS_HI[rtIdx];
    b.squares[rookFrom] = EMPTY;
    b.squares[rookTo] = rook;
  }

  b.epSquare = -1;
  if (Math.abs(piece) === WP && Math.abs(to - from) === 16) {
    b.epSquare = (from + to) >>> 1;
    hLo ^= EP_KEYS_LO[b.epSquare & 7];
    hHi ^= EP_KEYS_HI[b.epSquare & 7];
  }

  b.castlingRights &= CASTLING_MASK[from] & CASTLING_MASK[to];
  hLo ^= CASTLE_KEYS_LO[b.castlingRights];
  hHi ^= CASTLE_KEYS_HI[b.castlingRights];

  if (Math.abs(piece) === WP || captured !== EMPTY || isEp) {
    b.halfMoveClock = 0;
  } else {
    b.halfMoveClock++;
  }
  if (!b.whiteToMove) b.fullMoveNumber++;
  b.whiteToMove = !b.whiteToMove;
  b.hashLo = (hLo ^ SIDE_KEY_LO) >>> 0;
  b.hashHi = (hHi ^ SIDE_KEY_HI) >>> 0;
}

function unmakeMove(b: V2Board, move: number): void {
  const ply = --b.historyPly;
  b.whiteToMove = !b.whiteToMove;
  if (!b.whiteToMove) b.fullMoveNumber--;

  const from = moveFrom(move);
  const to = moveTo(move);
  const promo = movePromo(move);
  const isEp = (move & FLAG_EP) !== 0;
  const isCastle = (move & FLAG_CASTLE) !== 0;

  let movedPiece = b.squares[to];
  if (promo !== 0) {
    b.nonPawnCount[b.whiteToMove ? 1 : 0]--;
    movedPiece = b.whiteToMove ? WP : BP;
  }
  b.squares[from] = movedPiece;
  const captured = b.histCaptured[ply];
  b.squares[to] = captured;

  if (captured !== EMPTY) {
    const capType = Math.abs(captured);
    if (capType >= WN && capType <= WQ) {
      b.nonPawnCount[captured > 0 ? 1 : 0]++;
    }
  }

  if (movedPiece === WK) b.kingSq[1] = from;
  else if (movedPiece === BK) b.kingSq[0] = from;

  if (isEp) {
    const capSq = b.whiteToMove ? to + 8 : to - 8;
    b.squares[capSq] = b.whiteToMove ? BP : WP;
  }

  if (isCastle) {
    const rookFrom = (to & 7) === 6 ? to + 1 : to - 2;
    const rookTo = (to & 7) === 6 ? to - 1 : to + 1;
    const rook = b.squares[rookTo];
    b.squares[rookTo] = EMPTY;
    b.squares[rookFrom] = rook;
  }

  b.castlingRights = b.histCastling[ply];
  b.epSquare = b.histEp[ply];
  b.halfMoveClock = b.histHalfMove[ply];
  b.hashLo = b.histHashLo[ply];
  b.hashHi = b.histHashHi[ply];
}

function makeNullMove(b: V2Board): void {
  const ply = b.historyPly++;
  b.histHashLo[ply] = b.hashLo;
  b.histHashHi[ply] = b.hashHi;
  b.histCastling[ply] = b.castlingRights;
  b.histEp[ply] = b.epSquare;
  b.histHalfMove[ply] = b.halfMoveClock;
  b.histCaptured[ply] = EMPTY;

  let hLo = b.hashLo;
  let hHi = b.hashHi;
  if (b.epSquare !== -1) {
    hLo ^= EP_KEYS_LO[b.epSquare & 7];
    hHi ^= EP_KEYS_HI[b.epSquare & 7];
    b.epSquare = -1;
  }
  b.halfMoveClock = 0;
  b.whiteToMove = !b.whiteToMove;
  b.hashLo = (hLo ^ SIDE_KEY_LO) >>> 0;
  b.hashHi = (hHi ^ SIDE_KEY_HI) >>> 0;
}

function unmakeNullMove(b: V2Board): void {
  const ply = --b.historyPly;
  b.whiteToMove = !b.whiteToMove;
  b.epSquare = b.histEp[ply];
  b.halfMoveClock = b.histHalfMove[ply];
  b.hashLo = b.histHashLo[ply];
  b.hashHi = b.histHashHi[ply];
}

// ---------------------------------------------------------------------------
// Evaluator (faithful v2/Evaluator.java)
// ---------------------------------------------------------------------------
const wpCountBuf = new Int32Array(8);
const bpCountBuf = new Int32Array(8);
const wpMaxRowBuf = new Int32Array(8);
const bpMinRowBuf = new Int32Array(8);
const wpMinRowBuf = new Int32Array(8);
const bpMaxRowBuf = new Int32Array(8);

function isWhiteOutpostSafe(r: number, c: number, bpMinRow: Int32Array): boolean {
  if (c > 0 && bpMinRow[c - 1] < r) return false;
  if (c < 7 && bpMinRow[c + 1] < r) return false;
  return true;
}

function isBlackOutpostSafe(r: number, c: number, wpMaxRow: Int32Array): boolean {
  if (c > 0 && wpMaxRow[c - 1] > r) return false;
  if (c < 7 && wpMaxRow[c + 1] > r) return false;
  return true;
}

function isPassedWhite(r: number, c: number, bpMinRow: Int32Array): boolean {
  const left = c > 0 ? c - 1 : 0;
  const right = c < 7 ? c + 1 : 7;
  for (let f = left; f <= right; f++) {
    if (bpMinRow[f] < r) return false;
  }
  return true;
}

function isPassedBlack(r: number, c: number, wpMaxRow: Int32Array): boolean {
  const left = c > 0 ? c - 1 : 0;
  const right = c < 7 ? c + 1 : 7;
  for (let f = left; f <= right; f++) {
    if (wpMaxRow[f] > r) return false;
  }
  return true;
}

function evalKingSafety(b: V2Board, kingSq: number, white: boolean, ownPawnCount: Int32Array): number {
  if (kingSq < 0) return 0;
  const kr = kingSq >>> 3;
  const kc = kingSq & 7;
  let score = 0;

  if (ownPawnCount[kc] === 0) {
    score += KING_OPEN_FILE_MG;
  }

  if (white ? kr >= 6 : kr <= 1) {
    const dir = white ? -1 : 1;
    const ownPawn = white ? WP : BP;
    const r1 = kr + dir;
    const r2 = kr + 2 * dir;
    const left = kc > 0 ? kc - 1 : 0;
    const right = kc < 7 ? kc + 1 : 7;
    for (let f = left; f <= right; f++) {
      if ((r1 & ~7) === 0 && b.squares[(r1 << 3) | f] === ownPawn) {
        score += SHIELD_CLOSE_MG;
      } else if ((r2 & ~7) === 0 && b.squares[(r2 << 3) | f] === ownPawn) {
        score += SHIELD_FAR_MG;
      }
    }
  }
  return score;
}

function pieceValue(piece: number): number {
  switch (Math.abs(piece)) {
    case WP:
      return PAWN_VAL;
    case WN:
      return KNIGHT_VAL;
    case WB:
      return BISHOP_VAL;
    case WR:
      return ROOK_VAL;
    case WQ:
      return QUEEN_VAL;
    default:
      return 0;
  }
}

function evaluateV2(b: V2Board): number {
  let mgWhite = 0;
  let egWhite = 0;
  let phase = 0;

  let whiteBishops = 0;
  let blackBishops = 0;
  let wBishopLight = 0,
    wBishopDark = 0;
  let bBishopLight = 0,
    bBishopDark = 0;
  let wLightPawns = 0,
    wDarkPawns = 0;
  let bLightPawns = 0,
    bDarkPawns = 0;

  for (let i = 0; i < 8; i++) {
    wpCountBuf[i] = 0;
    bpCountBuf[i] = 0;
    wpMaxRowBuf[i] = -1;
    bpMinRowBuf[i] = 8;
    wpMinRowBuf[i] = 8;
    bpMaxRowBuf[i] = -1;
  }

  // Split 64-bit pawn masks into lo (squares 0..31) & hi (squares 32..63)
  let wpLo = 0,
    wpHi = 0;
  let bpLo = 0,
    bpHi = 0;
  const sqs = b.squares;

  for (let sq = 0; sq < 64; sq++) {
    const piece = sqs[sq];
    if (piece === EMPTY) continue;

    const r = sq >>> 3;
    const c = sq & 7;
    const type = piece > 0 ? piece : -piece;
    phase += PHASE_WEIGHT[type];

    const tableRow = piece > 0 ? r : 7 - r;
    const mg = MG_VALUE[type] + MG_TABLES[type]![tableRow][c];
    const eg = EG_VALUE[type] + EG_TABLES[type]![tableRow][c];
    const lightSq = ((r + c) & 1) === 0;

    if (piece > 0) {
      mgWhite += mg;
      egWhite += eg;
      if (type === WP) {
        if (sq < 32) wpLo |= 1 << sq;
        else wpHi |= 1 << (sq - 32);
        wpCountBuf[c]++;
        if (r > wpMaxRowBuf[c]) wpMaxRowBuf[c] = r;
        if (r < wpMinRowBuf[c]) wpMinRowBuf[c] = r;
        if (lightSq) wLightPawns++;
        else wDarkPawns++;
      } else if (type === WB) {
        whiteBishops++;
        if (lightSq) wBishopLight++;
        else wBishopDark++;
      }
    } else {
      mgWhite -= mg;
      egWhite -= eg;
      if (type === WP) {
        if (sq < 32) bpLo |= 1 << sq;
        else bpHi |= 1 << (sq - 32);
        bpCountBuf[c]++;
        if (r < bpMinRowBuf[c]) bpMinRowBuf[c] = r;
        if (r > bpMaxRowBuf[c]) bpMaxRowBuf[c] = r;
        if (lightSq) bLightPawns++;
        else bDarkPawns++;
      } else if (type === WB) {
        blackBishops++;
        if (lightSq) bBishopLight++;
        else bBishopDark++;
      }
    }
  }

  // Compute pawn attack masks split in (lo, hi) matching Java:
  // wpAtk = ((wp & ~FILE_A) >>> 9) | ((wp & ~FILE_H) >>> 7)
  // bpAtk = ((bp & ~FILE_A) << 7) | ((bp & ~FILE_H) << 9)
  const NOT_FA_32 = 0xfefefefe | 0;
  const NOT_FH_32 = 0x7f7f7f7f | 0;
  const wpNALo = wpLo & NOT_FA_32;
  const wpNAHi = wpHi & NOT_FA_32;
  const wpNHLo = wpLo & NOT_FH_32;
  const wpNHHi = wpHi & NOT_FH_32;
  const wpAtkLo = ((wpNALo >>> 9) | (wpNAHi << 23) | (wpNHLo >>> 7) | (wpNHHi << 25)) >>> 0;
  const wpAtkHi = ((wpNAHi >>> 9) | (wpNHHi >>> 7)) >>> 0;

  const bpNALo = bpLo & NOT_FA_32;
  const bpNAHi = bpHi & NOT_FA_32;
  const bpNHLo = bpLo & NOT_FH_32;
  const bpNHHi = bpHi & NOT_FH_32;
  const bpAtkLo = ((bpNALo << 7) | (bpNHLo << 9)) >>> 0;
  const bpAtkHi = ((bpNAHi << 7) | (bpNALo >>> 25) | (bpNHHi << 9) | (bpNHLo >>> 23)) >>> 0;

  if (whiteBishops >= 2) {
    mgWhite += BISHOP_PAIR_MG;
    egWhite += BISHOP_PAIR_EG;
  }
  if (blackBishops >= 2) {
    mgWhite -= BISHOP_PAIR_MG;
    egWhite -= BISHOP_PAIR_EG;
  }
  mgWhite += wBishopLight * wLightPawns * BAD_BISHOP_MG + wBishopDark * wDarkPawns * BAD_BISHOP_MG;
  egWhite += wBishopLight * wLightPawns * BAD_BISHOP_EG + wBishopDark * wDarkPawns * BAD_BISHOP_EG;
  mgWhite -= bBishopLight * bLightPawns * BAD_BISHOP_MG + bBishopDark * bDarkPawns * BAD_BISHOP_MG;
  egWhite -= bBishopLight * bLightPawns * BAD_BISHOP_EG + bBishopDark * bDarkPawns * BAD_BISHOP_EG;

  for (let c = 0; c < 8; c++) {
    if (wpCountBuf[c] > 1) {
      mgWhite += (wpCountBuf[c] - 1) * DOUBLED_PAWN_MG;
      egWhite += (wpCountBuf[c] - 1) * DOUBLED_PAWN_EG;
    }
    if (bpCountBuf[c] > 1) {
      mgWhite -= (bpCountBuf[c] - 1) * DOUBLED_PAWN_MG;
      egWhite -= (bpCountBuf[c] - 1) * DOUBLED_PAWN_EG;
    }
    if (wpCountBuf[c] > 0 && (c === 0 || wpCountBuf[c - 1] === 0) && (c === 7 || wpCountBuf[c + 1] === 0)) {
      mgWhite += wpCountBuf[c] * ISOLATED_PAWN_MG;
      egWhite += wpCountBuf[c] * ISOLATED_PAWN_EG;
    }
    if (bpCountBuf[c] > 0 && (c === 0 || bpCountBuf[c - 1] === 0) && (c === 7 || bpCountBuf[c + 1] === 0)) {
      mgWhite -= bpCountBuf[c] * ISOLATED_PAWN_MG;
      egWhite -= bpCountBuf[c] * ISOLATED_PAWN_EG;
    }
  }

  const wkSq = b.kingSq[1];
  const bkSq = b.kingSq[0];
  const wkR = wkSq >>> 3,
    wkC = wkSq & 7;
  const bkR = bkSq >>> 3,
    bkC = bkSq & 7;

  let wAttackers = 0,
    wAttackWeight = 0;
  let bAttackers = 0,
    bAttackWeight = 0;

  const isWpAtk = (s: number) =>
    ((s < 32 ? wpAtkLo >>> s : wpAtkHi >>> (s - 32)) & 1) !== 0;
  const isBpAtk = (s: number) =>
    ((s < 32 ? bpAtkLo >>> s : bpAtkHi >>> (s - 32)) & 1) !== 0;

  for (let sq = 0; sq < 64; sq++) {
    const piece = sqs[sq];
    if (piece === EMPTY) continue;
    const r = sq >>> 3;
    const c = sq & 7;

    if (piece === WP) {
      const phalanx = (c > 0 && sqs[sq - 1] === WP) || (c < 7 && sqs[sq + 1] === WP);
      if (phalanx || isWpAtk(sq)) {
        mgWhite += CONNECTED_PAWN_MG;
        egWhite += CONNECTED_PAWN_EG;
      } else {
        const isolated = (c === 0 || wpCountBuf[c - 1] === 0) && (c === 7 || wpCountBuf[c + 1] === 0);
        if (!isolated) {
          const adjBehind = (c > 0 && wpMaxRowBuf[c - 1] >= r) || (c < 7 && wpMaxRowBuf[c + 1] >= r);
          if (!adjBehind && r > 0 && isBpAtk(sq - 8)) {
            mgWhite += BACKWARD_PAWN_MG;
            egWhite += BACKWARD_PAWN_EG;
          }
        }
      }
      if (isPassedWhite(r, c, bpMinRowBuf)) {
        const rank = 7 - r;
        mgWhite += PASSED_MG[rank];
        egWhite += PASSED_EG[rank];
        if (rank >= 4) {
          if (sqs[sq - 8] === EMPTY) egWhite += rank * 3;
          if (wkSq >= 0 && bkSq >= 0) {
            const stopR = r - 1;
            const wDist = Math.max(Math.abs(wkR - stopR), Math.abs(wkC - c));
            const bDist = Math.max(Math.abs(bkR - stopR), Math.abs(bkC - c));
            egWhite += bDist * 5 - wDist * 4;
          }
        }
      }
    } else if (piece === BP) {
      const phalanx = (c > 0 && sqs[sq - 1] === BP) || (c < 7 && sqs[sq + 1] === BP);
      if (phalanx || isBpAtk(sq)) {
        mgWhite -= CONNECTED_PAWN_MG;
        egWhite -= CONNECTED_PAWN_EG;
      } else {
        const isolated = (c === 0 || bpCountBuf[c - 1] === 0) && (c === 7 || bpCountBuf[c + 1] === 0);
        if (!isolated) {
          const adjBehind = (c > 0 && bpMinRowBuf[c - 1] <= r) || (c < 7 && bpMinRowBuf[c + 1] <= r);
          if (!adjBehind && r < 7 && isWpAtk(sq + 8)) {
            mgWhite -= BACKWARD_PAWN_MG;
            egWhite -= BACKWARD_PAWN_EG;
          }
        }
      }
      if (isPassedBlack(r, c, wpMaxRowBuf)) {
        const rank = r;
        mgWhite -= PASSED_MG[rank];
        egWhite -= PASSED_EG[rank];
        if (rank >= 4) {
          if (sqs[sq + 8] === EMPTY) egWhite -= rank * 3;
          if (wkSq >= 0 && bkSq >= 0) {
            const stopR = r + 1;
            const bDist = Math.max(Math.abs(bkR - stopR), Math.abs(bkC - c));
            const wDist = Math.max(Math.abs(wkR - stopR), Math.abs(wkC - c));
            egWhite -= wDist * 5 - bDist * 4;
          }
        }
      }
    } else if (piece === WN) {
      if (r >= 2 && r <= 4 && isWpAtk(sq) && isWhiteOutpostSafe(r, c, bpMinRowBuf)) {
        mgWhite += OUTPOST_KNIGHT_MG;
        egWhite += OUTPOST_KNIGHT_EG;
      }
      let mob = 0;
      let kingHit = false;
      for (let k = 0; k < 8; k++) {
        const nr = r + KNIGHT_DR[k];
        const nc = c + KNIGHT_DC[k];
        if ((nr & ~7) === 0 && (nc & ~7) === 0) {
          const dst = (nr << 3) | nc;
          if (sqs[dst] <= 0 && !isBpAtk(dst)) mob++;
          if (bkSq >= 0 && Math.abs(nr - bkR) <= 1 && Math.abs(nc - bkC) <= 1) kingHit = true;
        }
      }
      mgWhite += (mob - 4) * MOB_KNIGHT_MG;
      egWhite += (mob - 4) * MOB_KNIGHT_EG;
      if (kingHit) {
        wAttackers++;
        wAttackWeight += 2;
      }
    } else if (piece === BN) {
      if (r >= 3 && r <= 5 && isBpAtk(sq) && isBlackOutpostSafe(r, c, wpMaxRowBuf)) {
        mgWhite -= OUTPOST_KNIGHT_MG;
        egWhite -= OUTPOST_KNIGHT_EG;
      }
      let mob = 0;
      let kingHit = false;
      for (let k = 0; k < 8; k++) {
        const nr = r + KNIGHT_DR[k];
        const nc = c + KNIGHT_DC[k];
        if ((nr & ~7) === 0 && (nc & ~7) === 0) {
          const dst = (nr << 3) | nc;
          if (sqs[dst] >= 0 && !isWpAtk(dst)) mob++;
          if (wkSq >= 0 && Math.abs(nr - wkR) <= 1 && Math.abs(nc - wkC) <= 1) kingHit = true;
        }
      }
      mgWhite -= (mob - 4) * MOB_KNIGHT_MG;
      egWhite -= (mob - 4) * MOB_KNIGHT_EG;
      if (kingHit) {
        bAttackers++;
        bAttackWeight += 2;
      }
    } else if (piece === WB || piece === WR || piece === WQ) {
      if (piece === WB && r >= 2 && r <= 4 && isWpAtk(sq) && isWhiteOutpostSafe(r, c, bpMinRowBuf)) {
        mgWhite += OUTPOST_BISHOP_MG;
        egWhite += OUTPOST_BISHOP_EG;
      }
      if (piece === WR) {
        if (wpCountBuf[c] === 0) {
          if (bpCountBuf[c] === 0) {
            mgWhite += ROOK_OPEN_MG;
            egWhite += ROOK_OPEN_EG;
          } else {
            mgWhite += ROOK_SEMIOPEN_MG;
            egWhite += ROOK_SEMIOPEN_EG;
          }
        }
        if (r === 1) {
          mgWhite += ROOK_7TH_MG;
          egWhite += ROOK_7TH_EG;
        }
      }
      let mob = 0;
      let kHits = 0;
      if (piece !== WR) {
        for (let dir = 0; dir < 4; dir++) {
          const dr = DIAG_DR[dir],
            dc = DIAG_DC[dir];
          let cr = r + dr,
            cc = c + dc;
          while ((cr & ~7) === 0 && (cc & ~7) === 0) {
            const dst = (cr << 3) | cc;
            const p = sqs[dst];
            if (p <= 0 && !isBpAtk(dst)) mob++;
            if (bkSq >= 0 && Math.abs(cr - bkR) <= 1 && Math.abs(cc - bkC) <= 1) kHits++;
            if (p !== EMPTY) break;
            cr += dr;
            cc += dc;
          }
        }
      }
      if (piece !== WB) {
        for (let dir = 0; dir < 4; dir++) {
          const dr = ORTHO_DR[dir],
            dc = ORTHO_DC[dir];
          let cr = r + dr,
            cc = c + dc;
          while ((cr & ~7) === 0 && (cc & ~7) === 0) {
            const dst = (cr << 3) | cc;
            const p = sqs[dst];
            if (p <= 0 && !isBpAtk(dst)) mob++;
            if (bkSq >= 0 && Math.abs(cr - bkR) <= 1 && Math.abs(cc - bkC) <= 1) kHits++;
            if (p !== EMPTY) break;
            cr += dr;
            cc += dc;
          }
        }
      }
      if (piece === WB) {
        mgWhite += (mob - 6) * MOB_BISHOP_MG;
        egWhite += (mob - 6) * MOB_BISHOP_EG;
        if (kHits > 0) {
          wAttackers++;
          wAttackWeight += 2;
        }
      } else if (piece === WR) {
        mgWhite += (mob - 7) * MOB_ROOK_MG;
        egWhite += (mob - 7) * MOB_ROOK_EG;
        if (kHits > 0) {
          wAttackers++;
          wAttackWeight += 3;
        }
      } else {
        mgWhite += (mob - 14) * MOB_QUEEN_MG;
        egWhite += (mob - 14) * MOB_QUEEN_EG;
        if (kHits > 0) {
          wAttackers++;
          wAttackWeight += 5;
        }
      }
    } else if (piece === BB || piece === BR || piece === BQ) {
      if (piece === BB && r >= 3 && r <= 5 && isBpAtk(sq) && isBlackOutpostSafe(r, c, wpMaxRowBuf)) {
        mgWhite -= OUTPOST_BISHOP_MG;
        egWhite -= OUTPOST_BISHOP_EG;
      }
      if (piece === BR) {
        if (bpCountBuf[c] === 0) {
          if (wpCountBuf[c] === 0) {
            mgWhite -= ROOK_OPEN_MG;
            egWhite -= ROOK_OPEN_EG;
          } else {
            mgWhite -= ROOK_SEMIOPEN_MG;
            egWhite -= ROOK_SEMIOPEN_EG;
          }
        }
        if (r === 6) {
          mgWhite -= ROOK_7TH_MG;
          egWhite -= ROOK_7TH_EG;
        }
      }
      let mob = 0;
      let kHits = 0;
      if (piece !== BR) {
        for (let dir = 0; dir < 4; dir++) {
          const dr = DIAG_DR[dir],
            dc = DIAG_DC[dir];
          let cr = r + dr,
            cc = c + dc;
          while ((cr & ~7) === 0 && (cc & ~7) === 0) {
            const dst = (cr << 3) | cc;
            const p = sqs[dst];
            if (p >= 0 && !isWpAtk(dst)) mob++;
            if (wkSq >= 0 && Math.abs(cr - wkR) <= 1 && Math.abs(cc - wkC) <= 1) kHits++;
            if (p !== EMPTY) break;
            cr += dr;
            cc += dc;
          }
        }
      }
      if (piece !== BB) {
        for (let dir = 0; dir < 4; dir++) {
          const dr = ORTHO_DR[dir],
            dc = ORTHO_DC[dir];
          let cr = r + dr,
            cc = c + dc;
          while ((cr & ~7) === 0 && (cc & ~7) === 0) {
            const dst = (cr << 3) | cc;
            const p = sqs[dst];
            if (p >= 0 && !isWpAtk(dst)) mob++;
            if (wkSq >= 0 && Math.abs(cr - wkR) <= 1 && Math.abs(cc - wkC) <= 1) kHits++;
            if (p !== EMPTY) break;
            cr += dr;
            cc += dc;
          }
        }
      }
      if (piece === BB) {
        mgWhite -= (mob - 6) * MOB_BISHOP_MG;
        egWhite -= (mob - 6) * MOB_BISHOP_EG;
        if (kHits > 0) {
          bAttackers++;
          bAttackWeight += 2;
        }
      } else if (piece === BR) {
        mgWhite -= (mob - 7) * MOB_ROOK_MG;
        egWhite -= (mob - 7) * MOB_ROOK_EG;
        if (kHits > 0) {
          bAttackers++;
          bAttackWeight += 3;
        }
      } else {
        mgWhite -= (mob - 14) * MOB_QUEEN_MG;
        egWhite -= (mob - 14) * MOB_QUEEN_EG;
        if (kHits > 0) {
          bAttackers++;
          bAttackWeight += 5;
        }
      }
    }
  }

  mgWhite += evalKingSafety(b, wkSq, true, wpCountBuf);
  mgWhite -= evalKingSafety(b, bkSq, false, bpCountBuf);
  if (wAttackers >= 2) mgWhite += Math.min(250, wAttackWeight * wAttackWeight * 2);
  if (bAttackers >= 2) mgWhite -= Math.min(250, bAttackWeight * bAttackWeight * 2);

  const mgPhase = phase < MAX_PHASE ? phase : MAX_PHASE;
  const egPhase = MAX_PHASE - mgPhase;
  const whiteScore = Math.trunc((mgWhite * mgPhase + egWhite * egPhase) / MAX_PHASE);
  return (b.whiteToMove ? whiteScore : -whiteScore) + TEMPO_BONUS;
}

// ---------------------------------------------------------------------------
// Persistent Search State & Transposition Table (16 MB power-of-2)
// ---------------------------------------------------------------------------
const TT_BOUND_NONE = 0;
const TT_BOUND_EXACT = 1;
const TT_BOUND_LOWER = 2;
const TT_BOUND_UPPER = 3;

const TT_SIZE = 1 << 20; // 1,048,576 entries (~12 MB)
const TT_MASK = TT_SIZE - 1;
const ttKeyLo = new Uint32Array(TT_SIZE);
const ttKeyHi = new Uint32Array(TT_SIZE);
const ttMove = new Int32Array(TT_SIZE);
const ttScore = new Int16Array(TT_SIZE);
const ttDepth = new Uint8Array(TT_SIZE);
const ttBound = new Uint8Array(TT_SIZE);

function scoreToTT(score: number, ply: number): number {
  if (score >= MATE_THRESHOLD) return score + ply;
  if (score <= -MATE_THRESHOLD) return score - ply;
  return score;
}
function scoreFromTT(score: number, ply: number): number {
  if (score >= MATE_THRESHOLD) return score - ply;
  if (score <= -MATE_THRESHOLD) return score + ply;
  return score;
}

function ttStore(keyLo: number, keyHi: number, move: number, score: number, depth: number, bound: number, ply: number): void {
  const idx = keyLo & TT_MASK;
  const sameKey = ttKeyLo[idx] === keyLo && ttKeyHi[idx] === keyHi;
  if (!sameKey && ttBound[idx] !== TT_BOUND_NONE && ttDepth[idx] > depth) {
    if (bound !== TT_BOUND_EXACT || ttDepth[idx] - depth > 2) {
      return;
    }
  }
  const existingMove = sameKey ? ttMove[idx] : MOVE_NONE;
  ttKeyLo[idx] = keyLo;
  ttKeyHi[idx] = keyHi;
  ttMove[idx] = move !== MOVE_NONE ? move : existingMove;
  ttScore[idx] = scoreToTT(score, ply);
  ttDepth[idx] = Math.min(255, Math.max(0, depth));
  ttBound[idx] = bound;
}

const STACK_LEN = MAX_DEPTH + 6;
const moveBuffers = Array.from({ length: STACK_LEN }, () => new Int32Array(256));
const scoreBuffers = Array.from({ length: STACK_LEN }, () => new Int32Array(256));
const quietTriedBuffers = Array.from({ length: STACK_LEN }, () => new Int32Array(64));
const capTriedBuffers = Array.from({ length: STACK_LEN }, () => new Int32Array(64));
const killers = Array.from({ length: STACK_LEN }, () => new Int32Array(2));
const history = Array.from({ length: 2 }, () => Array.from({ length: 64 }, () => new Int32Array(64)));
const captureHistory = Array.from({ length: 13 }, () => Array.from({ length: 64 }, () => new Int32Array(7)));
const counterMoves = Array.from({ length: 13 }, () => new Int32Array(64));

const moveStack = new Int32Array(STACK_LEN);
const pieceStack = new Int32Array(STACK_LEN);
const evalStack = new Int32Array(STACK_LEN);
const excludedStack = new Int32Array(STACK_LEN);
const rootMoveNodes = new Int32Array(256);
const seeGain = new Int32Array(32);

const pvTable = Array.from({ length: STACK_LEN }, () => new Int32Array(STACK_LEN));
const pvLength = new Int32Array(STACK_LEN);
const prevPv = new Int32Array(STACK_LEN);

export interface AnirudhV2Result {
  from: string;
  to: string;
  promotion?: PieceSymbol;
  san: string;
  evalCp: number;
  depth: number;
  nodes: number;
}

export function findBestMoveAnirudhV2(
  fen: string,
  options: { maxDepth?: number; softLimitMs?: number; hardLimitMs?: number } = {}
): AnirudhV2Result | null {
  const board = createV2Board(fen);
  const pseudoTmp = new Int32Array(256);
  const pseudoRootCount = generatePseudoMoves(board, pseudoTmp, false);
  let rootCount = 0;
  const sideAtRoot = board.whiteToMove;
  for (let i = 0; i < pseudoRootCount; i++) {
    const m = pseudoTmp[i];
    makeMove(board, m);
    if (!isKingInCheck(board, sideAtRoot)) {
      moveBuffers[0][rootCount++] = m;
    }
    unmakeMove(board, m);
  }
  if (rootCount === 0) return null;

  let maxDepth = Math.min(Math.max(1, options.maxDepth ?? 18), MAX_DEPTH);
  const softLimitMs = options.softLimitMs ?? 600;
  const hardLimitMs = options.hardLimitMs ?? 1500;
  if (rootCount === 1) {
    maxDepth = Math.min(maxDepth, 4);
  }

  // Age history & reset ply stacks
  for (let s = 0; s < 2; s++) {
    for (let f = 0; f < 64; f++) {
      for (let t = 0; t < 64; t++) {
        history[s][f][t] = Math.trunc(history[s][f][t] / 2);
      }
    }
  }
  for (let p = 0; p < 13; p++) {
    for (let t = 0; t < 64; t++) {
      for (let v = 0; v < 7; v++) {
        captureHistory[p][t][v] = Math.trunc(captureHistory[p][t][v] / 2);
      }
    }
  }
  for (let p = 0; p < STACK_LEN; p++) {
    killers[p][0] = MOVE_NONE;
    killers[p][1] = MOVE_NONE;
    excludedStack[p] = MOVE_NONE;
    evalStack[p] = -INF;
    moveStack[p] = MOVE_NONE;
    pieceStack[p] = 6;
  }

  let nodesSearched = 0;
  let aborted = false;
  let allowAbort = false;
  let prevPvLength = 0;
  const startMs = performance.now();
  const hardDeadlineMs = startMs + hardLimitMs;

  const shouldStop = (): boolean => {
    if (!allowAbort) return false;
    if (aborted) return true;
    if ((nodesSearched & 1023) === 0 && performance.now() >= hardDeadlineMs) {
      aborted = true;
      return true;
    }
    return false;
  };

  const pickBestMove = (moves: Int32Array, scores: Int32Array, index: number, count: number): void => {
    let bestIdx = index;
    let bestSc = scores[index];
    for (let j = index + 1; j < count; j++) {
      if (scores[j] > bestSc) {
        bestSc = scores[j];
        bestIdx = j;
      }
    }
    if (bestIdx !== index) {
      const tm = moves[index];
      moves[index] = moves[bestIdx];
      moves[bestIdx] = tm;
      const ts = scores[index];
      scores[index] = scores[bestIdx];
      scores[bestIdx] = ts;
    }
  };

  const getCaptureType = (m: number): number => {
    if ((m & FLAG_EP) !== 0) return WP;
    const victim = board.squares[moveTo(m)];
    return victim !== EMPTY ? Math.abs(victim) : 0;
  };

  const findLeastValuableAttacker = (
    to: number,
    byWhite: boolean,
    remLo: number,
    remHi: number
  ): number => {
    const tr = to >>> 3;
    const tc = to & 7;
    const sqs = b_sqs;
    const isRem = (s: number) => (((s < 32 ? remLo >>> s : remHi >>> (s - 32)) & 1) !== 0);

    const pawn = byWhite ? WP : BP;
    const pRow = byWhite ? tr + 1 : tr - 1;
    if ((pRow & ~7) === 0) {
      if (tc > 0) {
        const s = (pRow << 3) | (tc - 1);
        if (!isRem(s) && sqs[s] === pawn) return s | (WP << 6);
      }
      if (tc < 7) {
        const s = (pRow << 3) | (tc + 1);
        if (!isRem(s) && sqs[s] === pawn) return s | (WP << 6);
      }
    }

    const knight = byWhite ? WN : BN;
    for (let k = 0; k < 8; k++) {
      const nr = tr + KNIGHT_DR[k];
      const nc = tc + KNIGHT_DC[k];
      if ((nr & ~7) === 0 && (nc & ~7) === 0) {
        const s = (nr << 3) | nc;
        if (!isRem(s) && sqs[s] === knight) return s | (WN << 6);
      }
    }

    const bishop = byWhite ? WB : BB;
    const rook = byWhite ? WR : BR;
    const queen = byWhite ? WQ : BQ;
    let queenCandidateSq = -1;

    for (let dir = 0; dir < 4; dir++) {
      const dr = DIAG_DR[dir],
        dc = DIAG_DC[dir];
      let r = tr + dr,
        c = tc + dc;
      while ((r & ~7) === 0 && (c & ~7) === 0) {
        const s = (r << 3) | c;
        if (!isRem(s)) {
          const p = sqs[s];
          if (p !== EMPTY) {
            if (p === bishop) return s | (WB << 6);
            if (p === queen && queenCandidateSq < 0) queenCandidateSq = s;
            break;
          }
        }
        r += dr;
        c += dc;
      }
    }

    for (let dir = 0; dir < 4; dir++) {
      const dr = ORTHO_DR[dir],
        dc = ORTHO_DC[dir];
      let r = tr + dr,
        c = tc + dc;
      while ((r & ~7) === 0 && (c & ~7) === 0) {
        const s = (r << 3) | c;
        if (!isRem(s)) {
          const p = sqs[s];
          if (p !== EMPTY) {
            if (p === rook) return s | (WR << 6);
            if (p === queen && queenCandidateSq < 0) queenCandidateSq = s;
            break;
          }
        }
        r += dr;
        c += dc;
      }
    }

    if (queenCandidateSq >= 0) return queenCandidateSq | (WQ << 6);

    const kSq = board.kingSq[byWhite ? 1 : 0];
    if (kSq >= 0 && !isRem(kSq)) {
      if (Math.abs((kSq >>> 3) - tr) <= 1 && Math.abs((kSq & 7) - tc) <= 1) {
        return kSq | (WK << 6);
      }
    }
    return 0;
  };
  const b_sqs = board.squares;

  const see = (move: number): number => {
    const from = moveFrom(move);
    const to = moveTo(move);
    const attacker = b_sqs[from];
    if (attacker === EMPTY) return 0;

    const promo = movePromo(move);
    const isEp = (move & FLAG_EP) !== 0;
    const target = b_sqs[to];
    let initialGain = isEp ? SEE_VALUES[WP] : target !== EMPTY ? SEE_VALUES[Math.abs(target)] : 0;
    if (promo !== 0) initialGain += SEE_VALUES[promo] - SEE_VALUES[WP];

    let d = 0;
    seeGain[0] = initialGain;
    let attackerType = promo !== 0 ? promo : Math.abs(attacker);
    let remLo = from < 32 ? (1 << from) : 0;
    let remHi = from >= 32 ? (1 << (from - 32)) : 0;
    if (isEp) {
      const capSq = board.whiteToMove ? to + 8 : to - 8;
      if (capSq < 32) remLo |= 1 << capSq;
      else remHi |= 1 << (capSq - 32);
    }

    let side = !board.whiteToMove;
    while (d < 30) {
      const bestAtt = findLeastValuableAttacker(to, side, remLo, remHi);
      if (bestAtt === 0) break;
      d++;
      seeGain[d] = SEE_VALUES[attackerType] - seeGain[d - 1];
      const sq = bestAtt & 63;
      attackerType = (bestAtt >>> 6) & 7;
      if (sq < 32) remLo |= 1 << sq;
      else remHi |= 1 << (sq - 32);
      side = !side;
      if (Math.max(-seeGain[d - 1], seeGain[d]) < 0) break;
    }
    while (d > 0) {
      seeGain[d - 1] = -Math.max(-seeGain[d - 1], seeGain[d]);
      d--;
    }
    return seeGain[0];
  };

  const scoreMoves = (
    moves: Int32Array,
    scores: Int32Array,
    count: number,
    ply: number,
    ttM: number,
    pvHint: number
  ): void => {
    const side = board.whiteToMove ? 1 : 0;
    const k1 = killers[ply][0];
    const k2 = killers[ply][1];
    const prevMove = ply > 0 ? moveStack[ply - 1] : MOVE_NONE;
    const prevPiece = ply > 0 ? pieceStack[ply - 1] : 6;
    const cm = prevMove !== MOVE_NONE ? counterMoves[prevPiece][moveTo(prevMove)] : MOVE_NONE;

    for (let i = 0; i < count; i++) {
      const m = moves[i];
      if (m === ttM) {
        scores[i] = TT_MOVE_SCORE;
      } else if (m === pvHint) {
        scores[i] = PV_MOVE_SCORE;
      } else if ((m & (FLAG_CAPTURE | FLAG_EP)) !== 0) {
        const attacker = b_sqs[moveFrom(m)];
        const victimType = getCaptureType(m);
        const victimVal = SEE_VALUES[victimType];
        const attackerVal = SEE_VALUES[Math.abs(attacker)];
        let mvvLva =
          16 * victimVal -
          attackerVal +
          Math.trunc(captureHistory[attacker + 6][moveTo(m)][victimType] / 8);
        const promo = movePromo(m);
        if (promo !== 0) mvvLva += 10 * SEE_VALUES[promo];
        scores[i] = see(m) >= 0 ? GOOD_CAP_BASE + mvvLva : BAD_CAP_BASE + mvvLva;
      } else if (movePromo(m) !== 0) {
        scores[i] = PROMO_BASE + SEE_VALUES[movePromo(m)];
      } else if (m === k1) {
        scores[i] = KILLER_1_SCORE;
      } else if (m === k2) {
        scores[i] = KILLER_2_SCORE;
      } else if (m === cm) {
        scores[i] = COUNTERMOVE_SCORE;
      } else {
        scores[i] = history[side][moveFrom(m)][moveTo(m)];
      }
    }
  };

  const addQuietHistory = (side: number, from: number, to: number, delta: number): void => {
    const cur = history[side][from][to];
    history[side][from][to] = cur + delta - Math.trunc((cur * Math.abs(delta)) / MAX_HISTORY);
  };

  const updateQuietHeuristics = (
    side: number,
    ply: number,
    move: number,
    depth: number,
    quietTriedCount: number
  ): void => {
    if (killers[ply][0] !== move) {
      killers[ply][1] = killers[ply][0];
      killers[ply][0] = move;
    }
    if (ply > 0 && moveStack[ply - 1] !== MOVE_NONE) {
      counterMoves[pieceStack[ply - 1]][moveTo(moveStack[ply - 1])] = move;
    }
    const bonus = Math.min(depth * depth * 32, 4096);
    addQuietHistory(side, moveFrom(move), moveTo(move), bonus);

    const tried = quietTriedBuffers[ply];
    for (let i = 0; i < quietTriedCount; i++) {
      const qm = tried[i];
      addQuietHistory(side, moveFrom(qm), moveTo(qm), -bonus);
    }
  };

  const addCaptureHistory = (movedIdx: number, to: number, victimType: number, delta: number): void => {
    const cur = captureHistory[movedIdx][to][victimType];
    captureHistory[movedIdx][to][victimType] =
      cur + delta - Math.trunc((cur * Math.abs(delta)) / MAX_HISTORY);
  };

  const updateCaptureHeuristics = (
    ply: number,
    movedIdx: number,
    to: number,
    victimType: number,
    depth: number,
    capTriedCount: number
  ): void => {
    const bonus = Math.min(depth * depth * 32, 4096);
    if (victimType > 0) addCaptureHistory(movedIdx, to, victimType, bonus);
    const tried = capTriedBuffers[ply];
    for (let i = 0; i < capTriedCount; i++) {
      const cm = tried[i];
      const cVictim = getCaptureType(cm);
      if (cVictim > 0) {
        const cAttacker = b_sqs[moveFrom(cm)] + 6;
        addCaptureHistory(cAttacker, moveTo(cm), cVictim, Math.trunc(-bonus / 2));
      }
    }
  };

  const updatePv = (ply: number, bestMove: number): void => {
    pvTable[ply][ply] = bestMove;
    const childLen = ply + 1 < MAX_DEPTH ? pvLength[ply + 1] : ply + 1;
    for (let nextPly = ply + 1; nextPly < childLen; nextPly++) {
      pvTable[ply][nextPly] = pvTable[ply + 1][nextPly];
    }
    pvLength[ply] = Math.max(ply + 1, childLen);
  };

  const quiescence = (alpha: number, beta: number, ply: number): number => {
    nodesSearched++;
    if (shouldStop()) return 0;
    if (ply >= MAX_DEPTH) return evaluateV2(board);

    const inCheck = isKingInCheck(board, board.whiteToMove);
    const ttIdx = board.hashLo & TT_MASK;
    let ttM = MOVE_NONE;
    if (
      ttBound[ttIdx] !== TT_BOUND_NONE &&
      ttKeyLo[ttIdx] === board.hashLo &&
      ttKeyHi[ttIdx] === board.hashHi
    ) {
      ttM = ttMove[ttIdx];
      const sc = scoreFromTT(ttScore[ttIdx], ply);
      const bnd = ttBound[ttIdx];
      if (
        bnd === TT_BOUND_EXACT ||
        (bnd === TT_BOUND_LOWER && sc >= beta) ||
        (bnd === TT_BOUND_UPPER && sc <= alpha)
      ) {
        return sc;
      }
    }

    let standPat = 0;
    let bestScore: number;
    if (inCheck) {
      bestScore = -INF;
    } else {
      standPat = evaluateV2(board);
      if (standPat >= beta) return standPat;
      if (standPat > alpha) alpha = standPat;
      bestScore = standPat;
    }

    const moves = moveBuffers[ply];
    const scores = scoreBuffers[ply];
    const count = generatePseudoMoves(board, moves, !inCheck);
    scoreMoves(moves, scores, count, ply, ttM, MOVE_NONE);

    const side = board.whiteToMove;
    let legalMoves = 0;
    let bestMove = MOVE_NONE;
    const origAlpha = alpha;

    for (let i = 0; i < count; i++) {
      pickBestMove(moves, scores, i, count);
      const move = moves[i];

      if (!inCheck) {
        if (movePromo(move) === 0) {
          const victim = b_sqs[moveTo(move)];
          const gain = victim !== EMPTY ? pieceValue(victim) : PAWN_VAL;
          if (standPat + gain + 200 < alpha) continue;
        }
        if (see(move) < 0) continue;
      }

      makeMove(board, move);
      if (isKingInCheck(board, side)) {
        unmakeMove(board, move);
        continue;
      }
      legalMoves++;

      const score = -quiescence(-beta, -alpha, ply + 1);
      unmakeMove(board, move);

      if (allowAbort && aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) break;
        }
      }
    }

    if (inCheck && legalMoves === 0) return -MATE_SCORE + ply;
    const bound =
      bestScore >= beta ? TT_BOUND_LOWER : bestScore > origAlpha ? TT_BOUND_EXACT : TT_BOUND_UPPER;
    ttStore(board.hashLo, board.hashHi, bestMove, bestScore, 0, bound, ply);
    return bestScore;
  };

  const negamax = (
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
    isPv: boolean
  ): number => {
    if (ply < MAX_DEPTH) pvLength[ply] = ply;
    nodesSearched++;
    if (shouldStop()) return 0;
    if (ply >= MAX_DEPTH) return evaluateV2(board);
    if (isRepetition(board) || board.halfMoveClock >= 100) return 0;

    const inCheck = isKingInCheck(board, board.whiteToMove);
    if (depth <= 0 && !inCheck) {
      return quiescence(alpha, beta, ply);
    }

    let effectiveDepth = depth + (inCheck ? 1 : 0);
    if (effectiveDepth <= 0) effectiveDepth = 1;

    const origAlpha = alpha;
    const excludedMove = excludedStack[ply];
    let ttM = MOVE_NONE;
    let ttSc = 0;
    let ttD = -1;
    let ttB = TT_BOUND_NONE;

    if (excludedMove === MOVE_NONE) {
      const ttIdx = board.hashLo & TT_MASK;
      if (
        ttBound[ttIdx] !== TT_BOUND_NONE &&
        ttKeyLo[ttIdx] === board.hashLo &&
        ttKeyHi[ttIdx] === board.hashHi
      ) {
        ttM = ttMove[ttIdx];
        ttD = ttDepth[ttIdx];
        ttSc = scoreFromTT(ttScore[ttIdx], ply);
        ttB = ttBound[ttIdx];
        if (!isPv && ttD >= effectiveDepth) {
          if (ttB === TT_BOUND_EXACT) return ttSc;
          if (ttB === TT_BOUND_LOWER && ttSc >= beta) return ttSc;
          if (ttB === TT_BOUND_UPPER && ttSc <= alpha) return ttSc;
        }
      }
    }

    const sideIdx = board.whiteToMove ? 1 : 0;
    const staticEval = inCheck ? -INF : evaluateV2(board);
    evalStack[ply] = staticEval;
    const improving =
      !inCheck && ply >= 2 && evalStack[ply - 2] !== -INF && staticEval > evalStack[ply - 2];

    // 1. Reverse Futility Pruning
    if (!isPv && !inCheck && excludedMove === MOVE_NONE && effectiveDepth <= 8) {
      const margin = 75 * (effectiveDepth - (improving ? 1 : 0));
      if (staticEval - margin >= beta) return staticEval;
    }

    // 2. Razoring
    if (!isPv && !inCheck && excludedMove === MOVE_NONE && effectiveDepth <= 2) {
      if (staticEval + 185 * effectiveDepth <= alpha) {
        const qScore = quiescence(alpha, beta, ply);
        if (allowAbort && aborted) return 0;
        if (qScore <= alpha) return qScore;
      }
    }

    // 3. Null-Move Pruning
    if (
      !isPv &&
      !inCheck &&
      excludedMove === MOVE_NONE &&
      effectiveDepth >= 3 &&
      staticEval >= beta &&
      board.nonPawnCount[sideIdx] > 0
    ) {
      const r =
        3 + Math.trunc(effectiveDepth / 5) + Math.min(3, Math.trunc((staticEval - beta) / 200));
      moveStack[ply] = MOVE_NONE;
      pieceStack[ply] = 6;
      makeNullMove(board);
      const nullScore = -negamax(
        Math.max(0, effectiveDepth - 1 - r),
        -beta,
        -beta + 1,
        ply + 1,
        false
      );
      unmakeNullMove(board);
      if (allowAbort && aborted) return 0;
      if (nullScore >= beta) {
        return nullScore >= MATE_THRESHOLD ? beta : nullScore;
      }
    }

    // 4. ProbCut
    if (
      !isPv &&
      !inCheck &&
      excludedMove === MOVE_NONE &&
      effectiveDepth >= 5 &&
      Math.abs(beta) < MATE_THRESHOLD - 100
    ) {
      const probBeta = beta + 180 - 45 * (improving ? 1 : 0);
      const skipProbCut =
        ttB !== TT_BOUND_NONE &&
        ttD >= effectiveDepth - 3 &&
        ttSc < probBeta &&
        (ttB === TT_BOUND_UPPER || ttB === TT_BOUND_EXACT);
      if (!skipProbCut) {
        const pcMoves = moveBuffers[ply];
        const pcScores = scoreBuffers[ply];
        const pcCount = generatePseudoMoves(board, pcMoves, true);
        for (let i = 0; i < pcCount; i++) {
          const m = pcMoves[i];
          const victim = b_sqs[moveTo(m)];
          const vVal = victim !== EMPTY ? pieceValue(victim) : PAWN_VAL;
          const aVal = pieceValue(b_sqs[moveFrom(m)]);
          pcScores[i] = 16 * vVal - aVal;
        }
        const pcSeeMin = Math.max(0, probBeta - staticEval);
        const side = board.whiteToMove;
        for (let i = 0; i < pcCount; i++) {
          pickBestMove(pcMoves, pcScores, i, pcCount);
          const m = pcMoves[i];
          if (see(m) < pcSeeMin) continue;
          const movedIdx = b_sqs[moveFrom(m)] + 6;
          makeMove(board, m);
          if (isKingInCheck(board, side)) {
            unmakeMove(board, m);
            continue;
          }
          moveStack[ply] = m;
          pieceStack[ply] = movedIdx;
          let pcScore = -quiescence(-probBeta, -probBeta + 1, ply + 1);
          if (!(allowAbort && aborted) && pcScore >= probBeta) {
            pcScore = -negamax(effectiveDepth - 4, -probBeta, -probBeta + 1, ply + 1, false);
          }
          unmakeMove(board, m);
          if (allowAbort && aborted) return 0;
          if (pcScore >= probBeta) {
            ttStore(board.hashLo, board.hashHi, m, pcScore, effectiveDepth - 3, TT_BOUND_LOWER, ply);
            return pcScore;
          }
        }
      }
    }

    // 5. Internal Iterative Reduction
    if (effectiveDepth >= 4 && ttM === MOVE_NONE && excludedMove === MOVE_NONE) {
      effectiveDepth--;
    }

    const moves = moveBuffers[ply];
    const scores = scoreBuffers[ply];
    let pseudoCount = generatePseudoMoves(board, moves, false);
    const pvHint = isPv && ply < prevPvLength ? prevPv[ply] : MOVE_NONE;
    scoreMoves(moves, scores, pseudoCount, ply, ttM, pvHint);

    const quietTried = quietTriedBuffers[ply];
    const capTried = capTriedBuffers[ply];
    let quietTriedCount = 0;
    let capTriedCount = 0;

    let legalMoves = 0;
    let quietMovesSeen = 0;
    let bestScore = -INF;
    let bestMove = MOVE_NONE;
    const side = board.whiteToMove;

    for (let i = 0; i < pseudoCount; i++) {
      pickBestMove(moves, scores, i, pseudoCount);
      const move = moves[i];
      if (move === excludedMove) continue;

      const isTactical = isTacticalMove(move);

      if (!isPv && !inCheck && legalMoves > 0 && bestScore > -MATE_THRESHOLD) {
        if (!isTactical) {
          const lmpLimit = Math.trunc((3 + effectiveDepth * effectiveDepth) / (improving ? 1 : 2));
          if (effectiveDepth <= 6 && quietMovesSeen >= lmpLimit) continue;
          if (effectiveDepth <= 5 && staticEval + 95 + 75 * effectiveDepth <= alpha) continue;
          const qHist = history[sideIdx][moveFrom(move)][moveTo(move)];
          if (effectiveDepth <= 3 && qHist < -2048 * effectiveDepth) continue;
        }
        if (effectiveDepth <= 6) {
          const seeThresh = isTactical ? -90 * effectiveDepth : -55 * effectiveDepth;
          if (see(move) < seeThresh) continue;
        }
      }

      // Singular Extension + Multi-Cut + Negative Extension
      let extension = 0;
      if (
        effectiveDepth >= 7 &&
        ply > 0 &&
        i === 0 &&
        move === ttM &&
        excludedMove === MOVE_NONE &&
        ttB !== TT_BOUND_UPPER &&
        ttD >= effectiveDepth - 3 &&
        Math.abs(ttSc) < MATE_THRESHOLD - 100
      ) {
        const sBeta = ttSc - 2 * effectiveDepth;
        const sDepth = (effectiveDepth - 1) >> 1;
        excludedStack[ply] = move;
        const sScore = negamax(sDepth, sBeta - 1, sBeta, ply, false);
        excludedStack[ply] = MOVE_NONE;
        if (allowAbort && aborted) return 0;

        pseudoCount = generatePseudoMoves(board, moves, false);
        scoreMoves(moves, scores, pseudoCount, ply, ttM, pvHint);
        i = 0;
        for (let k = 0; k < pseudoCount; k++) {
          if (moves[k] === move) {
            const tm = moves[0];
            moves[0] = moves[k];
            moves[k] = tm;
            const ts = scores[0];
            scores[0] = scores[k];
            scores[k] = ts;
            break;
          }
        }

        if (sScore < sBeta) {
          extension = 1;
          if (!isPv && sScore < sBeta - 25 && ply < MAX_DEPTH - 8) extension = 2;
        } else if (sBeta >= beta) {
          return sBeta;
        } else if (ttSc >= beta) {
          extension = -1;
        }
      }

      const movedIdx = b_sqs[moveFrom(move)] + 6;
      const capType = getCaptureType(move);

      makeMove(board, move);
      if (isKingInCheck(board, side)) {
        unmakeMove(board, move);
        continue;
      }
      legalMoves++;
      if (!isTactical) quietMovesSeen++;

      moveStack[ply] = move;
      pieceStack[ply] = movedIdx;

      const newDepth = Math.max(0, effectiveDepth - 1 + extension);
      let score: number;
      const givesCheck = isKingInCheck(board, !side);

      if (legalMoves === 1) {
        score = -negamax(newDepth, -beta, -alpha, ply + 1, isPv);
      } else {
        let reduction = 0;
        if (effectiveDepth >= 3 && legalMoves >= 3 && !isTactical && !inCheck) {
          reduction = LMR_TABLE[Math.min(63, effectiveDepth)][Math.min(63, legalMoves)];
          if (!isPv) reduction++;
          if (!improving) reduction++;
          if (givesCheck) reduction--;
          if (move === killers[ply][0] || move === killers[ply][1]) reduction--;
          reduction -= Math.trunc(history[sideIdx][moveFrom(move)][moveTo(move)] / 8192);
          reduction = Math.max(0, Math.min(newDepth - 1, reduction));
        }

        score = -negamax(newDepth - reduction, -alpha - 1, -alpha, ply + 1, false);
        if (!aborted && reduction > 0 && score > alpha) {
          score = -negamax(newDepth, -alpha - 1, -alpha, ply + 1, false);
        }
        if (isPv && !aborted && score > alpha && score < beta) {
          score = -negamax(newDepth, -beta, -alpha, ply + 1, true);
        }
      }

      unmakeMove(board, move);
      if (allowAbort && aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        if (score > alpha) {
          alpha = score;
          if (isPv) updatePv(ply, move);
          if (alpha >= beta) {
            if (!isTactical) {
              updateQuietHeuristics(sideIdx, ply, move, effectiveDepth, quietTriedCount);
            } else {
              updateCaptureHeuristics(ply, movedIdx, moveTo(move), capType, effectiveDepth, capTriedCount);
            }
            break;
          }
        }
      }

      if (!isTactical && quietTriedCount < 64) {
        quietTried[quietTriedCount++] = move;
      } else if (isTactical && capTriedCount < 64) {
        capTried[capTriedCount++] = move;
      }
    }

    if (legalMoves === 0) {
      if (inCheck) return -MATE_SCORE + ply;
      return 0;
    }

    if (excludedMove === MOVE_NONE) {
      const bound =
        bestScore >= beta ? TT_BOUND_LOWER : bestScore > origAlpha ? TT_BOUND_EXACT : TT_BOUND_UPPER;
      ttStore(board.hashLo, board.hashHi, bestMove, bestScore, effectiveDepth, bound, ply);
    }
    return bestScore;
  };

  const rootMovesSnapshot = new Int32Array(rootCount);
  for (let i = 0; i < rootCount; i++) rootMovesSnapshot[i] = moveBuffers[0][i];

  const searchRoot = (depth: number, alpha: number, beta: number, bestHint: number): number => {
    const moves = moveBuffers[0];
    const scores = scoreBuffers[0];
    for (let i = 0; i < rootCount; i++) moves[i] = rootMovesSnapshot[i];

    const ttIdx = board.hashLo & TT_MASK;
    const ttM =
      ttBound[ttIdx] !== TT_BOUND_NONE &&
      ttKeyLo[ttIdx] === board.hashLo &&
      ttKeyHi[ttIdx] === board.hashHi
        ? ttMove[ttIdx]
        : MOVE_NONE;
    const pvHint = prevPvLength > 0 ? prevPv[0] : bestHint;

    scoreMoves(moves, scores, rootCount, 0, ttM, pvHint);
    for (let i = 0; i < rootCount; i++) rootMoveNodes[i] = 0;

    pvLength[0] = 0;
    let bestScore = -INF;
    let bestMove = moves[0];
    const origAlpha = alpha;

    for (let i = 0; i < rootCount; i++) {
      pickBestMove(moves, scores, i, rootCount);
      const move = moves[i];
      const movedIdx = b_sqs[moveFrom(move)] + 6;
      const startNodes = nodesSearched;

      moveStack[0] = move;
      pieceStack[0] = movedIdx;

      makeMove(board, move);
      let score: number;
      if (i === 0) {
        score = -negamax(depth - 1, -beta, -alpha, 1, true);
      } else {
        score = -negamax(depth - 1, -alpha - 1, -alpha, 1, false);
        if (!aborted && score > alpha && score < beta) {
          score = -negamax(depth - 1, -beta, -alpha, 1, true);
        }
      }
      unmakeMove(board, move);
      rootMoveNodes[i] += nodesSearched - startNodes;

      if (allowAbort && aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        if (score > alpha) {
          alpha = score;
          updatePv(0, move);
          if (alpha >= beta) break;
        }
      }
    }

    const bound =
      bestScore >= beta ? TT_BOUND_LOWER : bestScore > origAlpha ? TT_BOUND_EXACT : TT_BOUND_UPPER;
    ttStore(board.hashLo, board.hashHi, bestMove, bestScore, depth, bound, 0);
    return bestScore;
  };

  let completedBestMove = rootMovesSnapshot[0];
  let completedBestScore = 0;
  let completedDepth = 0;
  let stability = 0;
  let prevBest = MOVE_NONE;

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (depth > 1) {
      const elapsedMs = performance.now() - startMs;
      let effSoft = softLimitMs;
      if (depth >= 6) {
        let totalNodes = 0;
        let bestMoveNodes = 0;
        for (let i = 0; i < rootCount; i++) {
          totalNodes += rootMoveNodes[i];
          if (moveBuffers[0][i] === completedBestMove) {
            bestMoveNodes = rootMoveNodes[i];
          }
        }
        const bmFrac = totalNodes > 0 ? bestMoveNodes / totalNodes : 0.5;
        let mult = 1.45 - 0.85 * bmFrac;
        if (stability >= 4) mult *= 0.8;
        else if (stability === 0) mult *= 1.2;
        effSoft = Math.min(hardLimitMs, Math.max(10, softLimitMs * mult));
      }
      if (aborted || elapsedMs >= effSoft) break;
    }

    allowAbort = depth > 1;
    let score: number;
    if (depth < 4) {
      score = searchRoot(depth, -INF, INF, completedBestMove);
    } else {
      let delta = 20;
      let alpha = Math.max(-INF, completedBestScore - delta);
      let beta = Math.min(INF, completedBestScore + delta);
      while (true) {
        score = searchRoot(depth, alpha, beta, completedBestMove);
        if (allowAbort && aborted) break;
        if (score <= alpha) {
          beta = (alpha + beta) >> 1;
          alpha = Math.max(-INF, alpha - delta);
        } else if (score >= beta) {
          beta = Math.min(INF, beta + delta);
        } else {
          break;
        }
        delta += delta >> 1;
        if (delta >= 400) {
          alpha = -INF;
          beta = INF;
        }
      }
    }

    if (allowAbort && aborted) break;

    if (pvLength[0] > 0) {
      completedBestMove = pvTable[0][0];
      prevPvLength = pvLength[0];
      for (let k = 0; k < prevPvLength; k++) prevPv[k] = pvTable[0][k];
    } else {
      prevPv[0] = completedBestMove;
      prevPvLength = 1;
    }

    if (completedBestMove === prevBest) stability++;
    else {
      stability = 0;
      prevBest = completedBestMove;
    }

    completedBestScore = score;
    completedDepth = depth;
    if (Math.abs(completedBestScore) >= MATE_THRESHOLD) break;
  }

  const fromSq = `${String.fromCharCode(97 + (moveFrom(completedBestMove) & 7))}${8 - (moveFrom(completedBestMove) >>> 3)}`;
  const toSq = `${String.fromCharCode(97 + (moveTo(completedBestMove) & 7))}${8 - (moveTo(completedBestMove) >>> 3)}`;
  const pType = movePromo(completedBestMove);
  const promoChar: PieceSymbol | undefined =
    pType === WQ ? "q" : pType === WR ? "r" : pType === WB ? "b" : pType === WN ? "n" : undefined;

  const chess = new Chess(fen);
  const applied = chess.move({ from: fromSq, to: toSq, promotion: promoChar });
  if (!applied) return null;

  const whiteEvalCp = board.whiteToMove ? completedBestScore : -completedBestScore;
  return {
    from: applied.from,
    to: applied.to,
    promotion: applied.promotion as PieceSymbol | undefined,
    san: applied.san,
    evalCp: whiteEvalCp,
    depth: Math.max(1, completedDepth),
    nodes: nodesSearched,
  };
}

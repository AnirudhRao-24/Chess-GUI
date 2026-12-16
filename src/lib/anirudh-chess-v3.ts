import { Chess, PieceSymbol } from "chess.js";
import {
  BISHOP_TBL_HI,
  BISHOP_TBL_LO,
  BK,
  BP,
  EMPTY,
  FLAG_CAPTURE,
  FLAG_CASTLE,
  FLAG_EP,
  KING_ATK_HI,
  KING_ATK_LO,
  KNIGHT_ATK_HI,
  KNIGHT_ATK_LO,
  MOVE_NONE,
  NnueState,
  PAWN_ATK_HI,
  PAWN_ATK_LO,
  ROOK_TBL_HI,
  ROOK_TBL_LO,
  V3BoardLike,
  WB,
  WK,
  WN,
  WP,
  WQ,
  WR,
  ZOB_CASTLE_HI,
  ZOB_CASTLE_LO,
  ZOB_EP_HI,
  ZOB_EP_LO,
  ZOB_PIECE_HI,
  ZOB_PIECE_LO,
  ZOB_SIDE_HI,
  ZOB_SIDE_LO,
  bishopAttackIndex,
  isAnirudhV3NnueLoaded,
  moveFrom,
  movePromo,
  moveTo,
  packMove,
  pieceValueV3,
  rookAttackIndex,
} from "./anirudh-chess-v3-nnue";

/**
 * Faithful TypeScript port of AnirudhRao-24/Chess-Engine-v3 (~3215 CCRL Blitz Elo).
 * Features:
 * - Split uint32 (hi/lo) 64-bit bitboard representation + Magic Bitboard sliders
 * - SplitMix64 Zobrist hashing with pawnKey & nonPawnKey[2] for correction history
 * - Lockless 128-bit XOR-verified Transposition Table with 6-bit generation aging
 * - Quantized (768 -> 512)x2 -> 8 SCReLU NNUE with Finny tables + Classical PeSTO fallback
 * - Staged MovePicker, Continuation History (1/2/4-ply), Capture History, Correction History
 * - SPSA-tuned PVS, Reverse Futility, Razoring, NMP, ProbCut, IIR, Singular/Multi-Cut, LMR, SEE
 */

const WK_CASTLE = 1;
const WQ_CASTLE = 2;
const BK_CASTLE = 4;
const BQ_CASTLE = 8;

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const MAX_HISTORY = 2048;

const MATE_SCORE = 30000;
const MAX_DEPTH = 64;
const MATE_THRESHOLD = MATE_SCORE - MAX_DEPTH;
const INF = 50000;

const TT_MOVE_SCORE = 10_000_000;
const GOOD_CAP_BASE = 2_000_000;
const PROMO_BASE = 1_500_000;
const BAD_CAP_BASE = -500_000;
const MAX_SEARCH_HIST = 32_768;

const CORR_SIZE = 16_384;
const CORR_MASK = CORR_SIZE - 1;
const CORR_LIMIT = 16_384;

const MP_TT = 0;
const MP_CAP_INIT = 1;
const MP_GOOD_CAP = 2;
const MP_KILLER1 = 3;
const MP_KILLER2 = 4;
const MP_CM = 5;
const MP_QUIET_INIT = 6;
const MP_QUIET = 7;
const MP_BAD_CAP = 8;
const MP_DONE = 9;

const BOUND_NONE = 0;
const BOUND_EXACT = 1;
const BOUND_LOWER = 2;
const BOUND_UPPER = 3;

const MODE_ALL = 0;
const MODE_CAPTURES = 1;
const MODE_QUIETS = 2;

// File/Rank 32-bit half masks (sq 0 = a8 .. sq 63 = h1)
const NOT_FILE_A = 0xfefefefe;
const NOT_FILE_H = 0x7f7f7f7f;
const RANK_8_LO = 0x000000ff;
const RANK_6_LO = 0x00ff0000;
const RANK_3_HI = 0x0000ff00;
const RANK_1_HI = 0xff000000;

const SEE_VALUES = new Int32Array([0, 100, 320, 330, 500, 900, 20000]);

// SPSA-tuned parameters from Search.java
const TUNE_ASP_DELTA = 19;
const TUNE_RFP_MULT = 65;
const TUNE_RAZOR_MULT = 202;
const TUNE_NMP_DIV = 229;
const TUNE_PROBCUT_MARGIN = 183;
const TUNE_PROBCUT_IMP = 73;
const TUNE_FUT_BASE = 52;
const TUNE_FUT_MULT = 66;
const TUNE_HIST_PRUNE_MULT = 1609;
const TUNE_SEE_CAP_MULT = 54;
const TUNE_SEE_QUIET_MULT = 51;
const TUNE_LMR_BASE = 63;
const TUNE_LMR_DIV = 236;
const TUNE_HIST_LMR_DIV = 8060;

const LMR_TABLE: Int32Array[] = Array.from({ length: 64 }, () => new Int32Array(64));
{
  const base = TUNE_LMR_BASE / 100.0;
  const div = Math.max(50, TUNE_LMR_DIV) / 100.0;
  for (let d = 1; d < 64; d++) {
    for (let m = 1; m < 64; m++) {
      LMR_TABLE[d][m] = Math.trunc(base + (Math.log(d) * Math.log(m)) / div);
    }
  }
}

const CASTLING_MASK = new Uint8Array(64).fill(0xf);
CASTLING_MASK[0] = 0xf ^ BQ_CASTLE;
CASTLING_MASK[4] = 0xf ^ (BK_CASTLE | BQ_CASTLE);
CASTLING_MASK[7] = 0xf ^ BK_CASTLE;
CASTLING_MASK[56] = 0xf ^ WQ_CASTLE;
CASTLING_MASK[60] = 0xf ^ (WK_CASTLE | WQ_CASTLE);
CASTLING_MASK[63] = 0xf ^ WK_CASTLE;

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
      return -2;
    case "b":
      return -3;
    case "r":
      return -4;
    case "q":
      return -5;
    case "k":
      return BK;
    default:
      return EMPTY;
  }
}

function squareName(sq: number): string {
  const file = String.fromCharCode(97 + (sq & 7));
  const rank = 8 - (sq >>> 3);
  return `${file}${rank}`;
}

class V3Board implements V3BoardLike {
  readonly squares = new Int32Array(64);
  readonly pieceBBLo = new Uint32Array(13);
  readonly pieceBBHi = new Uint32Array(13);
  readonly occLo = new Uint32Array(3); // 0 = Black, 1 = White, 2 = All
  readonly occHi = new Uint32Array(3);
  readonly kingSq = new Int32Array(2); // 0 = Black, 1 = White
  readonly nonPawnCount = new Int32Array(2);

  whiteToMove = true;
  castlingRights = 0;
  epSquare = -1;
  halfMoveClock = 0;
  fullMoveNumber = 1;

  zobristLo = 0;
  zobristHi = 0;
  pawnKeyLo = 0;
  pawnKeyHi = 0;
  readonly nonPawnKeyLo = new Uint32Array(2);
  readonly nonPawnKeyHi = new Uint32Array(2);

  historyPly = 0;
  readonly histKeyLo = new Uint32Array(MAX_HISTORY);
  readonly histKeyHi = new Uint32Array(MAX_HISTORY);
  readonly histPawnKeyLo = new Uint32Array(MAX_HISTORY);
  readonly histPawnKeyHi = new Uint32Array(MAX_HISTORY);
  readonly histNonPawnWLo = new Uint32Array(MAX_HISTORY);
  readonly histNonPawnWHi = new Uint32Array(MAX_HISTORY);
  readonly histNonPawnBLo = new Uint32Array(MAX_HISTORY);
  readonly histNonPawnBHi = new Uint32Array(MAX_HISTORY);
  readonly histCastling = new Uint8Array(MAX_HISTORY);
  readonly histEp = new Int8Array(MAX_HISTORY);
  readonly histHalfMove = new Int32Array(MAX_HISTORY);
  readonly histCaptured = new Int8Array(MAX_HISTORY);

  clear(): void {
    this.squares.fill(EMPTY);
    this.pieceBBLo.fill(0);
    this.pieceBBHi.fill(0);
    this.occLo.fill(0);
    this.occHi.fill(0);
    this.kingSq[0] = -1;
    this.kingSq[1] = -1;
    this.nonPawnCount[0] = 0;
    this.nonPawnCount[1] = 0;
    this.whiteToMove = true;
    this.castlingRights = 0;
    this.epSquare = -1;
    this.halfMoveClock = 0;
    this.fullMoveNumber = 1;
    this.historyPly = 0;
    this.zobristLo = 0;
    this.zobristHi = 0;
    this.pawnKeyLo = 0;
    this.pawnKeyHi = 0;
    this.nonPawnKeyLo[0] = 0;
    this.nonPawnKeyLo[1] = 0;
    this.nonPawnKeyHi[0] = 0;
    this.nonPawnKeyHi[1] = 0;
  }

  loadFen(fen: string): void {
    this.clear();
    const parts = fen.trim().split(/\s+/);
    const boardPart = parts[0] || START_FEN.split(" ")[0];

    let row = 0;
    let col = 0;
    for (let i = 0; i < boardPart.length; i++) {
      const ch = boardPart[i];
      if (ch === "/") {
        row++;
        col = 0;
      } else if (ch >= "1" && ch <= "8") {
        col += ch.charCodeAt(0) - 48;
      } else {
        const piece = charToPiece(ch);
        const sq = (row << 3) | col;
        if (piece !== EMPTY && sq < 64) {
          this.squares[sq] = piece;
          const pIdx = piece + 6;
          const side = piece > 0 ? 1 : 0;
          if (sq < 32) {
            const bit = (1 << sq) >>> 0;
            this.pieceBBLo[pIdx] = (this.pieceBBLo[pIdx] | bit) >>> 0;
            this.occLo[side] = (this.occLo[side] | bit) >>> 0;
            this.occLo[2] = (this.occLo[2] | bit) >>> 0;
          } else {
            const bit = (1 << (sq - 32)) >>> 0;
            this.pieceBBHi[pIdx] = (this.pieceBBHi[pIdx] | bit) >>> 0;
            this.occHi[side] = (this.occHi[side] | bit) >>> 0;
            this.occHi[2] = (this.occHi[2] | bit) >>> 0;
          }
          if (piece === WK) {
            this.kingSq[1] = sq;
          } else if (piece === BK) {
            this.kingSq[0] = sq;
          } else {
            const absP = Math.abs(piece);
            if (absP >= WN && absP <= WQ) {
              this.nonPawnCount[side]++;
            }
          }
        }
        col++;
      }
    }

    this.whiteToMove = parts.length <= 1 || parts[1] === "w";

    if (parts.length > 2 && parts[2] !== "-") {
      if (parts[2].includes("K")) this.castlingRights |= WK_CASTLE;
      if (parts[2].includes("Q")) this.castlingRights |= WQ_CASTLE;
      if (parts[2].includes("k")) this.castlingRights |= BK_CASTLE;
      if (parts[2].includes("q")) this.castlingRights |= BQ_CASTLE;
    }

    if (parts.length > 3 && parts[3] !== "-") {
      const epCol = parts[3].charCodeAt(0) - 97;
      const epRow = 8 - (parts[3].charCodeAt(1) - 48);
      if (epCol >= 0 && epCol < 8 && epRow >= 0 && epRow < 8) {
        this.epSquare = (epRow << 3) | epCol;
      }
    }

    if (parts.length > 4) {
      this.halfMoveClock = parseInt(parts[4], 10) || 0;
    }
    if (parts.length > 5) {
      this.fullMoveNumber = parseInt(parts[5], 10) || 1;
    }

    this.recomputeHashes();
  }

  private recomputeHashes(): void {
    let hLo = 0;
    let hHi = 0;
    let pLo = 0;
    let pHi = 0;
    let np0Lo = 0;
    let np0Hi = 0;
    let np1Lo = 0;
    let np1Hi = 0;

    for (let sq = 0; sq < 64; sq++) {
      const piece = this.squares[sq];
      if (piece === EMPTY) continue;
      const idx = (piece + 6) * 64 + sq;
      const zLo = ZOB_PIECE_LO[idx];
      const zHi = ZOB_PIECE_HI[idx];
      hLo = (hLo ^ zLo) >>> 0;
      hHi = (hHi ^ zHi) >>> 0;
      if (piece === WP || piece === BP) {
        pLo = (pLo ^ zLo) >>> 0;
        pHi = (pHi ^ zHi) >>> 0;
      } else if (piece > 0) {
        np1Lo = (np1Lo ^ zLo) >>> 0;
        np1Hi = (np1Hi ^ zHi) >>> 0;
      } else {
        np0Lo = (np0Lo ^ zLo) >>> 0;
        np0Hi = (np0Hi ^ zHi) >>> 0;
      }
    }

    hLo = (hLo ^ ZOB_CASTLE_LO[this.castlingRights]) >>> 0;
    hHi = (hHi ^ ZOB_CASTLE_HI[this.castlingRights]) >>> 0;
    if (this.epSquare !== -1) {
      const f = this.epSquare & 7;
      hLo = (hLo ^ ZOB_EP_LO[f]) >>> 0;
      hHi = (hHi ^ ZOB_EP_HI[f]) >>> 0;
    }
    if (!this.whiteToMove) {
      hLo = (hLo ^ ZOB_SIDE_LO) >>> 0;
      hHi = (hHi ^ ZOB_SIDE_HI) >>> 0;
    }

    this.zobristLo = hLo;
    this.zobristHi = hHi;
    this.pawnKeyLo = pLo;
    this.pawnKeyHi = pHi;
    this.nonPawnKeyLo[0] = np0Lo;
    this.nonPawnKeyHi[0] = np0Hi;
    this.nonPawnKeyLo[1] = np1Lo;
    this.nonPawnKeyHi[1] = np1Hi;
  }

  isRepetition(): boolean {
    const limit = Math.max(0, this.historyPly - this.halfMoveClock);
    for (let i = this.historyPly - 2; i >= limit; i -= 2) {
      if (this.histKeyLo[i] === this.zobristLo && this.histKeyHi[i] === this.zobristHi) {
        return true;
      }
    }
    return false;
  }
}

// ---------------------------------------------------------------------------
// Lockless Generation-Aged Transposition Table (1 << 20 entries = 16 MB)
// ---------------------------------------------------------------------------
const TT_SIZE = 1 << 20;
const TT_MASK = TT_SIZE - 1;
const ttKeyLo = new Uint32Array(TT_SIZE);
const ttKeyHi = new Uint32Array(TT_SIZE);
const ttDataLo = new Uint32Array(TT_SIZE);
const ttDataHi = new Uint32Array(TT_SIZE);
let ttGeneration = 1;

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

let probedDataLo = 0;
let probedDataHi = 0;

function ttProbe(keyLo: number, keyHi: number): boolean {
  const idx = keyLo & TT_MASK;
  const dLo = ttDataLo[idx];
  const dHi = ttDataHi[idx];
  const kLo = ttKeyLo[idx];
  const kHi = ttKeyHi[idx];
  if (
    ((kLo ^ dLo) >>> 0) === (keyLo >>> 0) &&
    ((kHi ^ dHi) >>> 0) === (keyHi >>> 0) &&
    ((dHi >>> 24) & 3) !== BOUND_NONE
  ) {
    probedDataLo = dLo;
    probedDataHi = dHi;
    return true;
  }
  return false;
}

function ttStore(
  keyLo: number,
  keyHi: number,
  move: number,
  score: number,
  depth: number,
  bound: number,
  ply: number
): void {
  const idx = keyLo & TT_MASK;
  const exDLo = ttDataLo[idx];
  const exDHi = ttDataHi[idx];
  const exKLo = (ttKeyLo[idx] ^ exDLo) >>> 0;
  const exKHi = (ttKeyHi[idx] ^ exDHi) >>> 0;
  const exBound = (exDHi >>> 24) & 3;
  const sameKey = exKLo === (keyLo >>> 0) && exKHi === (keyHi >>> 0) && exBound !== BOUND_NONE;

  if (!sameKey && exBound !== BOUND_NONE) {
    const existingDepth = (exDHi >>> 16) & 0xff;
    const existingGen = (exDHi >>> 26) & 0x3f;
    if (existingGen === ttGeneration && existingDepth > depth && bound !== BOUND_EXACT) {
      return;
    }
  }

  const storedMove = (move !== MOVE_NONE ? move : sameKey ? exDLo : MOVE_NONE) >>> 0;
  const tts = scoreToTT(score, ply);
  const clampedDepth = depth < 0 ? 0 : depth > 255 ? 255 : depth;
  const newDHi =
    (((tts + 32768) & 0xffff) |
      ((clampedDepth & 0xff) << 16) |
      ((bound & 3) << 24) |
      ((ttGeneration & 0x3f) << 26)) >>>
    0;

  ttDataLo[idx] = storedMove;
  ttDataHi[idx] = newDHi;
  ttKeyLo[idx] = ((keyLo >>> 0) ^ storedMove) >>> 0;
  ttKeyHi[idx] = ((keyHi >>> 0) ^ newDHi) >>> 0;
}

// ---------------------------------------------------------------------------
// Bitboard Attack Queries & Move Generation
// ---------------------------------------------------------------------------
function isSquareAttacked(board: V3Board, sq: number, byWhite: boolean): boolean {
  const oLo = board.occLo[2];
  const oHi = board.occHi[2];
  if (byWhite) {
    if (
      ((PAWN_ATK_LO[0][sq] & board.pieceBBLo[WP + 6]) |
        (PAWN_ATK_HI[0][sq] & board.pieceBBHi[WP + 6])) !==
      0
    ) {
      return true;
    }
    if (
      ((KNIGHT_ATK_LO[sq] & board.pieceBBLo[WN + 6]) |
        (KNIGHT_ATK_HI[sq] & board.pieceBBHi[WN + 6])) !==
      0
    ) {
      return true;
    }
    if (
      ((KING_ATK_LO[sq] & board.pieceBBLo[WK + 6]) |
        (KING_ATK_HI[sq] & board.pieceBBHi[WK + 6])) !==
      0
    ) {
      return true;
    }
    const qLo = board.pieceBBLo[WQ + 6];
    const qHi = board.pieceBBHi[WQ + 6];
    const bIdx = bishopAttackIndex(sq, oLo, oHi);
    if (
      ((BISHOP_TBL_LO[bIdx] & (board.pieceBBLo[3 + 6] | qLo)) |
        (BISHOP_TBL_HI[bIdx] & (board.pieceBBHi[3 + 6] | qHi))) !==
      0
    ) {
      return true;
    }
    const rIdx = rookAttackIndex(sq, oLo, oHi);
    if (
      ((ROOK_TBL_LO[rIdx] & (board.pieceBBLo[WR + 6] | qLo)) |
        (ROOK_TBL_HI[rIdx] & (board.pieceBBHi[WR + 6] | qHi))) !==
      0
    ) {
      return true;
    }
  } else {
    if (
      ((PAWN_ATK_LO[1][sq] & board.pieceBBLo[BP + 6]) |
        (PAWN_ATK_HI[1][sq] & board.pieceBBHi[BP + 6])) !==
      0
    ) {
      return true;
    }
    if (
      ((KNIGHT_ATK_LO[sq] & board.pieceBBLo[-2 + 6]) |
        (KNIGHT_ATK_HI[sq] & board.pieceBBHi[-2 + 6])) !==
      0
    ) {
      return true;
    }
    if (
      ((KING_ATK_LO[sq] & board.pieceBBLo[BK + 6]) |
        (KING_ATK_HI[sq] & board.pieceBBHi[BK + 6])) !==
      0
    ) {
      return true;
    }
    const qLo = board.pieceBBLo[-5 + 6];
    const qHi = board.pieceBBHi[-5 + 6];
    const bIdx = bishopAttackIndex(sq, oLo, oHi);
    if (
      ((BISHOP_TBL_LO[bIdx] & (board.pieceBBLo[-3 + 6] | qLo)) |
        (BISHOP_TBL_HI[bIdx] & (board.pieceBBHi[-3 + 6] | qHi))) !==
      0
    ) {
      return true;
    }
    const rIdx = rookAttackIndex(sq, oLo, oHi);
    if (
      ((ROOK_TBL_LO[rIdx] & (board.pieceBBLo[-4 + 6] | qLo)) |
        (ROOK_TBL_HI[rIdx] & (board.pieceBBHi[-4 + 6] | qHi))) !==
      0
    ) {
      return true;
    }
  }
  return false;
}

function isKingInCheck(board: V3Board, whiteKing: boolean): boolean {
  const kSq = board.kingSq[whiteKing ? 1 : 0];
  if (kSq < 0) return false;
  return isSquareAttacked(board, kSq, !whiteKing);
}

function addPromotions(
  from: number,
  to: number,
  flags: number,
  moves: Int32Array,
  idx: number
): number {
  moves[idx++] = packMove(from, to, 5, flags); // Queen
  moves[idx++] = packMove(from, to, 4, flags); // Rook
  moves[idx++] = packMove(from, to, 3, flags); // Bishop
  moves[idx++] = packMove(from, to, 2, flags); // Knight
  return idx;
}

function emitMoves(
  from: number,
  attLo: number,
  attHi: number,
  enemyLo: number,
  enemyHi: number,
  moves: Int32Array,
  idx: number
): number {
  let cLo = (attLo & enemyLo) | 0;
  while (cLo !== 0) {
    const lsb = cLo & -cLo;
    const to = 31 - Math.clz32(lsb);
    moves[idx++] = packMove(from, to, 0, FLAG_CAPTURE);
    cLo ^= lsb;
  }
  let cHi = (attHi & enemyHi) | 0;
  while (cHi !== 0) {
    const lsb = cHi & -cHi;
    const to = 32 + (31 - Math.clz32(lsb));
    moves[idx++] = packMove(from, to, 0, FLAG_CAPTURE);
    cHi ^= lsb;
  }

  let qLo = (attLo & ~enemyLo) | 0;
  while (qLo !== 0) {
    const lsb = qLo & -qLo;
    const to = 31 - Math.clz32(lsb);
    moves[idx++] = packMove(from, to, 0, 0);
    qLo ^= lsb;
  }
  let qHi = (attHi & ~enemyHi) | 0;
  while (qHi !== 0) {
    const lsb = qHi & -qHi;
    const to = 32 + (31 - Math.clz32(lsb));
    moves[idx++] = packMove(from, to, 0, 0);
    qHi ^= lsb;
  }
  return idx;
}

function generateMoves(
  board: V3Board,
  moves: Int32Array,
  startOffset: number,
  mode: number
): number {
  let idx = startOffset;
  const white = board.whiteToMove;
  const side = white ? 1 : 0;
  const ownLo = board.occLo[side];
  const ownHi = board.occHi[side];
  const enemyLo = board.occLo[side ^ 1];
  const enemyHi = board.occHi[side ^ 1];
  const allLo = board.occLo[2];
  const allHi = board.occHi[2];
  const emptyLo = (~allLo) >>> 0;
  const emptyHi = (~allHi) >>> 0;

  const doCaptures = mode !== MODE_QUIETS;
  const doQuiets = mode !== MODE_CAPTURES;
  const targetLo = mode === MODE_CAPTURES ? enemyLo : mode === MODE_QUIETS ? emptyLo : (~ownLo) >>> 0;
  const targetHi = mode === MODE_CAPTURES ? enemyHi : mode === MODE_QUIETS ? emptyHi : (~ownHi) >>> 0;

  const pIdx = (white ? WP : BP) + 6;
  const pawnsLo = board.pieceBBLo[pIdx];
  const pawnsHi = board.pieceBBHi[pIdx];

  if (white) {
    // (pawns >>> 8) & empty
    const sPushLo = (((pawnsLo >>> 8) | (pawnsHi << 24)) & emptyLo) >>> 0;
    const sPushHi = ((pawnsHi >>> 8) & emptyHi) >>> 0;
    let pushPromosLo = (sPushLo & RANK_8_LO) | 0;
    const qPushLo = (sPushLo & ~RANK_8_LO) >>> 0;
    const qPushHi = sPushHi;

    if (doCaptures) {
      while (pushPromosLo !== 0) {
        const lsb = pushPromosLo & -pushPromosLo;
        const to = 31 - Math.clz32(lsb);
        idx = addPromotions(to + 8, to, 0, moves, idx);
        pushPromosLo ^= lsb;
      }
    }
    if (doQuiets) {
      // doublePush = ((quietPush & RANK_3) >>> 8) & empty (RANK_3 is in Hi, shift >>> 8 maps bits 8..15 -> 0..7 in Hi)
      const r3Hi = (qPushHi & RANK_3_HI) >>> 0;
      let dPushHi = ((r3Hi >>> 8) & emptyHi) | 0;

      let qp = qPushLo | 0;
      while (qp !== 0) {
        const lsb = qp & -qp;
        const to = 31 - Math.clz32(lsb);
        moves[idx++] = packMove(to + 8, to, 0, 0);
        qp ^= lsb;
      }
      qp = qPushHi | 0;
      while (qp !== 0) {
        const lsb = qp & -qp;
        const to = 32 + (31 - Math.clz32(lsb));
        moves[idx++] = packMove(to + 8, to, 0, 0);
        qp ^= lsb;
      }
      while (dPushHi !== 0) {
        const lsb = dPushHi & -dPushHi;
        const to = 32 + (31 - Math.clz32(lsb));
        moves[idx++] = packMove(to + 16, to, 0, 0);
        dPushHi ^= lsb;
      }
    }
    if (doCaptures) {
      const mALo = (pawnsLo & NOT_FILE_A) >>> 0;
      const mAHi = (pawnsHi & NOT_FILE_A) >>> 0;
      const mHLo = (pawnsLo & NOT_FILE_H) >>> 0;
      const mHHi = (pawnsHi & NOT_FILE_H) >>> 0;

      // capLeft: >>> 9 (from = to + 9)
      let clLo = ((((mALo >>> 9) | (mAHi << 23)) & enemyLo) >>> 0) | 0;
      let clHi = (((mAHi >>> 9) & enemyHi) >>> 0) | 0;
      while (clLo !== 0) {
        const lsb = clLo & -clLo;
        const to = 31 - Math.clz32(lsb);
        if ((to >>> 3) === 0) {
          idx = addPromotions(to + 9, to, FLAG_CAPTURE, moves, idx);
        } else {
          moves[idx++] = packMove(to + 9, to, 0, FLAG_CAPTURE);
        }
        clLo ^= lsb;
      }
      while (clHi !== 0) {
        const lsb = clHi & -clHi;
        const to = 32 + (31 - Math.clz32(lsb));
        moves[idx++] = packMove(to + 9, to, 0, FLAG_CAPTURE);
        clHi ^= lsb;
      }

      // capRight: >>> 7 (from = to + 7)
      let crLo = ((((mHLo >>> 7) | (mHHi << 25)) & enemyLo) >>> 0) | 0;
      let crHi = (((mHHi >>> 7) & enemyHi) >>> 0) | 0;
      while (crLo !== 0) {
        const lsb = crLo & -crLo;
        const to = 31 - Math.clz32(lsb);
        if ((to >>> 3) === 0) {
          idx = addPromotions(to + 7, to, FLAG_CAPTURE, moves, idx);
        } else {
          moves[idx++] = packMove(to + 7, to, 0, FLAG_CAPTURE);
        }
        crLo ^= lsb;
      }
      while (crHi !== 0) {
        const lsb = crHi & -crHi;
        const to = 32 + (31 - Math.clz32(lsb));
        moves[idx++] = packMove(to + 7, to, 0, FLAG_CAPTURE);
        crHi ^= lsb;
      }
    }
  } else {
    // Black pawns: << 8
    const sPushLo = ((pawnsLo << 8) & emptyLo) >>> 0;
    const sPushHi = ((((pawnsHi << 8) | (pawnsLo >>> 24)) & emptyHi) >>> 0);
    let pushPromosHi = (sPushHi & RANK_1_HI) | 0;
    const qPushLo = sPushLo;
    const qPushHi = (sPushHi & ~RANK_1_HI) >>> 0;

    if (doCaptures) {
      while (pushPromosHi !== 0) {
        const lsb = pushPromosHi & -pushPromosHi;
        const to = 32 + (31 - Math.clz32(lsb));
        idx = addPromotions(to - 8, to, 0, moves, idx);
        pushPromosHi ^= lsb;
      }
    }
    if (doQuiets) {
      // doublePush: ((quietPush & RANK_6) << 8) & empty (RANK_6 is in Lo bits 16..23 -> shift << 8 maps to bits 24..31 in Lo)
      const r6Lo = (qPushLo & RANK_6_LO) >>> 0;
      let dPushLo = ((r6Lo << 8) & emptyLo) | 0;

      let qp = qPushLo | 0;
      while (qp !== 0) {
        const lsb = qp & -qp;
        const to = 31 - Math.clz32(lsb);
        moves[idx++] = packMove(to - 8, to, 0, 0);
        qp ^= lsb;
      }
      qp = qPushHi | 0;
      while (qp !== 0) {
        const lsb = qp & -qp;
        const to = 32 + (31 - Math.clz32(lsb));
        moves[idx++] = packMove(to - 8, to, 0, 0);
        qp ^= lsb;
      }
      while (dPushLo !== 0) {
        const lsb = dPushLo & -dPushLo;
        const to = 31 - Math.clz32(lsb);
        moves[idx++] = packMove(to - 16, to, 0, 0);
        dPushLo ^= lsb;
      }
    }
    if (doCaptures) {
      const mALo = (pawnsLo & NOT_FILE_A) >>> 0;
      const mAHi = (pawnsHi & NOT_FILE_A) >>> 0;
      const mHLo = (pawnsLo & NOT_FILE_H) >>> 0;
      const mHHi = (pawnsHi & NOT_FILE_H) >>> 0;

      // capLeft: << 7 (from = to - 7)
      let clLo = (((mALo << 7) & enemyLo) >>> 0) | 0;
      let clHi = ((((mAHi << 7) | (mALo >>> 25)) & enemyHi) >>> 0) | 0;
      while (clLo !== 0) {
        const lsb = clLo & -clLo;
        const to = 31 - Math.clz32(lsb);
        moves[idx++] = packMove(to - 7, to, 0, FLAG_CAPTURE);
        clLo ^= lsb;
      }
      while (clHi !== 0) {
        const lsb = clHi & -clHi;
        const to = 32 + (31 - Math.clz32(lsb));
        if ((to >>> 3) === 7) {
          idx = addPromotions(to - 7, to, FLAG_CAPTURE, moves, idx);
        } else {
          moves[idx++] = packMove(to - 7, to, 0, FLAG_CAPTURE);
        }
        clHi ^= lsb;
      }

      // capRight: << 9 (from = to - 9)
      let crLo = (((mHLo << 9) & enemyLo) >>> 0) | 0;
      let crHi = ((((mHHi << 9) | (mHLo >>> 23)) & enemyHi) >>> 0) | 0;
      while (crLo !== 0) {
        const lsb = crLo & -crLo;
        const to = 31 - Math.clz32(lsb);
        moves[idx++] = packMove(to - 9, to, 0, FLAG_CAPTURE);
        crLo ^= lsb;
      }
      while (crHi !== 0) {
        const lsb = crHi & -crHi;
        const to = 32 + (31 - Math.clz32(lsb));
        if ((to >>> 3) === 7) {
          idx = addPromotions(to - 9, to, FLAG_CAPTURE, moves, idx);
        } else {
          moves[idx++] = packMove(to - 9, to, 0, FLAG_CAPTURE);
        }
        crHi ^= lsb;
      }
    }
  }

  // En passant
  if (doCaptures && board.epSquare !== -1) {
    const epSq = board.epSquare;
    let epLo = (PAWN_ATK_LO[side ^ 1][epSq] & pawnsLo) | 0;
    let epHi = (PAWN_ATK_HI[side ^ 1][epSq] & pawnsHi) | 0;
    while (epLo !== 0) {
      const lsb = epLo & -epLo;
      const from = 31 - Math.clz32(lsb);
      moves[idx++] = packMove(from, epSq, 0, FLAG_EP | FLAG_CAPTURE);
      epLo ^= lsb;
    }
    while (epHi !== 0) {
      const lsb = epHi & -epHi;
      const from = 32 + (31 - Math.clz32(lsb));
      moves[idx++] = packMove(from, epSq, 0, FLAG_EP | FLAG_CAPTURE);
      epHi ^= lsb;
    }
  }

  // 2. Knights
  const nIdx = (white ? WN : -2) + 6;
  let b = board.pieceBBLo[nIdx] | 0;
  while (b !== 0) {
    const lsb = b & -b;
    const from = 31 - Math.clz32(lsb);
    idx = emitMoves(
      from,
      KNIGHT_ATK_LO[from] & targetLo,
      KNIGHT_ATK_HI[from] & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );
    b ^= lsb;
  }
  b = board.pieceBBHi[nIdx] | 0;
  while (b !== 0) {
    const lsb = b & -b;
    const from = 32 + (31 - Math.clz32(lsb));
    idx = emitMoves(
      from,
      KNIGHT_ATK_LO[from] & targetLo,
      KNIGHT_ATK_HI[from] & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );
    b ^= lsb;
  }

  // 3. Bishops
  const biIdx = (white ? 3 : -3) + 6;
  b = board.pieceBBLo[biIdx] | 0;
  while (b !== 0) {
    const lsb = b & -b;
    const from = 31 - Math.clz32(lsb);
    const tblIdx = bishopAttackIndex(from, allLo, allHi);
    idx = emitMoves(
      from,
      BISHOP_TBL_LO[tblIdx] & targetLo,
      BISHOP_TBL_HI[tblIdx] & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );
    b ^= lsb;
  }
  b = board.pieceBBHi[biIdx] | 0;
  while (b !== 0) {
    const lsb = b & -b;
    const from = 32 + (31 - Math.clz32(lsb));
    const tblIdx = bishopAttackIndex(from, allLo, allHi);
    idx = emitMoves(
      from,
      BISHOP_TBL_LO[tblIdx] & targetLo,
      BISHOP_TBL_HI[tblIdx] & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );
    b ^= lsb;
  }

  // 4. Rooks
  const rIdx = (white ? WR : -4) + 6;
  b = board.pieceBBLo[rIdx] | 0;
  while (b !== 0) {
    const lsb = b & -b;
    const from = 31 - Math.clz32(lsb);
    const tblIdx = rookAttackIndex(from, allLo, allHi);
    idx = emitMoves(
      from,
      ROOK_TBL_LO[tblIdx] & targetLo,
      ROOK_TBL_HI[tblIdx] & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );
    b ^= lsb;
  }
  b = board.pieceBBHi[rIdx] | 0;
  while (b !== 0) {
    const lsb = b & -b;
    const from = 32 + (31 - Math.clz32(lsb));
    const tblIdx = rookAttackIndex(from, allLo, allHi);
    idx = emitMoves(
      from,
      ROOK_TBL_LO[tblIdx] & targetLo,
      ROOK_TBL_HI[tblIdx] & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );
    b ^= lsb;
  }

  // 5. Queens
  const qIdx = (white ? WQ : -5) + 6;
  b = board.pieceBBLo[qIdx] | 0;
  while (b !== 0) {
    const lsb = b & -b;
    const from = 31 - Math.clz32(lsb);
    const bTbl = bishopAttackIndex(from, allLo, allHi);
    const rTbl = rookAttackIndex(from, allLo, allHi);
    idx = emitMoves(
      from,
      (BISHOP_TBL_LO[bTbl] | ROOK_TBL_LO[rTbl]) & targetLo,
      (BISHOP_TBL_HI[bTbl] | ROOK_TBL_HI[rTbl]) & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );
    b ^= lsb;
  }
  b = board.pieceBBHi[qIdx] | 0;
  while (b !== 0) {
    const lsb = b & -b;
    const from = 32 + (31 - Math.clz32(lsb));
    const bTbl = bishopAttackIndex(from, allLo, allHi);
    const rTbl = rookAttackIndex(from, allLo, allHi);
    idx = emitMoves(
      from,
      (BISHOP_TBL_LO[bTbl] | ROOK_TBL_LO[rTbl]) & targetLo,
      (BISHOP_TBL_HI[bTbl] | ROOK_TBL_HI[rTbl]) & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );
    b ^= lsb;
  }

  // 6. King + Castling
  const kSq = board.kingSq[side];
  if (kSq >= 0) {
    idx = emitMoves(
      kSq,
      KING_ATK_LO[kSq] & targetLo,
      KING_ATK_HI[kSq] & targetHi,
      enemyLo,
      enemyHi,
      moves,
      idx
    );

    if (doQuiets) {
      if (white && kSq === 60) {
        if (
          (board.castlingRights & WK_CASTLE) !== 0 &&
          (allHi & 0x60000000) === 0 &&
          board.squares[63] === WR &&
          !isSquareAttacked(board, 60, false) &&
          !isSquareAttacked(board, 61, false) &&
          !isSquareAttacked(board, 62, false)
        ) {
          moves[idx++] = packMove(60, 62, 0, FLAG_CASTLE);
        }
        if (
          (board.castlingRights & WQ_CASTLE) !== 0 &&
          (allHi & 0x0e000000) === 0 &&
          board.squares[56] === WR &&
          !isSquareAttacked(board, 60, false) &&
          !isSquareAttacked(board, 59, false) &&
          !isSquareAttacked(board, 58, false)
        ) {
          moves[idx++] = packMove(60, 58, 0, FLAG_CASTLE);
        }
      } else if (!white && kSq === 4) {
        if (
          (board.castlingRights & BK_CASTLE) !== 0 &&
          (allLo & 0x60) === 0 &&
          board.squares[7] === -4 &&
          !isSquareAttacked(board, 4, true) &&
          !isSquareAttacked(board, 5, true) &&
          !isSquareAttacked(board, 6, true)
        ) {
          moves[idx++] = packMove(4, 6, 0, FLAG_CASTLE);
        }
        if (
          (board.castlingRights & BQ_CASTLE) !== 0 &&
          (allLo & 0x0e) === 0 &&
          board.squares[0] === -4 &&
          !isSquareAttacked(board, 4, true) &&
          !isSquareAttacked(board, 3, true) &&
          !isSquareAttacked(board, 2, true)
        ) {
          moves[idx++] = packMove(4, 2, 0, FLAG_CASTLE);
        }
      }
    }
  }

  return idx - startOffset;
}

function generateLegalMoves(board: V3Board, outMoves: Int32Array): number {
  const tmp = new Int32Array(256);
  const pseudoCount = generateMoves(board, tmp, 0, MODE_ALL);
  let count = 0;
  const side = board.whiteToMove;
  for (let i = 0; i < pseudoCount; i++) {
    const m = tmp[i];
    makeMove(board, m);
    if (!isKingInCheck(board, side)) {
      outMoves[count++] = m;
    }
    unmakeMove(board, m);
  }
  return count;
}

function isPseudoLegal(board: V3Board, move: number): boolean {
  if (move === MOVE_NONE) return false;
  const from = moveFrom(move);
  const to = moveTo(move);
  if (from === to) return false;
  const piece = board.squares[from];
  if (piece === EMPTY) return false;
  const white = board.whiteToMove;
  if ((piece > 0) !== white) return false;

  const pType = Math.abs(piece);
  const promo = movePromo(move);
  if (promo !== 0 && (pType !== WP || promo < WN || promo > WQ)) return false;

  const isCap = (move & FLAG_CAPTURE) !== 0;
  const isEp = (move & FLAG_EP) !== 0;
  const isCastle = (move & FLAG_CASTLE) !== 0;

  if (isCastle) {
    if (pType !== WK || isCap || isEp || promo !== 0) return false;
    if (white && from === 60) {
      if (to === 62) {
        return (
          (board.castlingRights & WK_CASTLE) !== 0 &&
          (board.occHi[2] & 0x60000000) === 0 &&
          board.squares[63] === WR &&
          !isSquareAttacked(board, 60, false) &&
          !isSquareAttacked(board, 61, false) &&
          !isSquareAttacked(board, 62, false)
        );
      } else if (to === 58) {
        return (
          (board.castlingRights & WQ_CASTLE) !== 0 &&
          (board.occHi[2] & 0x0e000000) === 0 &&
          board.squares[56] === WR &&
          !isSquareAttacked(board, 60, false) &&
          !isSquareAttacked(board, 59, false) &&
          !isSquareAttacked(board, 58, false)
        );
      }
    } else if (!white && from === 4) {
      if (to === 6) {
        return (
          (board.castlingRights & BK_CASTLE) !== 0 &&
          (board.occLo[2] & 0x60) === 0 &&
          board.squares[7] === -4 &&
          !isSquareAttacked(board, 4, true) &&
          !isSquareAttacked(board, 5, true) &&
          !isSquareAttacked(board, 6, true)
        );
      } else if (to === 2) {
        return (
          (board.castlingRights & BQ_CASTLE) !== 0 &&
          (board.occLo[2] & 0x0e) === 0 &&
          board.squares[0] === -4 &&
          !isSquareAttacked(board, 4, true) &&
          !isSquareAttacked(board, 3, true) &&
          !isSquareAttacked(board, 2, true)
        );
      }
    }
    return false;
  }

  const side = white ? 1 : 0;
  if (isEp) {
    if (pType !== WP || !isCap || promo !== 0 || to !== board.epSquare) return false;
    const hit =
      from < 32
        ? (PAWN_ATK_LO[side ^ 1][to] & (1 << from)) !== 0
        : (PAWN_ATK_HI[side ^ 1][to] & (1 << (from - 32))) !== 0;
    return hit;
  }

  const captured = board.squares[to];
  if (isCap) {
    if (captured === EMPTY || (captured > 0) === white || Math.abs(captured) === WK) return false;
  } else {
    if (captured !== EMPTY) return false;
  }

  const toBitLo = to < 32 ? (1 << to) >>> 0 : 0;
  const toBitHi = to >= 32 ? (1 << (to - 32)) >>> 0 : 0;

  if (pType === WP) {
    const toRank = to >>> 3;
    const isBackRank = white ? toRank === 0 : toRank === 7;
    if (isBackRank !== (promo !== 0)) return false;
    if (isCap) {
      return (
        ((PAWN_ATK_LO[side][from] & toBitLo) | (PAWN_ATK_HI[side][from] & toBitHi)) !== 0
      );
    }
    const dir = white ? -8 : 8;
    if (from + dir === to) return true;
    if (from + 2 * dir === to && promo === 0) {
      const fromRank = from >>> 3;
      const startRank = white ? fromRank === 6 : fromRank === 1;
      return startRank && board.squares[from + dir] === EMPTY;
    }
    return false;
  }

  switch (pType) {
    case WN:
      return ((KNIGHT_ATK_LO[from] & toBitLo) | (KNIGHT_ATK_HI[from] & toBitHi)) !== 0;
    case 3: {
      const bi = bishopAttackIndex(from, board.occLo[2], board.occHi[2]);
      return ((BISHOP_TBL_LO[bi] & toBitLo) | (BISHOP_TBL_HI[bi] & toBitHi)) !== 0;
    }
    case WR: {
      const ri = rookAttackIndex(from, board.occLo[2], board.occHi[2]);
      return ((ROOK_TBL_LO[ri] & toBitLo) | (ROOK_TBL_HI[ri] & toBitHi)) !== 0;
    }
    case WQ: {
      const bi = bishopAttackIndex(from, board.occLo[2], board.occHi[2]);
      const ri = rookAttackIndex(from, board.occLo[2], board.occHi[2]);
      return (
        (((BISHOP_TBL_LO[bi] | ROOK_TBL_LO[ri]) & toBitLo) |
          ((BISHOP_TBL_HI[bi] | ROOK_TBL_HI[ri]) & toBitHi)) !==
        0
      );
    }
    case WK:
      return ((KING_ATK_LO[from] & toBitLo) | (KING_ATK_HI[from] & toBitHi)) !== 0;
    default:
      return false;
  }
}

function xorPieceSquare(board: V3Board, piece: number, sq: number, side: number): void {
  const pIdx = piece + 6;
  if (sq < 32) {
    const bit = (1 << sq) >>> 0;
    board.pieceBBLo[pIdx] = (board.pieceBBLo[pIdx] ^ bit) >>> 0;
    board.occLo[side] = (board.occLo[side] ^ bit) >>> 0;
    board.occLo[2] = (board.occLo[2] ^ bit) >>> 0;
  } else {
    const bit = (1 << (sq - 32)) >>> 0;
    board.pieceBBHi[pIdx] = (board.pieceBBHi[pIdx] ^ bit) >>> 0;
    board.occHi[side] = (board.occHi[side] ^ bit) >>> 0;
    board.occHi[2] = (board.occHi[2] ^ bit) >>> 0;
  }
}

function makeMove(board: V3Board, move: number): void {
  const ply = board.historyPly++;
  board.histKeyLo[ply] = board.zobristLo;
  board.histKeyHi[ply] = board.zobristHi;
  board.histPawnKeyLo[ply] = board.pawnKeyLo;
  board.histPawnKeyHi[ply] = board.pawnKeyHi;
  board.histNonPawnWLo[ply] = board.nonPawnKeyLo[1];
  board.histNonPawnWHi[ply] = board.nonPawnKeyHi[1];
  board.histNonPawnBLo[ply] = board.nonPawnKeyLo[0];
  board.histNonPawnBHi[ply] = board.nonPawnKeyHi[0];
  board.histCastling[ply] = board.castlingRights;
  board.histEp[ply] = board.epSquare;
  board.histHalfMove[ply] = board.halfMoveClock;

  const from = moveFrom(move);
  const to = moveTo(move);
  const promo = movePromo(move);
  const isEp = (move & FLAG_EP) !== 0;
  const isCastle = (move & FLAG_CASTLE) !== 0;

  const piece = board.squares[from];
  const captured = board.squares[to];
  board.histCaptured[ply] = captured;

  const side = board.whiteToMove ? 1 : 0;
  let hLo = board.zobristLo;
  let hHi = board.zobristHi;
  let pkLo = board.pawnKeyLo;
  let pkHi = board.pawnKeyHi;

  if (board.epSquare !== -1) {
    const f = board.epSquare & 7;
    hLo = (hLo ^ ZOB_EP_LO[f]) >>> 0;
    hHi = (hHi ^ ZOB_EP_HI[f]) >>> 0;
  }
  hLo = (hLo ^ ZOB_CASTLE_LO[board.castlingRights]) >>> 0;
  hHi = (hHi ^ ZOB_CASTLE_HI[board.castlingRights]) >>> 0;

  const fIdx = (piece + 6) * 64 + from;
  hLo = (hLo ^ ZOB_PIECE_LO[fIdx]) >>> 0;
  hHi = (hHi ^ ZOB_PIECE_HI[fIdx]) >>> 0;
  if (Math.abs(piece) === WP) {
    pkLo = (pkLo ^ ZOB_PIECE_LO[fIdx]) >>> 0;
    pkHi = (pkHi ^ ZOB_PIECE_HI[fIdx]) >>> 0;
  } else {
    board.nonPawnKeyLo[side] = (board.nonPawnKeyLo[side] ^ ZOB_PIECE_LO[fIdx]) >>> 0;
    board.nonPawnKeyHi[side] = (board.nonPawnKeyHi[side] ^ ZOB_PIECE_HI[fIdx]) >>> 0;
  }
  board.squares[from] = EMPTY;
  xorPieceSquare(board, piece, from, side);

  if (captured !== EMPTY) {
    const cIdx = (captured + 6) * 64 + to;
    hLo = (hLo ^ ZOB_PIECE_LO[cIdx]) >>> 0;
    hHi = (hHi ^ ZOB_PIECE_HI[cIdx]) >>> 0;
    const capType = Math.abs(captured);
    if (capType === WP) {
      pkLo = (pkLo ^ ZOB_PIECE_LO[cIdx]) >>> 0;
      pkHi = (pkHi ^ ZOB_PIECE_HI[cIdx]) >>> 0;
    } else {
      board.nonPawnKeyLo[side ^ 1] = (board.nonPawnKeyLo[side ^ 1] ^ ZOB_PIECE_LO[cIdx]) >>> 0;
      board.nonPawnKeyHi[side ^ 1] = (board.nonPawnKeyHi[side ^ 1] ^ ZOB_PIECE_HI[cIdx]) >>> 0;
    }
    xorPieceSquare(board, captured, to, side ^ 1);
    if (capType >= WN && capType <= WQ) {
      board.nonPawnCount[side ^ 1]--;
    }
  }

  let placedPiece = piece;
  if (promo !== 0) {
    placedPiece = board.whiteToMove ? promo : -promo;
    board.nonPawnCount[side]++;
  }
  board.squares[to] = placedPiece;
  xorPieceSquare(board, placedPiece, to, side);
  const tIdx = (placedPiece + 6) * 64 + to;
  hLo = (hLo ^ ZOB_PIECE_LO[tIdx]) >>> 0;
  hHi = (hHi ^ ZOB_PIECE_HI[tIdx]) >>> 0;
  if (Math.abs(placedPiece) === WP) {
    pkLo = (pkLo ^ ZOB_PIECE_LO[tIdx]) >>> 0;
    pkHi = (pkHi ^ ZOB_PIECE_HI[tIdx]) >>> 0;
  } else {
    board.nonPawnKeyLo[side] = (board.nonPawnKeyLo[side] ^ ZOB_PIECE_LO[tIdx]) >>> 0;
    board.nonPawnKeyHi[side] = (board.nonPawnKeyHi[side] ^ ZOB_PIECE_HI[tIdx]) >>> 0;
  }

  if (piece === WK) board.kingSq[1] = to;
  else if (piece === BK) board.kingSq[0] = to;

  if (isEp) {
    const capSq = board.whiteToMove ? to + 8 : to - 8;
    const epPawn = board.squares[capSq];
    const eIdx = (epPawn + 6) * 64 + capSq;
    hLo = (hLo ^ ZOB_PIECE_LO[eIdx]) >>> 0;
    hHi = (hHi ^ ZOB_PIECE_HI[eIdx]) >>> 0;
    pkLo = (pkLo ^ ZOB_PIECE_LO[eIdx]) >>> 0;
    pkHi = (pkHi ^ ZOB_PIECE_HI[eIdx]) >>> 0;
    board.squares[capSq] = EMPTY;
    xorPieceSquare(board, epPawn, capSq, side ^ 1);
  }

  if (isCastle) {
    const rookFrom = (to & 7) === 6 ? to + 1 : to - 2;
    const rookTo = (to & 7) === 6 ? to - 1 : to + 1;
    const rook = board.squares[rookFrom];
    const rFIdx = (rook + 6) * 64 + rookFrom;
    const rTIdx = (rook + 6) * 64 + rookTo;
    const rzLo = (ZOB_PIECE_LO[rFIdx] ^ ZOB_PIECE_LO[rTIdx]) >>> 0;
    const rzHi = (ZOB_PIECE_HI[rFIdx] ^ ZOB_PIECE_HI[rTIdx]) >>> 0;
    hLo = (hLo ^ rzLo) >>> 0;
    hHi = (hHi ^ rzHi) >>> 0;
    board.nonPawnKeyLo[side] = (board.nonPawnKeyLo[side] ^ rzLo) >>> 0;
    board.nonPawnKeyHi[side] = (board.nonPawnKeyHi[side] ^ rzHi) >>> 0;
    board.squares[rookFrom] = EMPTY;
    board.squares[rookTo] = rook;
    xorPieceSquare(board, rook, rookFrom, side);
    xorPieceSquare(board, rook, rookTo, side);
  }

  board.pawnKeyLo = pkLo;
  board.pawnKeyHi = pkHi;

  board.epSquare = -1;
  if (Math.abs(piece) === WP && Math.abs(to - from) === 16) {
    board.epSquare = (from + to) >>> 1;
    const f = board.epSquare & 7;
    hLo = (hLo ^ ZOB_EP_LO[f]) >>> 0;
    hHi = (hHi ^ ZOB_EP_HI[f]) >>> 0;
  }

  board.castlingRights &= CASTLING_MASK[from] & CASTLING_MASK[to];
  hLo = (hLo ^ ZOB_CASTLE_LO[board.castlingRights]) >>> 0;
  hHi = (hHi ^ ZOB_CASTLE_HI[board.castlingRights]) >>> 0;

  if (Math.abs(piece) === WP || captured !== EMPTY || isEp) {
    board.halfMoveClock = 0;
  } else {
    board.halfMoveClock++;
  }

  if (!board.whiteToMove) board.fullMoveNumber++;
  board.whiteToMove = !board.whiteToMove;
  board.zobristLo = (hLo ^ ZOB_SIDE_LO) >>> 0;
  board.zobristHi = (hHi ^ ZOB_SIDE_HI) >>> 0;
}

function unmakeMove(board: V3Board, move: number): void {
  const ply = --board.historyPly;
  board.whiteToMove = !board.whiteToMove;
  if (!board.whiteToMove) board.fullMoveNumber--;

  const side = board.whiteToMove ? 1 : 0;
  const from = moveFrom(move);
  const to = moveTo(move);
  const promo = movePromo(move);
  const isEp = (move & FLAG_EP) !== 0;
  const isCastle = (move & FLAG_CASTLE) !== 0;

  const placedPiece = board.squares[to];
  let movedPiece = placedPiece;
  if (promo !== 0) {
    board.nonPawnCount[side]--;
    movedPiece = board.whiteToMove ? WP : BP;
  }

  xorPieceSquare(board, placedPiece, to, side);
  xorPieceSquare(board, movedPiece, from, side);
  board.squares[from] = movedPiece;

  const captured = board.histCaptured[ply];
  board.squares[to] = captured;
  if (captured !== EMPTY) {
    xorPieceSquare(board, captured, to, side ^ 1);
    const capType = Math.abs(captured);
    if (capType >= WN && capType <= WQ) {
      board.nonPawnCount[side ^ 1]++;
    }
  }

  if (movedPiece === WK) board.kingSq[1] = from;
  else if (movedPiece === BK) board.kingSq[0] = from;

  if (isEp) {
    const capSq = board.whiteToMove ? to + 8 : to - 8;
    const epPawn = board.whiteToMove ? BP : WP;
    board.squares[capSq] = epPawn;
    xorPieceSquare(board, epPawn, capSq, side ^ 1);
  }

  if (isCastle) {
    const rookFrom = (to & 7) === 6 ? to + 1 : to - 2;
    const rookTo = (to & 7) === 6 ? to - 1 : to + 1;
    const rook = board.squares[rookTo];
    board.squares[rookTo] = EMPTY;
    board.squares[rookFrom] = rook;
    xorPieceSquare(board, rook, rookTo, side);
    xorPieceSquare(board, rook, rookFrom, side);
  }

  board.castlingRights = board.histCastling[ply];
  board.epSquare = board.histEp[ply];
  board.halfMoveClock = board.histHalfMove[ply];
  board.zobristLo = board.histKeyLo[ply];
  board.zobristHi = board.histKeyHi[ply];
  board.pawnKeyLo = board.histPawnKeyLo[ply];
  board.pawnKeyHi = board.histPawnKeyHi[ply];
  board.nonPawnKeyLo[1] = board.histNonPawnWLo[ply];
  board.nonPawnKeyHi[1] = board.histNonPawnWHi[ply];
  board.nonPawnKeyLo[0] = board.histNonPawnBLo[ply];
  board.nonPawnKeyHi[0] = board.histNonPawnBHi[ply];
}

function makeNullMove(board: V3Board): void {
  const ply = board.historyPly++;
  board.histKeyLo[ply] = board.zobristLo;
  board.histKeyHi[ply] = board.zobristHi;
  board.histCastling[ply] = board.castlingRights;
  board.histEp[ply] = board.epSquare;
  board.histHalfMove[ply] = board.halfMoveClock;
  board.histCaptured[ply] = EMPTY;

  if (board.epSquare !== -1) {
    const f = board.epSquare & 7;
    board.zobristLo = (board.zobristLo ^ ZOB_EP_LO[f]) >>> 0;
    board.zobristHi = (board.zobristHi ^ ZOB_EP_HI[f]) >>> 0;
    board.epSquare = -1;
  }
  board.halfMoveClock = 0;
  board.whiteToMove = !board.whiteToMove;
  board.zobristLo = (board.zobristLo ^ ZOB_SIDE_LO) >>> 0;
  board.zobristHi = (board.zobristHi ^ ZOB_SIDE_HI) >>> 0;
}

function unmakeNullMove(board: V3Board): void {
  const ply = --board.historyPly;
  board.whiteToMove = !board.whiteToMove;
  board.epSquare = board.histEp[ply];
  board.halfMoveClock = board.histHalfMove[ply];
  board.zobristLo = board.histKeyLo[ply];
  board.zobristHi = board.histKeyHi[ply];
}

// ---------------------------------------------------------------------------
// Persistent Worker Search State (zero heap alloc per move)
// ---------------------------------------------------------------------------
const SEE_GAIN = new Int32Array(32);

function see(board: V3Board, move: number): number {
  const from = moveFrom(move);
  const to = moveTo(move);
  const promo = movePromo(move);
  const isEp = (move & FLAG_EP) !== 0;

  let d = 0;
  let nextVictim = promo !== 0 ? promo : Math.abs(board.squares[from]);
  const captured = board.squares[to];
  SEE_GAIN[0] = isEp ? SEE_VALUES[WP] : SEE_VALUES[Math.abs(captured)];
  if (promo !== 0) {
    SEE_GAIN[0] += SEE_VALUES[promo] - SEE_VALUES[WP];
  }

  let occLo = board.occLo[2];
  let occHi = board.occHi[2];
  if (from < 32) occLo = (occLo ^ (1 << from)) >>> 0;
  else occHi = (occHi ^ (1 << (from - 32))) >>> 0;

  if (isEp) {
    const epCapSq = board.whiteToMove ? to + 8 : to - 8;
    if (epCapSq < 32) occLo = (occLo ^ (1 << epCapSq)) >>> 0;
    else occHi = (occHi ^ (1 << (epCapSq - 32))) >>> 0;
  }

  if (to < 32) occLo = (occLo | (1 << to)) >>> 0;
  else occHi = (occHi | (1 << (to - 32))) >>> 0;

  const qLo = (board.pieceBBLo[WQ + 6] | board.pieceBBLo[-5 + 6]) >>> 0;
  const qHi = (board.pieceBBHi[WQ + 6] | board.pieceBBHi[-5 + 6]) >>> 0;
  const diagLo = (board.pieceBBLo[3 + 6] | board.pieceBBLo[-3 + 6] | qLo) >>> 0;
  const diagHi = (board.pieceBBHi[3 + 6] | board.pieceBBHi[-3 + 6] | qHi) >>> 0;
  const orthLo = (board.pieceBBLo[WR + 6] | board.pieceBBLo[-4 + 6] | qLo) >>> 0;
  const orthHi = (board.pieceBBHi[WR + 6] | board.pieceBBHi[-4 + 6] | qHi) >>> 0;

  const bi0 = bishopAttackIndex(to, occLo, occHi);
  const ri0 = rookAttackIndex(to, occLo, occHi);
  let attLo =
    ((PAWN_ATK_LO[0][to] & board.pieceBBLo[WP + 6]) |
      (PAWN_ATK_LO[1][to] & board.pieceBBLo[BP + 6]) |
      (KNIGHT_ATK_LO[to] & (board.pieceBBLo[WN + 6] | board.pieceBBLo[-2 + 6])) |
      (KING_ATK_LO[to] & (board.pieceBBLo[WK + 6] | board.pieceBBLo[BK + 6])) |
      (BISHOP_TBL_LO[bi0] & diagLo) |
      (ROOK_TBL_LO[ri0] & orthLo)) &
    occLo;
  let attHi =
    ((PAWN_ATK_HI[0][to] & board.pieceBBHi[WP + 6]) |
      (PAWN_ATK_HI[1][to] & board.pieceBBHi[BP + 6]) |
      (KNIGHT_ATK_HI[to] & (board.pieceBBHi[WN + 6] | board.pieceBBHi[-2 + 6])) |
      (KING_ATK_HI[to] & (board.pieceBBHi[WK + 6] | board.pieceBBHi[BK + 6])) |
      (BISHOP_TBL_HI[bi0] & diagHi) |
      (ROOK_TBL_HI[ri0] & orthHi)) &
    occHi;

  let sideToMove = !board.whiteToMove;

  while (true) {
    d++;
    SEE_GAIN[d] = SEE_VALUES[nextVictim] - SEE_GAIN[d - 1];
    if (Math.max(-SEE_GAIN[d - 1], SEE_GAIN[d]) < 0) break;

    const sideIdx = sideToMove ? 1 : 0;
    const stmLo = (attLo & board.occLo[sideIdx]) >>> 0;
    const stmHi = (attHi & board.occHi[sideIdx]) >>> 0;
    if ((stmLo | stmHi) === 0) break;

    let lvaType = 0;
    let lvaSq = -1;
    const sign = sideToMove ? 1 : -1;
    for (let type = WP; type <= WK; type++) {
      const pIdx = type * sign + 6;
      const bbLo = (stmLo & board.pieceBBLo[pIdx]) | 0;
      if (bbLo !== 0) {
        lvaType = type;
        lvaSq = 31 - Math.clz32(bbLo & -bbLo);
        break;
      }
      const bbHi = (stmHi & board.pieceBBHi[pIdx]) | 0;
      if (bbHi !== 0) {
        lvaType = type;
        lvaSq = 32 + (31 - Math.clz32(bbHi & -bbHi));
        break;
      }
    }
    if (lvaSq < 0) break;

    nextVictim = lvaType;
    if (lvaSq < 32) {
      const bit = (1 << lvaSq) >>> 0;
      occLo = (occLo ^ bit) >>> 0;
      attLo = (attLo ^ bit) >>> 0;
    } else {
      const bit = (1 << (lvaSq - 32)) >>> 0;
      occHi = (occHi ^ bit) >>> 0;
      attHi = (attHi ^ bit) >>> 0;
    }

    if (lvaType === WP || lvaType === 3 || lvaType === WQ) {
      const bi = bishopAttackIndex(to, occLo, occHi);
      attLo = (attLo | (BISHOP_TBL_LO[bi] & diagLo)) >>> 0;
      attHi = (attHi | (BISHOP_TBL_HI[bi] & diagHi)) >>> 0;
    }
    if (lvaType === WR || lvaType === WQ) {
      const ri = rookAttackIndex(to, occLo, occHi);
      attLo = (attLo | (ROOK_TBL_LO[ri] & orthLo)) >>> 0;
      attHi = (attHi | (ROOK_TBL_HI[ri] & orthHi)) >>> 0;
    }
    attLo = (attLo & occLo) >>> 0;
    attHi = (attHi & occHi) >>> 0;
    sideToMove = !sideToMove;
  }

  while (--d > 0) {
    SEE_GAIN[d - 1] = -Math.max(-SEE_GAIN[d - 1], SEE_GAIN[d]);
  }
  return SEE_GAIN[0];
}

class V3SearchContext {
  readonly board = new V3Board();
  readonly nnue = new NnueState();

  readonly moveBuffers: Int32Array[] = Array.from({ length: MAX_DEPTH + 4 }, () => new Int32Array(256));
  readonly scoreBuffers: Int32Array[] = Array.from({ length: MAX_DEPTH + 4 }, () => new Int32Array(256));
  readonly badCapMoves: Int32Array[] = Array.from({ length: MAX_DEPTH + 4 }, () => new Int32Array(64));
  readonly badCapScores: Int32Array[] = Array.from({ length: MAX_DEPTH + 4 }, () => new Int32Array(64));
  readonly quietTried: Int32Array[] = Array.from({ length: MAX_DEPTH + 4 }, () => new Int32Array(256));
  readonly capTried: Int32Array[] = Array.from({ length: MAX_DEPTH + 4 }, () => new Int32Array(64));
  readonly rootMoveNodes = new Float64Array(256);

  readonly mpStage = new Int32Array(MAX_DEPTH + 4);
  readonly mpCount = new Int32Array(MAX_DEPTH + 4);
  readonly mpIdx = new Int32Array(MAX_DEPTH + 4);
  readonly mpBadCount = new Int32Array(MAX_DEPTH + 4);
  readonly mpBadIdx = new Int32Array(MAX_DEPTH + 4);
  readonly mpTtMove = new Int32Array(MAX_DEPTH + 4);
  readonly mpKiller1 = new Int32Array(MAX_DEPTH + 4);
  readonly mpKiller2 = new Int32Array(MAX_DEPTH + 4);
  readonly mpCm = new Int32Array(MAX_DEPTH + 4);

  readonly killers0 = new Int32Array(MAX_DEPTH + 4);
  readonly killers1 = new Int32Array(MAX_DEPTH + 4);
  readonly history = new Int32Array(2 * 64 * 64);
  readonly captHist = new Int32Array(13 * 64 * 7);
  readonly contHist = new Int32Array(13 * 64 * 13 * 64);
  readonly counterMoves = new Int32Array(13 * 64);

  readonly pawnCorr = new Int32Array(2 * CORR_SIZE);
  readonly nonPawnCorr = new Int32Array(4 * CORR_SIZE); // [side][color][idx]

  readonly evalStack = new Int32Array(MAX_DEPTH + 4);
  readonly moveStack = new Int32Array(MAX_DEPTH + 4);
  readonly pieceStack = new Int32Array(MAX_DEPTH + 4);
  readonly excludedStack = new Int32Array(MAX_DEPTH + 4);

  readonly pvTable: Int32Array[] = Array.from({ length: MAX_DEPTH + 4 }, () => new Int32Array(MAX_DEPTH + 4));
  readonly pvLength = new Int32Array(MAX_DEPTH + 4);
  readonly prevPv = new Int32Array(MAX_DEPTH + 4);
  prevPvLength = 0;

  nodes = 0;
  allowAbort = false;
  timeExceeded = false;
  hardDeadlineMs = 0;
  nnueActive = false;

  prepare(fen: string): void {
    this.board.loadFen(fen);
    this.nnueActive = isAnirudhV3NnueLoaded();
    if (this.nnueActive) {
      this.nnue.reset(this.board);
    }

    this.nodes = 0;
    this.prevPvLength = 0;
    this.allowAbort = false;
    this.timeExceeded = false;

    this.killers0.fill(MOVE_NONE);
    this.killers1.fill(MOVE_NONE);
    this.evalStack.fill(0);
    this.moveStack.fill(MOVE_NONE);
    this.pieceStack.fill(6);
    this.excludedStack.fill(MOVE_NONE);

    for (let i = 0; i < this.history.length; i++) {
      this.history[i] >>= 1;
    }
    for (let i = 0; i < this.captHist.length; i++) {
      this.captHist[i] >>= 1;
    }
  }

  private getCaptureType(move: number): number {
    if ((move & FLAG_EP) !== 0) return WP;
    return Math.abs(this.board.squares[moveTo(move)]);
  }

  private scoreCaptureMove(move: number): number {
    const from = moveFrom(move);
    const to = moveTo(move);
    const attacker = this.board.squares[from];
    const capType = this.getCaptureType(move);
    const victimVal = capType !== 0 ? SEE_VALUES[capType] : 0;
    const mvvLva = 10 * victimVal - SEE_VALUES[Math.abs(attacker)];
    const ch = this.captHist[((attacker + 6) * 64 + to) * 7 + capType];
    const promo = movePromo(move);
    const promoBonus = promo !== 0 ? PROMO_BASE + pieceValueV3(promo) : 0;
    return mvvLva + Math.trunc(ch / 4) + promoBonus;
  }

  private getQuietHistory(side: number, ply: number, move: number): number {
    const from = moveFrom(move);
    const to = moveTo(move);
    const curPieceIdx = this.board.squares[from] + 6;
    const curOff = (curPieceIdx << 6) | to;
    let h = this.history[(side << 12) | (from << 6) | to];
    if (ply > 0 && this.moveStack[ply - 1] !== MOVE_NONE) {
      const p1 = this.pieceStack[ply - 1];
      const t1 = moveTo(this.moveStack[ply - 1]);
      h += this.contHist[((p1 << 6) | t1) * 832 + curOff];
    }
    if (ply > 1 && this.moveStack[ply - 2] !== MOVE_NONE) {
      const p2 = this.pieceStack[ply - 2];
      const t2 = moveTo(this.moveStack[ply - 2]);
      h += this.contHist[((p2 << 6) | t2) * 832 + curOff];
    }
    if (ply > 3 && this.moveStack[ply - 4] !== MOVE_NONE) {
      const p4 = this.pieceStack[ply - 4];
      const t4 = moveTo(this.moveStack[ply - 4]);
      h += Math.trunc(this.contHist[((p4 << 6) | t4) * 832 + curOff] / 2);
    }
    return h;
  }

  private applyQuietStat(side: number, ply: number, move: number, delta: number): void {
    const from = moveFrom(move);
    const to = moveTo(move);
    const curPieceIdx = this.board.squares[from] + 6;
    const curOff = (curPieceIdx << 6) | to;

    const hIdx = (side << 12) | (from << 6) | to;
    const h = this.history[hIdx];
    const absD = Math.abs(delta);
    this.history[hIdx] = h + delta - Math.trunc((h * absD) / MAX_SEARCH_HIST);

    if (ply > 0 && this.moveStack[ply - 1] !== MOVE_NONE) {
      const p1 = this.pieceStack[ply - 1];
      const t1 = moveTo(this.moveStack[ply - 1]);
      const idx1 = ((p1 << 6) | t1) * 832 + curOff;
      const ch1 = this.contHist[idx1];
      this.contHist[idx1] = ch1 + delta - Math.trunc((ch1 * absD) / MAX_SEARCH_HIST);
    }
    if (ply > 1 && this.moveStack[ply - 2] !== MOVE_NONE) {
      const p2 = this.pieceStack[ply - 2];
      const t2 = moveTo(this.moveStack[ply - 2]);
      const idx2 = ((p2 << 6) | t2) * 832 + curOff;
      const ch2 = this.contHist[idx2];
      this.contHist[idx2] = ch2 + delta - Math.trunc((ch2 * absD) / MAX_SEARCH_HIST);
    }
    if (ply > 3 && this.moveStack[ply - 4] !== MOVE_NONE) {
      const p4 = this.pieceStack[ply - 4];
      const t4 = moveTo(this.moveStack[ply - 4]);
      const idx4 = ((p4 << 6) | t4) * 832 + curOff;
      const ch4 = this.contHist[idx4];
      const d2 = Math.trunc(delta / 2);
      this.contHist[idx4] = ch4 + d2 - Math.trunc((ch4 * Math.abs(d2)) / MAX_SEARCH_HIST);
    }
  }

  private updateQuietHeuristics(
    side: number,
    ply: number,
    move: number,
    depth: number,
    triedCount: number
  ): void {
    if (this.killers0[ply] !== move) {
      this.killers1[ply] = this.killers0[ply];
      this.killers0[ply] = move;
    }
    if (ply > 0 && this.moveStack[ply - 1] !== MOVE_NONE) {
      this.counterMoves[(this.pieceStack[ply - 1] << 6) | moveTo(this.moveStack[ply - 1])] = move;
    }
    const bonus = Math.min(depth * depth * 16 + depth * 32, 2048);
    this.applyQuietStat(side, ply, move, bonus);

    const malus = -bonus;
    const qt = this.quietTried[ply];
    for (let i = 0; i < triedCount; i++) {
      const m = qt[i];
      if (m !== move) {
        this.applyQuietStat(side, ply, m, malus);
      }
    }
  }

  private updateCaptureHeuristics(
    ply: number,
    movedPieceIdx: number,
    to: number,
    capType: number,
    depth: number,
    triedCount: number
  ): void {
    const bonus = Math.min(depth * depth * 16 + depth * 32, 2048);
    const idx = (movedPieceIdx * 64 + to) * 7 + capType;
    const ch = this.captHist[idx];
    this.captHist[idx] = ch + bonus - Math.trunc((ch * bonus) / MAX_SEARCH_HIST);

    const ct = this.capTried[ply];
    for (let i = 0; i < triedCount; i++) {
      const m = ct[i];
      const pIdx = this.board.squares[moveFrom(m)] + 6;
      const mTo = moveTo(m);
      const cType = this.getCaptureType(m);
      if (pIdx !== movedPieceIdx || mTo !== to || cType !== capType) {
        const cIdx = (pIdx * 64 + mTo) * 7 + cType;
        const prev = this.captHist[cIdx];
        this.captHist[cIdx] = prev - bonus - Math.trunc((prev * bonus) / MAX_SEARCH_HIST);
      }
    }
  }

  private evalStatic(ply: number): number {
    return this.nnue.evaluate(this.board, ply);
  }

  private correctStaticEval(side: number, rawEval: number): number {
    const corr =
      this.pawnCorr[side * CORR_SIZE + (this.board.pawnKeyLo & CORR_MASK)] +
      this.nonPawnCorr[side * 2 * CORR_SIZE + (this.board.nonPawnKeyLo[0] & CORR_MASK)] +
      this.nonPawnCorr[(side * 2 + 1) * CORR_SIZE + (this.board.nonPawnKeyLo[1] & CORR_MASK)];
    const adjusted = rawEval + (corr >> 8);
    if (adjusted >= MATE_THRESHOLD) return MATE_THRESHOLD - 1;
    if (adjusted <= -MATE_THRESHOLD) return -MATE_THRESHOLD + 1;
    return adjusted;
  }

  private updateCorrHist(side: number, depth: number, diff: number): void {
    const clampedDiff = diff < -256 ? -256 : diff > 256 ? 256 : diff;
    const scaled = clampedDiff * 64;
    const weight = Math.min(depth + 1, 16);

    const pIdx = side * CORR_SIZE + (this.board.pawnKeyLo & CORR_MASK);
    const pOld = this.pawnCorr[pIdx];
    const pNew = Math.trunc((pOld * (256 - weight) + scaled * weight) / 256);
    this.pawnCorr[pIdx] = pNew > CORR_LIMIT ? CORR_LIMIT : pNew < -CORR_LIMIT ? -CORR_LIMIT : pNew;

    const np0Idx = side * 2 * CORR_SIZE + (this.board.nonPawnKeyLo[0] & CORR_MASK);
    const np0Old = this.nonPawnCorr[np0Idx];
    const np0New = Math.trunc((np0Old * (256 - weight) + scaled * weight) / 256);
    this.nonPawnCorr[np0Idx] =
      np0New > CORR_LIMIT ? CORR_LIMIT : np0New < -CORR_LIMIT ? -CORR_LIMIT : np0New;

    const np1Idx = (side * 2 + 1) * CORR_SIZE + (this.board.nonPawnKeyLo[1] & CORR_MASK);
    const np1Old = this.nonPawnCorr[np1Idx];
    const np1New = Math.trunc((np1Old * (256 - weight) + scaled * weight) / 256);
    this.nonPawnCorr[np1Idx] =
      np1New > CORR_LIMIT ? CORR_LIMIT : np1New < -CORR_LIMIT ? -CORR_LIMIT : np1New;
  }

  private pickBestMove(moves: Int32Array, scores: Int32Array, index: number, count: number): void {
    let bestIdx = index;
    let bestScore = scores[index];
    for (let j = index + 1; j < count; j++) {
      if (scores[j] > bestScore) {
        bestScore = scores[j];
        bestIdx = j;
      }
    }
    if (bestIdx !== index) {
      const tmpM = moves[index];
      moves[index] = moves[bestIdx];
      moves[bestIdx] = tmpM;

      const tmpS = scores[index];
      scores[index] = scores[bestIdx];
      scores[bestIdx] = tmpS;
    }
  }

  private initMovePicker(ply: number, ttMove: number, capturesOnly: boolean): void {
    this.mpTtMove[ply] = ttMove;
    this.mpCount[ply] = 0;
    this.mpIdx[ply] = 0;
    this.mpBadCount[ply] = 0;
    this.mpBadIdx[ply] = 0;

    if (!capturesOnly) {
      this.mpKiller1[ply] = this.killers0[ply];
      this.mpKiller2[ply] = this.killers1[ply];
      this.mpCm[ply] =
        ply > 0 && this.moveStack[ply - 1] !== MOVE_NONE
          ? this.counterMoves[(this.pieceStack[ply - 1] << 6) | moveTo(this.moveStack[ply - 1])]
          : MOVE_NONE;
    } else {
      this.mpKiller1[ply] = MOVE_NONE;
      this.mpKiller2[ply] = MOVE_NONE;
      this.mpCm[ply] = MOVE_NONE;
    }
    this.mpStage[ply] = MP_TT;
  }

  private initMovePickerAfterTt(ply: number, ttMove: number): void {
    this.mpTtMove[ply] = ttMove;
    this.mpCount[ply] = 0;
    this.mpIdx[ply] = 0;
    this.mpBadCount[ply] = 0;
    this.mpBadIdx[ply] = 0;
    this.mpStage[ply] = MP_CAP_INIT;
  }

  private nextMove(ply: number, capturesOnly: boolean): number {
    const moves = this.moveBuffers[ply];
    const scores = this.scoreBuffers[ply];

    while (true) {
      switch (this.mpStage[ply]) {
        case MP_TT: {
          this.mpStage[ply] = MP_CAP_INIT;
          const ttM = this.mpTtMove[ply];
          if (
            ttM !== MOVE_NONE &&
            (!capturesOnly || (ttM & FLAG_CAPTURE) !== 0 || movePromo(ttM) !== 0) &&
            isPseudoLegal(this.board, ttM)
          ) {
            return ttM;
          }
          this.mpTtMove[ply] = MOVE_NONE;
          break;
        }
        case MP_CAP_INIT: {
          const rawCount = generateMoves(this.board, moves, 0, MODE_CAPTURES);
          let goodCount = 0;
          let badCount = 0;
          const ttM = this.mpTtMove[ply];
          const bCaps = this.badCapMoves[ply];
          const bScores = this.badCapScores[ply];
          for (let i = 0; i < rawCount; i++) {
            const m = moves[i];
            if (m === ttM) continue;
            const capScore = this.scoreCaptureMove(m);
            if (movePromo(m) !== 0 || see(this.board, m) >= 0) {
              moves[goodCount] = m;
              scores[goodCount] = GOOD_CAP_BASE + capScore;
              goodCount++;
            } else if (!capturesOnly && badCount < 64) {
              bCaps[badCount] = m;
              bScores[badCount] = BAD_CAP_BASE + capScore;
              badCount++;
            }
          }
          this.mpCount[ply] = goodCount;
          this.mpIdx[ply] = 0;
          this.mpBadCount[ply] = badCount;
          this.mpBadIdx[ply] = 0;
          this.mpStage[ply] = MP_GOOD_CAP;
          break;
        }
        case MP_GOOD_CAP: {
          if (this.mpIdx[ply] < this.mpCount[ply]) {
            const idx = this.mpIdx[ply]++;
            this.pickBestMove(moves, scores, idx, this.mpCount[ply]);
            return moves[idx];
          }
          this.mpStage[ply] = capturesOnly ? MP_DONE : MP_KILLER1;
          break;
        }
        case MP_KILLER1: {
          this.mpStage[ply] = MP_KILLER2;
          const k1 = this.mpKiller1[ply];
          if (
            k1 !== MOVE_NONE &&
            k1 !== this.mpTtMove[ply] &&
            (k1 & FLAG_CAPTURE) === 0 &&
            movePromo(k1) === 0 &&
            isPseudoLegal(this.board, k1)
          ) {
            return k1;
          }
          this.mpKiller1[ply] = MOVE_NONE;
          break;
        }
        case MP_KILLER2: {
          this.mpStage[ply] = MP_CM;
          const k2 = this.mpKiller2[ply];
          if (
            k2 !== MOVE_NONE &&
            k2 !== this.mpTtMove[ply] &&
            k2 !== this.mpKiller1[ply] &&
            (k2 & FLAG_CAPTURE) === 0 &&
            movePromo(k2) === 0 &&
            isPseudoLegal(this.board, k2)
          ) {
            return k2;
          }
          this.mpKiller2[ply] = MOVE_NONE;
          break;
        }
        case MP_CM: {
          this.mpStage[ply] = MP_QUIET_INIT;
          const cm = this.mpCm[ply];
          if (
            cm !== MOVE_NONE &&
            cm !== this.mpTtMove[ply] &&
            cm !== this.mpKiller1[ply] &&
            cm !== this.mpKiller2[ply] &&
            (cm & FLAG_CAPTURE) === 0 &&
            movePromo(cm) === 0 &&
            isPseudoLegal(this.board, cm)
          ) {
            return cm;
          }
          this.mpCm[ply] = MOVE_NONE;
          break;
        }
        case MP_QUIET_INIT: {
          const rawQ = generateMoves(this.board, moves, 0, MODE_QUIETS);
          const side = this.board.whiteToMove ? 1 : 0;
          const ttM = this.mpTtMove[ply];
          const k1 = this.mpKiller1[ply];
          const k2 = this.mpKiller2[ply];
          const cm = this.mpCm[ply];
          let qCount = 0;
          for (let i = 0; i < rawQ; i++) {
            const m = moves[i];
            if (m === ttM || m === k1 || m === k2 || m === cm) continue;
            moves[qCount] = m;
            scores[qCount] = this.getQuietHistory(side, ply, m);
            qCount++;
          }
          this.mpCount[ply] = qCount;
          this.mpIdx[ply] = 0;
          this.mpStage[ply] = MP_QUIET;
          break;
        }
        case MP_QUIET: {
          if (this.mpIdx[ply] < this.mpCount[ply]) {
            const idx = this.mpIdx[ply]++;
            this.pickBestMove(moves, scores, idx, this.mpCount[ply]);
            return moves[idx];
          }
          this.mpStage[ply] = MP_BAD_CAP;
          break;
        }
        case MP_BAD_CAP: {
          if (this.mpBadIdx[ply] < this.mpBadCount[ply]) {
            const idx = this.mpBadIdx[ply]++;
            this.pickBestMove(
              this.badCapMoves[ply],
              this.badCapScores[ply],
              idx,
              this.mpBadCount[ply]
            );
            return this.badCapMoves[ply][idx];
          }
          this.mpStage[ply] = MP_DONE;
          break;
        }
        default:
          return MOVE_NONE;
      }
    }
  }

  private updatePv(ply: number, bestMove: number): void {
    this.pvTable[ply][ply] = bestMove;
    const childLen = ply + 1 < MAX_DEPTH ? this.pvLength[ply + 1] : ply + 1;
    for (let nextPly = ply + 1; nextPly < childLen; nextPly++) {
      this.pvTable[ply][nextPly] = this.pvTable[ply + 1][nextPly];
    }
    this.pvLength[ply] = Math.max(ply + 1, childLen);
  }

  private checkStop(): boolean {
    if (!this.allowAbort) return false;
    if (this.timeExceeded) return true;
    if ((this.nodes & 1023) === 0 && performance.now() >= this.hardDeadlineMs) {
      this.timeExceeded = true;
      return true;
    }
    return false;
  }

  private quiescence(alpha: number, beta: number, ply: number): number {
    this.nodes++;
    if (this.checkStop()) return 0;

    if (this.board.isRepetition() || this.board.halfMoveClock >= 100) {
      return 0;
    }
    if (ply >= MAX_DEPTH) {
      return this.correctStaticEval(this.board.whiteToMove ? 1 : 0, this.evalStatic(ply));
    }

    const inCheck = isKingInCheck(this.board, this.board.whiteToMove);
    const sideIdx = this.board.whiteToMove ? 1 : 0;
    let standPat = 0;
    let bestScore: number;

    if (inCheck) {
      bestScore = -INF;
    } else {
      standPat = this.correctStaticEval(sideIdx, this.evalStatic(ply));
      if (standPat >= beta) return standPat;
      if (standPat > alpha) alpha = standPat;
      bestScore = standPat;
    }

    this.initMovePicker(ply, MOVE_NONE, !inCheck);

    const side = this.board.whiteToMove;
    let legalMoves = 0;

    while (true) {
      const move = this.nextMove(ply, !inCheck);
      if (move === MOVE_NONE) break;

      if (!inCheck && movePromo(move) === 0) {
        const victim = this.board.squares[moveTo(move)];
        const gain = victim !== EMPTY ? pieceValueV3(victim) : 100;
        if (standPat + gain + 200 < alpha) continue;
        if (see(this.board, move) < 0) continue;
      }

      if (this.nnueActive) {
        this.nnue.pushMove(this.board, move, ply + 1);
      }
      makeMove(this.board, move);
      if (isKingInCheck(this.board, side)) {
        unmakeMove(this.board, move);
        continue;
      }
      legalMoves++;

      const score = -this.quiescence(-beta, -alpha, ply + 1);
      unmakeMove(this.board, move);

      if (this.allowAbort && this.timeExceeded) return 0;

      if (score > bestScore) {
        bestScore = score;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) break;
        }
      }
    }

    if (inCheck && legalMoves === 0) {
      return -MATE_SCORE + ply;
    }
    return bestScore;
  }

  private negamax(
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
    isPv: boolean
  ): number {
    if (ply < MAX_DEPTH) this.pvLength[ply] = ply;
    this.nodes++;
    if (this.checkStop()) return 0;

    if (ply >= MAX_DEPTH) {
      return this.correctStaticEval(this.board.whiteToMove ? 1 : 0, this.evalStatic(ply));
    }
    if (this.board.isRepetition() || this.board.halfMoveClock >= 100) {
      return 0;
    }

    const inCheck = isKingInCheck(this.board, this.board.whiteToMove);
    if (depth <= 0 && !inCheck) {
      return this.quiescence(alpha, beta, ply);
    }

    let effectiveDepth = depth + (inCheck ? 1 : 0);
    if (effectiveDepth <= 0) effectiveDepth = 1;

    const excludedMove = this.excludedStack[ply];
    const origAlpha = alpha;
    let ttMove = MOVE_NONE;
    let ttScore = 0;
    let ttDepth = 0;
    let ttBound = BOUND_NONE;
    const ttHit =
      excludedMove === MOVE_NONE && ttProbe(this.board.zobristLo, this.board.zobristHi);

    if (ttHit) {
      ttMove = probedDataLo;
      const rawScore = (probedDataHi & 0xffff) - 32768;
      ttScore = scoreFromTT(rawScore, ply);
      ttDepth = (probedDataHi >>> 16) & 0xff;
      ttBound = (probedDataHi >>> 24) & 3;

      if (!isPv && ttDepth >= effectiveDepth) {
        if (ttBound === BOUND_EXACT) return ttScore;
        if (ttBound === BOUND_LOWER && ttScore >= beta) return ttScore;
        if (ttBound === BOUND_UPPER && ttScore <= alpha) return ttScore;
      }
    }

    const sideIdx = this.board.whiteToMove ? 1 : 0;
    const rawEval = inCheck ? -INF : this.evalStatic(ply);
    const staticEval = inCheck ? -INF : this.correctStaticEval(sideIdx, rawEval);
    this.evalStack[ply] = staticEval;
    const improving =
      !inCheck && ply >= 2 && this.evalStack[ply - 2] !== -INF && staticEval > this.evalStack[ply - 2];

    // 1. Reverse Futility Pruning (RFP)
    if (!isPv && !inCheck && excludedMove === MOVE_NONE && effectiveDepth <= 8) {
      const margin = TUNE_RFP_MULT * (effectiveDepth - (improving ? 1 : 0));
      if (staticEval - margin >= beta) return staticEval;
    }

    // 2. Razoring
    if (!isPv && !inCheck && excludedMove === MOVE_NONE && effectiveDepth <= 2) {
      if (staticEval + TUNE_RAZOR_MULT * effectiveDepth <= alpha) {
        const qScore = this.quiescence(alpha, beta, ply);
        if (this.allowAbort && this.timeExceeded) return 0;
        if (qScore <= alpha) return qScore;
      }
    }

    // 3. Null-Move Pruning (NMP)
    if (
      !isPv &&
      !inCheck &&
      excludedMove === MOVE_NONE &&
      effectiveDepth >= 3 &&
      staticEval >= beta &&
      this.board.nonPawnCount[sideIdx] > 0
    ) {
      const r =
        3 +
        Math.trunc(effectiveDepth / 5) +
        Math.min(3, Math.trunc((staticEval - beta) / TUNE_NMP_DIV));
      this.moveStack[ply] = MOVE_NONE;
      this.pieceStack[ply] = 6;
      if (this.nnueActive) this.nnue.pushNull(ply + 1);
      makeNullMove(this.board);
      const nullScore = -this.negamax(
        Math.max(0, effectiveDepth - 1 - r),
        -beta,
        -beta + 1,
        ply + 1,
        false
      );
      unmakeNullMove(this.board);
      if (this.allowAbort && this.timeExceeded) return 0;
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
      const probBeta = beta + TUNE_PROBCUT_MARGIN - TUNE_PROBCUT_IMP * (improving ? 1 : 0);
      const skipProbCut =
        ttHit &&
        ttDepth >= effectiveDepth - 3 &&
        ttScore < probBeta &&
        (ttBound === BOUND_UPPER || ttBound === BOUND_EXACT);

      if (!skipProbCut) {
        const pcMoves = this.moveBuffers[ply];
        const pcScores = this.scoreBuffers[ply];
        const pcCount = generateMoves(this.board, pcMoves, 0, MODE_CAPTURES);
        for (let i = 0; i < pcCount; i++) {
          pcScores[i] = this.scoreCaptureMove(pcMoves[i]);
        }
        const pcSeeMin = Math.max(0, probBeta - staticEval);
        const side = this.board.whiteToMove;
        for (let i = 0; i < pcCount; i++) {
          this.pickBestMove(pcMoves, pcScores, i, pcCount);
          const m = pcMoves[i];
          if (see(this.board, m) < pcSeeMin) continue;

          const movedIdx = this.board.squares[moveFrom(m)] + 6;
          if (this.nnueActive) this.nnue.pushMove(this.board, m, ply + 1);
          makeMove(this.board, m);
          if (isKingInCheck(this.board, side)) {
            unmakeMove(this.board, m);
            continue;
          }
          this.moveStack[ply] = m;
          this.pieceStack[ply] = movedIdx;
          let pcScore = -this.quiescence(-probBeta, -probBeta + 1, ply + 1);
          if (!(this.allowAbort && this.timeExceeded) && pcScore >= probBeta) {
            pcScore = -this.negamax(effectiveDepth - 4, -probBeta, -probBeta + 1, ply + 1, false);
          }
          unmakeMove(this.board, m);
          if (this.allowAbort && this.timeExceeded) return 0;
          if (pcScore >= probBeta) {
            ttStore(
              this.board.zobristLo,
              this.board.zobristHi,
              m,
              pcScore,
              effectiveDepth - 3,
              BOUND_LOWER,
              ply
            );
            return pcScore;
          }
        }
      }
    }

    // 5. Internal Iterative Reduction (IIR)
    if (effectiveDepth >= 4 && ttMove === MOVE_NONE && excludedMove === MOVE_NONE) {
      effectiveDepth--;
    }

    this.initMovePicker(ply, ttMove, false);

    let legalMoves = 0;
    let quietMovesSeen = 0;
    let quietTriedCount = 0;
    let capTriedCount = 0;
    let bestScore = -INF;
    let bestMove = MOVE_NONE;
    const side = this.board.whiteToMove;

    while (true) {
      const move = this.nextMove(ply, false);
      if (move === MOVE_NONE) break;
      if (move === excludedMove) continue;

      const isTactical = (move & FLAG_CAPTURE) !== 0 || movePromo(move) !== 0;

      // Pre-make pruning (LMP, Futility, History pruning, SEE pruning)
      if (!isPv && !inCheck && legalMoves > 0 && bestScore > -MATE_THRESHOLD) {
        if (!isTactical) {
          const lmpLimit = Math.trunc((3 + effectiveDepth * effectiveDepth) / (improving ? 1 : 2));
          if (effectiveDepth <= 6 && quietMovesSeen >= lmpLimit) continue;
          if (
            effectiveDepth <= 5 &&
            staticEval + TUNE_FUT_BASE + TUNE_FUT_MULT * effectiveDepth <= alpha
          ) {
            continue;
          }
          const qHist = this.getQuietHistory(sideIdx, ply, move);
          if (effectiveDepth <= 3 && qHist < -TUNE_HIST_PRUNE_MULT * effectiveDepth) continue;
        }
        if (effectiveDepth <= 6) {
          const seeThresh = isTactical
            ? -TUNE_SEE_CAP_MULT * effectiveDepth
            : -TUNE_SEE_QUIET_MULT * effectiveDepth;
          if (see(this.board, move) < seeThresh) continue;
        }
      }

      // Singular / Multi-Cut / Double / Negative Extension check for TT move
      let extension = 0;
      if (
        effectiveDepth >= 7 &&
        ply > 0 &&
        move === ttMove &&
        excludedMove === MOVE_NONE &&
        ttBound !== BOUND_UPPER &&
        ttDepth >= effectiveDepth - 3 &&
        Math.abs(ttScore) < MATE_THRESHOLD - 100
      ) {
        const sBeta = ttScore - 2 * effectiveDepth;
        const sDepth = (effectiveDepth - 1) >> 1;
        this.excludedStack[ply] = move;
        const sScore = this.negamax(sDepth, sBeta - 1, sBeta, ply, false);
        this.excludedStack[ply] = MOVE_NONE;
        if (this.allowAbort && this.timeExceeded) return 0;

        if (sScore < sBeta) {
          extension = 1;
          if (!isPv && sScore < sBeta - 25 && ply < MAX_DEPTH - 8) {
            extension = 2;
          }
        } else if (sBeta >= beta) {
          return sBeta;
        } else if (ttScore >= beta) {
          extension = -1;
        }
        this.initMovePickerAfterTt(ply, ttMove);
      }

      const movedPieceIdx = this.board.squares[moveFrom(move)] + 6;
      const capType = this.getCaptureType(move);
      if (this.nnueActive) {
        this.nnue.pushMove(this.board, move, ply + 1);
      }
      makeMove(this.board, move);
      if (isKingInCheck(this.board, side)) {
        unmakeMove(this.board, move);
        continue;
      }

      legalMoves++;
      if (!isTactical) quietMovesSeen++;

      this.moveStack[ply] = move;
      this.pieceStack[ply] = movedPieceIdx;

      const newDepth = Math.max(0, effectiveDepth - 1 + extension);
      let score: number;
      const givesCheck = isKingInCheck(this.board, !side);

      if (legalMoves === 1) {
        score = -this.negamax(newDepth, -beta, -alpha, ply + 1, isPv);
      } else {
        let reduction = 0;
        if (effectiveDepth >= 3 && legalMoves >= 3 && !isTactical && !inCheck) {
          reduction =
            LMR_TABLE[effectiveDepth < 63 ? effectiveDepth : 63][legalMoves < 63 ? legalMoves : 63];
          if (!isPv) reduction++;
          if (!improving) reduction++;
          if (givesCheck) reduction--;
          if (move === this.killers0[ply] || move === this.killers1[ply]) reduction--;
          reduction -= Math.trunc(this.getQuietHistory(sideIdx, ply, move) / TUNE_HIST_LMR_DIV);
          if (reduction >= newDepth) reduction = newDepth - 1;
          if (reduction < 0) reduction = 0;
        }

        score = -this.negamax(newDepth - reduction, -alpha - 1, -alpha, ply + 1, false);
        if (!(this.allowAbort && this.timeExceeded) && reduction > 0 && score > alpha) {
          score = -this.negamax(newDepth, -alpha - 1, -alpha, ply + 1, false);
        }
        if (isPv && !(this.allowAbort && this.timeExceeded) && score > alpha && score < beta) {
          score = -this.negamax(newDepth, -beta, -alpha, ply + 1, true);
        }
      }

      unmakeMove(this.board, move);

      if (this.allowAbort && this.timeExceeded) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        if (score > alpha) {
          alpha = score;
          if (isPv) this.updatePv(ply, move);
          if (alpha >= beta) {
            if (!isTactical) {
              this.updateQuietHeuristics(sideIdx, ply, move, effectiveDepth, quietTriedCount);
            } else {
              this.updateCaptureHeuristics(
                ply,
                movedPieceIdx,
                moveTo(move),
                capType,
                effectiveDepth,
                capTriedCount
              );
            }
            break;
          }
        }
      }

      if (!isTactical) {
        if (quietTriedCount < 256) this.quietTried[ply][quietTriedCount++] = move;
      } else {
        if (capTriedCount < 64) this.capTried[ply][capTriedCount++] = move;
      }
    }

    if (legalMoves === 0) {
      if (excludedMove !== MOVE_NONE) return alpha;
      return inCheck ? -MATE_SCORE + ply : 0;
    }

    if (excludedMove === MOVE_NONE) {
      const bound =
        bestScore >= beta ? BOUND_LOWER : bestScore > origAlpha ? BOUND_EXACT : BOUND_UPPER;
      ttStore(this.board.zobristLo, this.board.zobristHi, bestMove, bestScore, effectiveDepth, bound, ply);

      if (
        !inCheck &&
        Math.abs(bestScore) < MATE_THRESHOLD - 100 &&
        (bestMove === MOVE_NONE ||
          ((bestMove & FLAG_CAPTURE) === 0 && movePromo(bestMove) === 0)) &&
        (bound === BOUND_EXACT ||
          (bound === BOUND_LOWER && bestScore > staticEval) ||
          (bound === BOUND_UPPER && bestScore < staticEval))
      ) {
        this.updateCorrHist(sideIdx, effectiveDepth, bestScore - staticEval);
      }
    }
    return bestScore;
  }

  private scoreRootMoves(
    moves: Int32Array,
    scores: Int32Array,
    count: number,
    ttMove: number
  ): void {
    const side = this.board.whiteToMove ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const m = moves[i];
      if (m === ttMove) {
        scores[i] = TT_MOVE_SCORE;
      } else if ((m & FLAG_CAPTURE) !== 0) {
        scores[i] = this.scoreCaptureMove(m);
      } else if (movePromo(m) !== 0) {
        scores[i] = PROMO_BASE + pieceValueV3(movePromo(m));
      } else {
        scores[i] = this.history[(side << 12) | (moveFrom(m) << 6) | moveTo(m)];
      }
    }
  }

  private searchRoot(
    depth: number,
    rootCount: number,
    alpha: number,
    beta: number,
    bestHint: number
  ): number {
    const moves = this.moveBuffers[0];
    const scores = this.scoreBuffers[0];

    const ttHit = ttProbe(this.board.zobristLo, this.board.zobristHi);
    const ttMove = ttHit ? probedDataLo : bestHint;
    this.scoreRootMoves(moves, scores, rootCount, ttMove);

    for (let i = 0; i < rootCount; i++) {
      this.rootMoveNodes[i] = 0;
    }

    this.pvLength[0] = 0;
    let bestScore = -INF;
    let bestMove = moves[0];
    const origAlpha = alpha;

    for (let i = 0; i < rootCount; i++) {
      let bestIdx = i;
      let bestOrderScore = scores[i];
      for (let j = i + 1; j < rootCount; j++) {
        if (scores[j] > bestOrderScore) {
          bestOrderScore = scores[j];
          bestIdx = j;
        }
      }
      if (bestIdx !== i) {
        const tmpM = moves[i];
        moves[i] = moves[bestIdx];
        moves[bestIdx] = tmpM;

        const tmpS = scores[i];
        scores[i] = scores[bestIdx];
        scores[bestIdx] = tmpS;

        const tmpN = this.rootMoveNodes[i];
        this.rootMoveNodes[i] = this.rootMoveNodes[bestIdx];
        this.rootMoveNodes[bestIdx] = tmpN;
      }

      const move = moves[i];
      this.moveStack[0] = move;
      this.pieceStack[0] = this.board.squares[moveFrom(move)] + 6;

      const startNodes = this.nodes;
      if (this.nnueActive) {
        this.nnue.pushMove(this.board, move, 1);
      }
      makeMove(this.board, move);
      let score: number;
      if (i === 0) {
        score = -this.negamax(depth - 1, -beta, -alpha, 1, true);
      } else {
        score = -this.negamax(depth - 1, -alpha - 1, -alpha, 1, false);
        if (!(this.allowAbort && this.timeExceeded) && score > alpha && score < beta) {
          score = -this.negamax(depth - 1, -beta, -alpha, 1, true);
        }
      }
      unmakeMove(this.board, move);
      this.rootMoveNodes[i] += this.nodes - startNodes;

      if (this.allowAbort && this.timeExceeded) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        if (score > alpha) {
          alpha = score;
          this.updatePv(0, move);
          if (alpha >= beta) break;
        }
      }
    }

    const bound =
      bestScore >= beta ? BOUND_LOWER : bestScore > origAlpha ? BOUND_EXACT : BOUND_UPPER;
    ttStore(this.board.zobristLo, this.board.zobristHi, bestMove, bestScore, depth, bound, 0);
    return bestScore;
  }

  private searchWithAspiration(depth: number, rootCount: number, prevScore: number): number {
    let delta = TUNE_ASP_DELTA;
    let alpha = Math.max(-INF, prevScore - delta);
    let beta = Math.min(INF, prevScore + delta);
    const hint = this.prevPvLength > 0 ? this.prevPv[0] : this.moveBuffers[0][0];

    while (true) {
      const score = this.searchRoot(depth, rootCount, alpha, beta, hint);
      if (this.allowAbort && this.timeExceeded) return 0;
      if (score <= alpha) {
        beta = (alpha + beta) >> 1;
        alpha = Math.max(-INF, alpha - delta);
      } else if (score >= beta) {
        beta = Math.min(INF, beta + delta);
      } else {
        return score;
      }
      delta += delta >> 1;
      if (delta >= 400) {
        alpha = -INF;
        beta = INF;
      }
    }
  }

  search(
    fen: string,
    maxDepth: number,
    softLimitMs: number,
    hardLimitMs: number
  ): {
    move: number;
    evalCp: number;
    depth: number;
    nodes: number;
    nnueUsed: boolean;
  } | null {
    ttGeneration = (ttGeneration + 1) & 0x3f;
    if (ttGeneration === 0) ttGeneration = 1;

    this.prepare(fen);
    const rootCount = generateLegalMoves(this.board, this.moveBuffers[0]);
    if (rootCount === 0) return null;

    const startMs = performance.now();
    this.hardDeadlineMs = startMs + hardLimitMs;

    let completedBestMove = this.moveBuffers[0][0];
    let completedBestScore = 0;
    let completedDepth = 0;
    let stabilityCount = 0;
    let effectiveSoftLimit = softLimitMs;
    const clampedMaxDepth = Math.min(Math.max(1, maxDepth), MAX_DEPTH);

    for (let depth = 1; depth <= clampedMaxDepth; depth++) {
      if (depth > 1) {
        const elapsedMs = performance.now() - startMs;
        if (this.timeExceeded || elapsedMs >= effectiveSoftLimit) break;
      }

      this.allowAbort = depth > 1;
      const nodesBeforeIter = this.nodes;
      const score =
        depth < 4
          ? this.searchRoot(depth, rootCount, -INF, INF, completedBestMove)
          : this.searchWithAspiration(depth, rootCount, completedBestScore);

      if (this.allowAbort && this.timeExceeded) break;

      const prevBestMove = completedBestMove;
      const prevBestScore = completedBestScore;

      if (this.pvLength[0] > 0) {
        completedBestMove = this.pvTable[0][0];
        this.prevPvLength = this.pvLength[0];
        for (let i = 0; i < this.prevPvLength; i++) {
          this.prevPv[i] = this.pvTable[0][i];
        }
      } else {
        this.prevPv[0] = completedBestMove;
        this.prevPvLength = 1;
      }
      completedBestScore = score;
      completedDepth = depth;

      if (depth >= 5) {
        const iterNodes = Math.max(1, this.nodes - nodesBeforeIter);
        let bestNodes = 0;
        const rootMoves = this.moveBuffers[0];
        for (let i = 0; i < rootCount; i++) {
          if (rootMoves[i] === completedBestMove) {
            bestNodes = this.rootMoveNodes[i];
            break;
          }
        }
        const bestFrac = bestNodes / iterNodes;
        if (completedBestMove === prevBestMove) stabilityCount++;
        else stabilityCount = 0;

        let factor = 1.0;
        if (completedBestMove !== prevBestMove) {
          factor *= 1.25;
        } else if (stabilityCount >= 4 && bestFrac >= 0.82) {
          factor *= 0.62;
        } else if (stabilityCount >= 2 && bestFrac >= 0.7) {
          factor *= 0.8;
        }

        if (completedBestScore <= prevBestScore - 25) {
          factor *= 1.3;
        } else if (completedBestScore >= prevBestScore + 40 && stabilityCount >= 2) {
          factor *= 0.88;
        }

        effectiveSoftLimit = Math.min(hardLimitMs, Math.max(10, softLimitMs * factor));
      }

      if (Math.abs(completedBestScore) >= MATE_THRESHOLD) break;
    }

    const evalCp = this.board.whiteToMove ? completedBestScore : -completedBestScore;
    return {
      move: completedBestMove,
      evalCp,
      depth: completedDepth,
      nodes: this.nodes,
      nnueUsed: this.nnueActive,
    };
  }
}

const searchCtx = new V3SearchContext();

export interface AnirudhV3Result {
  from: string;
  to: string;
  promotion?: PieceSymbol;
  san: string;
  evalCp: number;
  depth: number;
  nodes: number;
  nnueUsed: boolean;
}

export function findBestMoveAnirudhV3(
  fen: string,
  options?: {
    maxDepth?: number;
    softLimitMs?: number;
    hardLimitMs?: number;
  }
): AnirudhV3Result | null {
  const maxDepth = options?.maxDepth ?? 20;
  const softLimitMs = options?.softLimitMs ?? 800;
  const hardLimitMs = options?.hardLimitMs ?? 1900;

  const res = searchCtx.search(fen, maxDepth, softLimitMs, hardLimitMs);
  if (!res || res.move === MOVE_NONE) return null;

  const from = squareName(moveFrom(res.move));
  const to = squareName(moveTo(res.move));
  const promoCode = movePromo(res.move);
  let promotion: PieceSymbol | undefined;
  switch (promoCode) {
    case 5:
      promotion = "q";
      break;
    case 4:
      promotion = "r";
      break;
    case 3:
      promotion = "b";
      break;
    case 2:
      promotion = "n";
      break;
  }

  let san = `${from}${to}${promotion || ""}`;
  try {
    const chess = new Chess(fen);
    const played = chess.move({ from, to, promotion: promotion || "q" });
    if (played) san = played.san;
  } catch {
    // keep UCI fallback
  }

  return {
    from,
    to,
    promotion,
    san,
    evalCp: res.evalCp,
    depth: res.depth,
    nodes: res.nodes,
    nnueUsed: res.nnueUsed,
  };
}

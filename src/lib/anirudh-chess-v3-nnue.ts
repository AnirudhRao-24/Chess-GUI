/**
 * Magic bitboard attack tables (split uint32 hi/lo for zero-BigInt search speed),
 * quantized (768 -> 512)x2 -> 8 SCReLU NNUE evaluator with Finny tables,
 * and Classical PeSTO fallback evaluator for AnirudhRao-24/Chess-Engine-v3 (~3215 Elo).
 */

export const EMPTY = 0;
export const WP = 1,
  WN = 2,
  WB = 3,
  WR = 4,
  WQ = 5,
  WK = 6;
export const BP = -1,
  BN = -2,
  BB = -3,
  BR = -4,
  BQ = -5,
  BK = -6;

export const MOVE_NONE = 0;
export const FLAG_EP = 1 << 16;
export const FLAG_CASTLE = 1 << 17;
export const FLAG_CAPTURE = 1 << 18;

export function packMove(from: number, to: number, promo = 0, flags = 0): number {
  return from | (to << 6) | (promo << 12) | flags;
}
export function moveFrom(m: number): number {
  return m & 0x3f;
}
export function moveTo(m: number): number {
  return (m >>> 6) & 0x3f;
}
export function movePromo(m: number): number {
  return (m >>> 12) & 0xf;
}

// Bitwise 32-bit helpers (zero heap allocation)
export function ctz32(x: number): number {
  return 31 - Math.clz32(x & -x);
}

export function popcount32(v: number): number {
  let x = v >>> 0;
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

export function popcount64(lo: number, hi: number): number {
  return popcount32(lo) + popcount32(hi);
}

// Unsigned 32-bit x 32-bit -> high 32 bits of 64-bit product
function mulHi32(a: number, b: number): number {
  const a0 = a & 0xffff;
  const a1 = a >>> 16;
  const b0 = b & 0xffff;
  const b1 = b >>> 16;
  const lo0 = Math.imul(a0, b0) >>> 0;
  const mid1 = Math.imul(a1, b0) >>> 0;
  const mid2 = Math.imul(a0, b1) >>> 0;
  const mid = (lo0 >>> 16) + (mid1 & 0xffff) + (mid2 & 0xffff);
  return ((mid1 >>> 16) + (mid2 >>> 16) + (mid >>> 16) + Math.imul(a1, b1)) >>> 0;
}

// Compute ((occ & MASK) * MAGIC) >>> shift where shift is always >= 52
function magicIdx(mLo: number, mHi: number, magicLo: number, magicHi: number, shift: number): number {
  const pHi = (Math.imul(mHi, magicLo) + Math.imul(mLo, magicHi) + mulHi32(mLo, magicLo)) >>> 0;
  return pHi >>> (shift - 32);
}

// Split 64-bit Attack Constants & Magic Tables (populated once using BigInt, queried in pure uint32)
export const PAWN_ATK_LO = [new Uint32Array(64), new Uint32Array(64)];
export const PAWN_ATK_HI = [new Uint32Array(64), new Uint32Array(64)];
export const KNIGHT_ATK_LO = new Uint32Array(64);
export const KNIGHT_ATK_HI = new Uint32Array(64);
export const KING_ATK_LO = new Uint32Array(64);
export const KING_ATK_HI = new Uint32Array(64);

const ROOK_MASK_LO = new Uint32Array(64);
const ROOK_MASK_HI = new Uint32Array(64);
const ROOK_MAGIC_LO = new Uint32Array(64);
const ROOK_MAGIC_HI = new Uint32Array(64);
const ROOK_SHIFTS = new Uint8Array(64);
const ROOK_TBL_LO = new Uint32Array(64 * 4096);
const ROOK_TBL_HI = new Uint32Array(64 * 4096);

const BISHOP_MASK_LO = new Uint32Array(64);
const BISHOP_MASK_HI = new Uint32Array(64);
const BISHOP_MAGIC_LO = new Uint32Array(64);
const BISHOP_MAGIC_HI = new Uint32Array(64);
const BISHOP_SHIFTS = new Uint8Array(64);
const BISHOP_TBL_LO = new Uint32Array(64 * 512);
const BISHOP_TBL_HI = new Uint32Array(64 * 512);

// Zobrist split uint32 keys (exact match with v3/Zobrist.java)
export const ZOB_PIECE_LO = new Uint32Array(13 * 64);
export const ZOB_PIECE_HI = new Uint32Array(13 * 64);
export const ZOB_CASTLE_LO = new Uint32Array(16);
export const ZOB_CASTLE_HI = new Uint32Array(16);
export const ZOB_EP_LO = new Uint32Array(8);
export const ZOB_EP_HI = new Uint32Array(8);
export let ZOB_SIDE_LO = 0;
export let ZOB_SIDE_HI = 0;

// Classical PeSTO Evaluator bitboard masks (hi/lo)
const PASSED_MASK_LO = [new Uint32Array(64), new Uint32Array(64)];
const PASSED_MASK_HI = [new Uint32Array(64), new Uint32Array(64)];
const OUTPOST_THREAT_LO = [new Uint32Array(64), new Uint32Array(64)];
const OUTPOST_THREAT_HI = [new Uint32Array(64), new Uint32Array(64)];
const KING_ZONE_LO = new Uint32Array(64);
const KING_ZONE_HI = new Uint32Array(64);

(function initStaticTables() {
  const mixStep = (zLo: number, zHi: number, shift: number, mLo: number, mHi: number): [number, number] => {
    const xLo = (zLo ^ ((zLo >>> shift) | (zHi << (32 - shift)))) >>> 0;
    const xHi = (zHi ^ (zHi >>> shift)) >>> 0;
    const pLo = Math.imul(xLo, mLo) >>> 0;
    const pHi = (mulHi32(xLo, mLo) + Math.imul(xHi, mLo) + Math.imul(xLo, mHi)) >>> 0;
    return [pLo, pHi];
  };

  let sLo = 0x7f4a7c15;
  let sHi = 0x9e3779b9;
  const nextZ = (out: [number, number]): void => {
    const lo = (sLo >>> 0) + 0x7f4a7c15;
    sLo = lo >>> 0;
    sHi = ((sHi >>> 0) + 0x9e3779b9 + (lo > 0xffffffff ? 1 : 0)) >>> 0;
    let [zLo, zHi] = mixStep(sLo, sHi, 30, 0x1ce4e5b9, 0xbf58476d);
    [zLo, zHi] = mixStep(zLo, zHi, 27, 0x133111eb, 0x94d049bb);
    out[0] = (zLo ^ ((zLo >>> 31) | (zHi << 1))) >>> 0;
    out[1] = (zHi ^ (zHi >>> 31)) >>> 0;
  };

  const zTmp: [number, number] = [0, 0];
  for (let p = 0; p < 13; p++) {
    for (let sq = 0; sq < 64; sq++) {
      if (p === 6) continue;
      nextZ(zTmp);
      const idx = p * 64 + sq;
      ZOB_PIECE_LO[idx] = zTmp[0];
      ZOB_PIECE_HI[idx] = zTmp[1];
    }
  }
  for (let c = 0; c < 16; c++) {
    nextZ(zTmp);
    ZOB_CASTLE_LO[c] = zTmp[0];
    ZOB_CASTLE_HI[c] = zTmp[1];
  }
  for (let f = 0; f < 8; f++) {
    nextZ(zTmp);
    ZOB_EP_LO[f] = zTmp[0];
    ZOB_EP_HI[f] = zTmp[1];
  }
  nextZ(zTmp);
  ZOB_SIDE_LO = zTmp[0];
  ZOB_SIDE_HI = zTmp[1];

  // Magics from Attacks.java stored as [hi, lo] uint32 pairs
  const ROOK_MAGICS_PAIR: readonly [number, number][] = [
    [0x01001280, 0x0021c100], [0x04400040, 0x10002000], [0x20800820, 0x04821000], [0x20800680, 0x28007000],
    [0x0a002002, 0x00085024], [0x01000400, 0x01000802], [0x04800080, 0x02000100], [0x20800041, 0x00002880],
    [0x00308020, 0x40008000], [0x00110021, 0x00804000], [0x80120012, 0x08208040], [0x10008008, 0x00100082],
    [0x02010008, 0x01001004], [0x00460002, 0x00104408], [0x00020021, 0x62000804], [0x00408001, 0x00004080],
    [0x00400180, 0x01402180], [0x10100040, 0x00402010], [0x02100020, 0x08040020], [0x03202100, 0x10000900],
    [0x00038500, 0x10080100], [0x00040080, 0x02000480], [0x08000400, 0x48810210], [0x00000200, 0x20510684],
    [0x03408102, 0x00220041], [0x02005000, 0x40002000], [0x00101041, 0x00200102], [0x00004202, 0x00100821],
    [0x00080019, 0x80040081], [0x00002008, 0x01044010], [0xa0040104, 0x00621810], [0x84000102, 0x001048a4],
    [0x00c00582, 0x44800020], [0x30100020, 0x00c04000], [0x80082000, 0x88801001], [0x08080900, 0x21001001],
    [0x10180100, 0x49001094], [0x48020008, 0x02000510], [0x080a0021, 0x02004824], [0x00048700, 0xc2000094],
    [0x58844000, 0x800a8022], [0x00100242, 0x20044011], [0x00500800, 0x24002000], [0x00100009, 0x00210010],
    [0x00000800, 0x04008080], [0x02000200, 0x04008080], [0x00001008, 0x0e540003], [0x00001040, 0x94020021],
    [0x02800020, 0x00400040], [0x08500020, 0x00400540], [0x19001220, 0x01004300], [0x10008010, 0x00080080],
    [0x20008008, 0x00040080], [0x80100400, 0x80020080], [0x80183802, 0x01500400], [0x2800048d, 0x004c0200],
    [0x80804028, 0x12008102], [0x018c4222, 0x80110202], [0x00081082, 0x00200842], [0x200a0020, 0x2830c006],
    [0x4e210008, 0x00040211], [0x02150008, 0x2400c201], [0x2888223c, 0x88100104], [0x0488aa41, 0x8104042a],
  ];
  const BISHOP_MAGICS_PAIR: readonly [number, number][] = [
    [0x10821010, 0x00990042], [0x08200104, 0x01045600], [0x00120802, 0x02280084], [0x00040410, 0x90000601],
    [0x00011040, 0x09008c01], [0x00020202, 0x20044000], [0x10210802, 0x22204000], [0x90401049, 0x04104000],
    [0x00000520, 0x08111108], [0x00400282, 0x04041080], [0x21181005, 0x2a012080], [0x04000826, 0x00400020],
    [0x00044202, 0x104a0004], [0x41850201, 0x0421c0a2], [0x34000608, 0x0c030900], [0x00200202, 0x00848400],
    [0x00420050, 0x02020423], [0xc9082804, 0x01040420], [0x08500027, 0x00420040], [0x00080000, 0x82034000],
    [0x80081001, 0x01400000], [0x0a020201, 0x00410420], [0x242a0400, 0x88010838], [0x03085400, 0x22021020],
    [0x18020800, 0x52301000], [0x00021980, 0x20090400], [0x01040200, 0x10008010], [0x10040401, 0x04401080],
    [0x00410010, 0x11004014], [0x00380200, 0x00404200], [0x30120200, 0x06451000], [0x00005048, 0x22010400],
    [0x00142004, 0x18491000], [0x00a88210, 0x24081080], [0x00009448, 0x00900080], [0x00001108, 0x00040040],
    [0x09080204, 0x00141100], [0x00081001, 0x01229044], [0x20010444, 0x04009602], [0x01080202, 0x22004128],
    [0x3286180a, 0x18024004], [0x140402c4, 0x0c817010], [0x00080844, 0x1000c208], [0x00003042, 0x00811801],
    [0x24010c01, 0x04000610], [0x01440088, 0x02040040], [0x20908284, 0x81002408], [0x00420082, 0x22000080],
    [0x44d10410, 0x02082400], [0x20105042, 0x0820220e], [0x00811200, 0x42082643], [0x90008001, 0x04090020],
    [0x11000410, 0x02022800], [0x90002009, 0x30052000], [0x0a080808, 0x20842010], [0x00052828, 0x01022010],
    [0x4482022a, 0x01042007], [0x20400441, 0x00901000], [0x01090040, 0x22291000], [0x80040400, 0x00840400],
    [0x20108040, 0x200cac02], [0x00180811, 0x02500440], [0x02160420, 0x08021080], [0x32210214, 0x03002204],
  ];

  const setBit = (out: [number, number], sq: number): void => {
    if (sq < 32) out[0] = (out[0] | (1 << sq)) >>> 0;
    else out[1] = (out[1] | (1 << (sq - 32))) >>> 0;
  };
  const hasBit = (lo: number, hi: number, sq: number): boolean =>
    sq < 32 ? (lo & (1 << sq)) !== 0 : (hi & (1 << (sq - 32))) !== 0;

  const rookMask = (sq: number, out: [number, number]): void => {
    const r = sq >>> 3,
      c = sq & 7;
    out[0] = 0;
    out[1] = 0;
    for (let rr = r + 1; rr <= 6; rr++) setBit(out, (rr << 3) | c);
    for (let rr = r - 1; rr >= 1; rr--) setBit(out, (rr << 3) | c);
    for (let cc = c + 1; cc <= 6; cc++) setBit(out, (r << 3) | cc);
    for (let cc = c - 1; cc >= 1; cc--) setBit(out, (r << 3) | cc);
  };

  const bishopMask = (sq: number, out: [number, number]): void => {
    const r = sq >>> 3,
      c = sq & 7;
    out[0] = 0;
    out[1] = 0;
    for (let rr = r + 1, cc = c + 1; rr <= 6 && cc <= 6; rr++, cc++) setBit(out, (rr << 3) | cc);
    for (let rr = r + 1, cc = c - 1; rr <= 6 && cc >= 1; rr++, cc--) setBit(out, (rr << 3) | cc);
    for (let rr = r - 1, cc = c + 1; rr >= 1 && cc <= 6; rr--, cc++) setBit(out, (rr << 3) | cc);
    for (let rr = r - 1, cc = c - 1; rr >= 1 && cc >= 1; rr--, cc--) setBit(out, (rr << 3) | cc);
  };

  const rookSlow = (sq: number, oLo: number, oHi: number, out: [number, number]): void => {
    const r = sq >>> 3,
      c = sq & 7;
    out[0] = 0;
    out[1] = 0;
    for (let rr = r + 1; rr <= 7; rr++) {
      const s = (rr << 3) | c;
      setBit(out, s);
      if (hasBit(oLo, oHi, s)) break;
    }
    for (let rr = r - 1; rr >= 0; rr--) {
      const s = (rr << 3) | c;
      setBit(out, s);
      if (hasBit(oLo, oHi, s)) break;
    }
    for (let cc = c + 1; cc <= 7; cc++) {
      const s = (r << 3) | cc;
      setBit(out, s);
      if (hasBit(oLo, oHi, s)) break;
    }
    for (let cc = c - 1; cc >= 0; cc--) {
      const s = (r << 3) | cc;
      setBit(out, s);
      if (hasBit(oLo, oHi, s)) break;
    }
  };

  const bishopSlow = (sq: number, oLo: number, oHi: number, out: [number, number]): void => {
    const r = sq >>> 3,
      c = sq & 7;
    out[0] = 0;
    out[1] = 0;
    for (let rr = r + 1, cc = c + 1; rr <= 7 && cc <= 7; rr++, cc++) {
      const s = (rr << 3) | cc;
      setBit(out, s);
      if (hasBit(oLo, oHi, s)) break;
    }
    for (let rr = r + 1, cc = c - 1; rr <= 7 && cc >= 0; rr++, cc--) {
      const s = (rr << 3) | cc;
      setBit(out, s);
      if (hasBit(oLo, oHi, s)) break;
    }
    for (let rr = r - 1, cc = c + 1; rr >= 0 && cc <= 7; rr--, cc++) {
      const s = (rr << 3) | cc;
      setBit(out, s);
      if (hasBit(oLo, oHi, s)) break;
    }
    for (let rr = r - 1, cc = c - 1; rr >= 0 && cc >= 0; rr--, cc--) {
      const s = (rr << 3) | cc;
      setBit(out, s);
      if (hasBit(oLo, oHi, s)) break;
    }
  };

  const knightOffsets = [
    [-2, -1],
    [-2, 1],
    [-1, -2],
    [-1, 2],
    [1, -2],
    [1, 2],
    [2, -1],
    [2, 1],
  ];
  const kingOffsets = [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
    [1, 1],
  ];
  const FILE_A_HALF = 0x01010101;
  const maskPair: [number, number] = [0, 0];
  const atkPair: [number, number] = [0, 0];

  for (let sq = 0; sq < 64; sq++) {
    const r = sq >>> 3,
      c = sq & 7;

    const wp: [number, number] = [0, 0];
    const bp: [number, number] = [0, 0];
    if (r - 1 >= 0) {
      if (c - 1 >= 0) setBit(wp, ((r - 1) << 3) | (c - 1));
      if (c + 1 < 8) setBit(wp, ((r - 1) << 3) | (c + 1));
    }
    if (r + 1 < 8) {
      if (c - 1 >= 0) setBit(bp, ((r + 1) << 3) | (c - 1));
      if (c + 1 < 8) setBit(bp, ((r + 1) << 3) | (c + 1));
    }
    PAWN_ATK_LO[1][sq] = wp[0];
    PAWN_ATK_HI[1][sq] = wp[1];
    PAWN_ATK_LO[0][sq] = bp[0];
    PAWN_ATK_HI[0][sq] = bp[1];

    const ka: [number, number] = [0, 0];
    const na: [number, number] = [0, 0];
    for (const [dr, dc] of knightOffsets) {
      const nr = r + dr,
        nc = c + dc;
      if ((nr & ~7) === 0 && (nc & ~7) === 0) setBit(na, (nr << 3) | nc);
    }
    for (const [dr, dc] of kingOffsets) {
      const nr = r + dr,
        nc = c + dc;
      if ((nr & ~7) === 0 && (nc & ~7) === 0) setBit(ka, (nr << 3) | nc);
    }
    KNIGHT_ATK_LO[sq] = na[0];
    KNIGHT_ATK_HI[sq] = na[1];
    KING_ATK_LO[sq] = ka[0];
    KING_ATK_HI[sq] = ka[1];

    setBit(ka, sq);
    KING_ZONE_LO[sq] = ka[0];
    KING_ZONE_HI[sq] = ka[1];

    const fileHalf = (FILE_A_HALF << c) >>> 0;
    let adjHalf = 0;
    if (c > 0) adjHalf = (adjHalf | (FILE_A_HALF << (c - 1))) >>> 0;
    if (c < 7) adjHalf = (adjHalf | (FILE_A_HALF << (c + 1))) >>> 0;
    const filesHalf = (fileHalf | adjHalf) >>> 0;

    let aheadWLo = 0,
      aheadWHi = 0;
    for (let rr = r - 1; rr >= 0; rr--) {
      if (rr < 4) aheadWLo = (aheadWLo | (0xff << (rr * 8))) >>> 0;
      else aheadWHi = (aheadWHi | (0xff << ((rr - 4) * 8))) >>> 0;
    }
    let aheadBLo = 0,
      aheadBHi = 0;
    for (let rr = r + 1; rr < 8; rr++) {
      if (rr < 4) aheadBLo = (aheadBLo | (0xff << (rr * 8))) >>> 0;
      else aheadBHi = (aheadBHi | (0xff << ((rr - 4) * 8))) >>> 0;
    }

    PASSED_MASK_LO[1][sq] = (filesHalf & aheadWLo) >>> 0;
    PASSED_MASK_HI[1][sq] = (filesHalf & aheadWHi) >>> 0;
    OUTPOST_THREAT_LO[1][sq] = (adjHalf & aheadWLo) >>> 0;
    OUTPOST_THREAT_HI[1][sq] = (adjHalf & aheadWHi) >>> 0;
    PASSED_MASK_LO[0][sq] = (filesHalf & aheadBLo) >>> 0;
    PASSED_MASK_HI[0][sq] = (filesHalf & aheadBHi) >>> 0;
    OUTPOST_THREAT_LO[0][sq] = (adjHalf & aheadBLo) >>> 0;
    OUTPOST_THREAT_HI[0][sq] = (adjHalf & aheadBHi) >>> 0;

    // Init Rook table for sq (pure uint32 Carry-Rippler)
    rookMask(sq, maskPair);
    const rMaskLo = maskPair[0];
    const rMaskHi = maskPair[1];
    const rBits = popcount64(rMaskLo, rMaskHi);
    const rShift = 64 - rBits;
    const [rMagHi, rMagLo] = ROOK_MAGICS_PAIR[sq];
    ROOK_MASK_LO[sq] = rMaskLo;
    ROOK_MASK_HI[sq] = rMaskHi;
    ROOK_MAGIC_LO[sq] = rMagLo;
    ROOK_MAGIC_HI[sq] = rMagHi;
    ROOK_SHIFTS[sq] = rShift;
    const rN = 1 << rBits;
    let subLo = 0;
    let subHi = 0;
    for (let i = 0; i < rN; i++) {
      const mIdx = magicIdx(subLo, subHi, rMagLo, rMagHi, rShift);
      rookSlow(sq, subLo, subHi, atkPair);
      ROOK_TBL_LO[sq * 4096 + mIdx] = atkPair[0];
      ROOK_TBL_HI[sq * 4096 + mIdx] = atkPair[1];
      const borrow = (subLo >>> 0) < (rMaskLo >>> 0) ? 1 : 0;
      subLo = ((subLo - rMaskLo) & rMaskLo) >>> 0;
      subHi = ((subHi - rMaskHi - borrow) & rMaskHi) >>> 0;
    }

    // Init Bishop table for sq
    bishopMask(sq, maskPair);
    const bMaskLo = maskPair[0];
    const bMaskHi = maskPair[1];
    const bBits = popcount64(bMaskLo, bMaskHi);
    const bShift = 64 - bBits;
    const [bMagHi, bMagLo] = BISHOP_MAGICS_PAIR[sq];
    BISHOP_MASK_LO[sq] = bMaskLo;
    BISHOP_MASK_HI[sq] = bMaskHi;
    BISHOP_MAGIC_LO[sq] = bMagLo;
    BISHOP_MAGIC_HI[sq] = bMagHi;
    BISHOP_SHIFTS[sq] = bShift;
    const bN = 1 << bBits;
    subLo = 0;
    subHi = 0;
    for (let i = 0; i < bN; i++) {
      const mIdx = magicIdx(subLo, subHi, bMagLo, bMagHi, bShift);
      bishopSlow(sq, subLo, subHi, atkPair);
      BISHOP_TBL_LO[sq * 512 + mIdx] = atkPair[0];
      BISHOP_TBL_HI[sq * 512 + mIdx] = atkPair[1];
      const borrow = (subLo >>> 0) < (bMaskLo >>> 0) ? 1 : 0;
      subLo = ((subLo - bMaskLo) & bMaskLo) >>> 0;
      subHi = ((subHi - bMaskHi - borrow) & bMaskHi) >>> 0;
    }
  }
})();

export function rookAttackIndex(sq: number, occLo: number, occHi: number): number {
  const mIdx = magicIdx(
    (occLo & ROOK_MASK_LO[sq]) >>> 0,
    (occHi & ROOK_MASK_HI[sq]) >>> 0,
    ROOK_MAGIC_LO[sq],
    ROOK_MAGIC_HI[sq],
    ROOK_SHIFTS[sq]
  );
  return sq * 4096 + mIdx;
}

export function bishopAttackIndex(sq: number, occLo: number, occHi: number): number {
  const mIdx = magicIdx(
    (occLo & BISHOP_MASK_LO[sq]) >>> 0,
    (occHi & BISHOP_MASK_HI[sq]) >>> 0,
    BISHOP_MAGIC_LO[sq],
    BISHOP_MAGIC_HI[sq],
    BISHOP_SHIFTS[sq]
  );
  return sq * 512 + mIdx;
}

export { ROOK_TBL_LO, ROOK_TBL_HI, BISHOP_TBL_LO, BISHOP_TBL_HI };

// ---------------------------------------------------------------------------
// NNUE ((768 -> 512) x 2 -> 8 SCReLU with Finny tables, matching Nnue.java)
// ---------------------------------------------------------------------------
const KB = 1;
const HL = 512;
const OB = 8;
const INPUT_SIZE = KB * 768;
const QA = 256;
const QB = 64;
const NNUE_SCALE = 400;

const SCRELU_LUT = new Int32Array(65536);
for (let x = -32768; x < 32768; x++) {
  const c = x < 0 ? 0 : x > QA ? QA : x;
  SCRELU_LUT[x & 0xffff] = (c * c) >> 4;
}

let nnueLoaded = false;
let nnueGen = 0;
let ftWeight: Int16Array | null = null;
let ftBias: Int16Array | null = null;
let outWeight: Int16Array | null = null;
let outBias: Int32Array | null = null;

export function isAnirudhV3NnueLoaded(): boolean {
  return nnueLoaded;
}

export function loadAnirudhV3Nnue(buffer: ArrayBuffer): boolean {
  if (!buffer || buffer.byteLength < 32) return false;
  const view = new DataView(buffer);
  const magicOk =
    view.getUint8(0) === 67 && // 'C'
    view.getUint8(1) === 86 && // 'V'
    view.getUint8(2) === 51 && // '3'
    view.getUint8(3) === 78; // 'N'
  if (!magicOk) return false;

  const version = view.getInt32(4, true);
  const kb = view.getInt32(8, true);
  const hl = view.getInt32(12, true);
  const ob = view.getInt32(16, true);
  const qa = view.getInt32(20, true);
  const qb = view.getInt32(24, true);
  const scale = view.getInt32(28, true);

  if (version !== 2 || kb !== KB || hl !== HL || ob !== OB || qa !== QA || qb !== QB || scale !== NNUE_SCALE) {
    return false;
  }

  let off = 32;
  const ftWLen = INPUT_SIZE * HL;
  const outWLen = OB * 2 * HL;
  const needBytes = 32 + ftWLen * 2 + HL * 2 + outWLen * 2 + OB * 4;
  if (buffer.byteLength < needBytes) return false;

  const newFtW = new Int16Array(ftWLen);
  for (let i = 0; i < ftWLen; i++) {
    newFtW[i] = view.getInt16(off, true);
    off += 2;
  }
  const newFtB = new Int16Array(HL);
  for (let i = 0; i < HL; i++) {
    newFtB[i] = view.getInt16(off, true);
    off += 2;
  }
  const newOutW = new Int16Array(outWLen);
  for (let i = 0; i < outWLen; i++) {
    newOutW[i] = view.getInt16(off, true);
    off += 2;
  }
  const newOutB = new Int32Array(OB);
  for (let i = 0; i < OB; i++) {
    newOutB[i] = view.getInt32(off, true);
    off += 4;
  }

  ftWeight = newFtW;
  ftBias = newFtB;
  outWeight = newOutW;
  outBias = newOutB;
  nnueGen++;
  nnueLoaded = true;
  return true;
}

function featureIndex(persp: number, bucketHmCode: number, piece: number, sq: number): number {
  const bucket = bucketHmCode >>> 1;
  const hm = (bucketHmCode & 1) !== 0 ? 7 : 0;
  const vf = persp === 1 ? 56 : 0;
  const relSq = (sq ^ vf) ^ hm;
  const pType = Math.abs(piece) - 1;
  const isEnemy = (piece > 0) !== (persp === 1) ? 1 : 0;
  return ((bucket * 12 + isEnemy * 6 + pType) << 6) | relSq;
}

function bucketHmCode(kingSq: Int32Array, persp: number): number {
  const kSq = kingSq[persp];
  if (kSq < 0) return 0;
  return (kSq & 7) < 4 ? 1 : 0;
}

export interface V3BoardLike {
  squares: Int32Array;
  pieceBBLo: Uint32Array;
  pieceBBHi: Uint32Array;
  occLo: Uint32Array;
  occHi: Uint32Array;
  kingSq: Int32Array;
  whiteToMove: boolean;
}

function forwardOutput(
  board: V3BoardLike,
  accW: Int16Array,
  accB: Int16Array
): number {
  const pieceCount = popcount64(board.occLo[2], board.occHi[2]);
  const bucket = Math.min(OB - 1, Math.max(0, Math.trunc((pieceCount - 2) / 4)));
  const wOff = bucket * (2 * HL);

  const stm = board.whiteToMove ? accW : accB;
  const nstm = board.whiteToMove ? accB : accW;
  const ow = outWeight!;
  const lut = SCRELU_LUT;

  let s0 = 0,
    s1 = 0,
    s2 = 0,
    s3 = 0,
    s4 = 0,
    s5 = 0,
    s6 = 0,
    s7 = 0;
  for (let i = 0; i < HL; i += 8) {
    s0 += lut[stm[i] & 0xffff] * ow[wOff + i] + lut[nstm[i] & 0xffff] * ow[wOff + HL + i];
    s1 += lut[stm[i + 1] & 0xffff] * ow[wOff + i + 1] + lut[nstm[i + 1] & 0xffff] * ow[wOff + HL + i + 1];
    s2 += lut[stm[i + 2] & 0xffff] * ow[wOff + i + 2] + lut[nstm[i + 2] & 0xffff] * ow[wOff + HL + i + 2];
    s3 += lut[stm[i + 3] & 0xffff] * ow[wOff + i + 3] + lut[nstm[i + 3] & 0xffff] * ow[wOff + HL + i + 3];
    s4 += lut[stm[i + 4] & 0xffff] * ow[wOff + i + 4] + lut[nstm[i + 4] & 0xffff] * ow[wOff + HL + i + 4];
    s5 += lut[stm[i + 5] & 0xffff] * ow[wOff + i + 5] + lut[nstm[i + 5] & 0xffff] * ow[wOff + HL + i + 5];
    s6 += lut[stm[i + 6] & 0xffff] * ow[wOff + i + 6] + lut[nstm[i + 6] & 0xffff] * ow[wOff + HL + i + 6];
    s7 += lut[stm[i + 7] & 0xffff] * ow[wOff + i + 7] + lut[nstm[i + 7] & 0xffff] * ow[wOff + HL + i + 7];
  }
  const scaled = s0 + s1 + s2 + s3 + s4 + s5 + s6 + s7 + outBias![bucket];
  return Math.trunc((scaled * NNUE_SCALE) / (4096 * QB));
}

const MAX_NNUE_PLY = 76;

export class NnueState {
  private readonly acc: Int16Array[][] = Array.from({ length: MAX_NNUE_PLY }, () => [
    new Int16Array(HL),
    new Int16Array(HL),
  ]);
  private readonly valid: Uint8Array[] = Array.from({ length: MAX_NNUE_PLY }, () => new Uint8Array(2));
  private readonly bHmCode: Uint8Array[] = Array.from({ length: MAX_NNUE_PLY }, () => new Uint8Array(2));

  private readonly dirtyCount = new Uint8Array(MAX_NNUE_PLY);
  private readonly dirtyPiece = Array.from({ length: MAX_NNUE_PLY }, () => new Int8Array(4));
  private readonly dirtySq = Array.from({ length: MAX_NNUE_PLY }, () => new Uint8Array(4));
  private readonly dirtyAdd = Array.from({ length: MAX_NNUE_PLY }, () => new Uint8Array(4));

  // finnyAcc[persp][hmBit] & finnyBB[persp][hmBit][12] (KB = 1)
  private readonly finnyAcc: Int16Array[][] = [
    [new Int16Array(HL), new Int16Array(HL)],
    [new Int16Array(HL), new Int16Array(HL)],
  ];
  private readonly finnyBBLo: Uint32Array[][] = [
    [new Uint32Array(12), new Uint32Array(12)],
    [new Uint32Array(12), new Uint32Array(12)],
  ];
  private readonly finnyBBHi: Uint32Array[][] = [
    [new Uint32Array(12), new Uint32Array(12)],
    [new Uint32Array(12), new Uint32Array(12)],
  ];
  private lastGen = -1;

  reset(board: V3BoardLike): void {
    if (!nnueLoaded) return;
    if (this.lastGen !== nnueGen) {
      this.initFinny();
    }
    this.valid[0][0] = 0;
    this.valid[0][1] = 0;
    this.bHmCode[0][0] = bucketHmCode(board.kingSq, 0);
    this.bHmCode[0][1] = bucketHmCode(board.kingSq, 1);
    this.dirtyCount[0] = 0;
    this.materialize(board, 0, 0);
    this.materialize(board, 0, 1);
  }

  private initFinny(): void {
    if (!ftBias) return;
    for (let p = 0; p < 2; p++) {
      for (let h = 0; h < 2; h++) {
        this.finnyAcc[p][h].set(ftBias);
        this.finnyBBLo[p][h].fill(0);
        this.finnyBBHi[p][h].fill(0);
      }
    }
    this.lastGen = nnueGen;
  }

  pushNull(nextPly: number): void {
    if (!nnueLoaded) return;
    const prev = nextPly - 1;
    this.bHmCode[nextPly][0] = this.bHmCode[prev][0];
    this.bHmCode[nextPly][1] = this.bHmCode[prev][1];
    this.dirtyCount[nextPly] = 0;
    this.valid[nextPly][0] = 0;
    this.valid[nextPly][1] = 0;
  }

  pushMove(boardBefore: V3BoardLike, move: number, nextPly: number): void {
    if (!nnueLoaded) return;
    const from = moveFrom(move);
    const to = moveTo(move);
    const promo = movePromo(move);
    const isEp = (move & FLAG_EP) !== 0;
    const isCastle = (move & FLAG_CASTLE) !== 0;

    const piece = boardBefore.squares[from];
    const captured = boardBefore.squares[to];
    const white = boardBefore.whiteToMove;
    const placed = promo !== 0 ? (white ? promo : -promo) : piece;

    const dp = this.dirtyPiece[nextPly];
    const ds = this.dirtySq[nextPly];
    const da = this.dirtyAdd[nextPly];
    let dc = 0;

    dp[dc] = piece;
    ds[dc] = from;
    da[dc] = 0;
    dc++;

    if (captured !== EMPTY) {
      dp[dc] = captured;
      ds[dc] = to;
      da[dc] = 0;
      dc++;
    }

    dp[dc] = placed;
    ds[dc] = to;
    da[dc] = 1;
    dc++;

    if (isEp) {
      const capSq = white ? to + 8 : to - 8;
      dp[dc] = white ? BP : WP;
      ds[dc] = capSq;
      da[dc] = 0;
      dc++;
    } else if (isCastle) {
      const rookFrom = (to & 7) === 6 ? to + 1 : to - 2;
      const rookTo = (to & 7) === 6 ? to - 1 : to + 1;
      const rook = white ? WR : BR;
      dp[dc] = rook;
      ds[dc] = rookFrom;
      da[dc] = 0;
      dc++;
      dp[dc] = rook;
      ds[dc] = rookTo;
      da[dc] = 1;
      dc++;
    }

    this.dirtyCount[nextPly] = dc;
    const prev = nextPly - 1;
    this.bHmCode[nextPly][0] = this.bHmCode[prev][0];
    this.bHmCode[nextPly][1] = this.bHmCode[prev][1];
    if (piece === WK) {
      this.bHmCode[nextPly][1] = (to & 7) < 4 ? 1 : 0;
    } else if (piece === BK) {
      this.bHmCode[nextPly][0] = (to & 7) < 4 ? 1 : 0;
    }
    this.valid[nextPly][0] = 0;
    this.valid[nextPly][1] = 0;
  }

  evaluate(board: V3BoardLike, ply: number): number {
    if (!nnueLoaded) return evaluateClassicalV3(board);
    if (this.lastGen !== nnueGen) this.initFinny();
    this.materialize(board, ply, 1);
    this.materialize(board, ply, 0);
    return forwardOutput(board, this.acc[ply][1], this.acc[ply][0]);
  }

  private materialize(board: V3BoardLike, ply: number, persp: number): void {
    if (this.valid[ply][persp]) return;
    const targetBhm = this.bHmCode[ply][persp];

    let anc = ply - 1;
    while (anc >= 0 && this.bHmCode[anc][persp] === targetBhm && !this.valid[anc][persp]) {
      anc--;
    }

    const ftw = ftWeight!;
    if (anc >= 0 && this.bHmCode[anc][persp] === targetBhm && this.valid[anc][persp]) {
      for (let p = anc + 1; p <= ply; p++) {
        const srcAcc = this.acc[p - 1][persp];
        const dstAcc = this.acc[p][persp];
        const dc = this.dirtyCount[p];
        const dp = this.dirtyPiece[p];
        const ds = this.dirtySq[p];
        const da = this.dirtyAdd[p];

        if (dc === 2 && !da[0] && da[1]) {
          const rOff = featureIndex(persp, targetBhm, dp[0], ds[0]) * HL;
          const aOff = featureIndex(persp, targetBhm, dp[1], ds[1]) * HL;
          for (let i = 0; i < HL; i++) {
            dstAcc[i] = srcAcc[i] - ftw[rOff + i] + ftw[aOff + i];
          }
        } else if (dc === 3 && !da[0] && !da[1] && da[2]) {
          const r0Off = featureIndex(persp, targetBhm, dp[0], ds[0]) * HL;
          const r1Off = featureIndex(persp, targetBhm, dp[1], ds[1]) * HL;
          const aOff = featureIndex(persp, targetBhm, dp[2], ds[2]) * HL;
          for (let i = 0; i < HL; i++) {
            dstAcc[i] = srcAcc[i] - ftw[r0Off + i] - ftw[r1Off + i] + ftw[aOff + i];
          }
        } else {
          dstAcc.set(srcAcc);
          for (let d = 0; d < dc; d++) {
            const base = featureIndex(persp, targetBhm, dp[d], ds[d]) * HL;
            if (da[d]) {
              for (let i = 0; i < HL; i++) dstAcc[i] += ftw[base + i];
            } else {
              for (let i = 0; i < HL; i++) dstAcc[i] -= ftw[base + i];
            }
          }
        }
        this.valid[p][persp] = 1;
      }
      return;
    }

    const hmBit = targetBhm & 1;
    const fAcc = this.finnyAcc[persp][hmBit];
    const fBBLo = this.finnyBBLo[persp][hmBit];
    const fBBHi = this.finnyBBHi[persp][hmBit];

    let idx = 0;
    for (let piece = -6; piece <= 6; piece++) {
      if (piece === 0) continue;
      const curLo = board.pieceBBLo[piece + 6];
      const curHi = board.pieceBBHi[piece + 6];
      const prevLo = fBBLo[idx];
      const prevHi = fBBHi[idx];
      if (curLo !== prevLo || curHi !== prevHi) {
        let remLo = (prevLo & ~curLo) >>> 0;
        let remHi = (prevHi & ~curHi) >>> 0;
        while (remLo !== 0) {
          const sq = ctz32(remLo);
          const base = featureIndex(persp, targetBhm, piece, sq) * HL;
          for (let i = 0; i < HL; i++) fAcc[i] -= ftw[base + i];
          remLo &= remLo - 1;
        }
        while (remHi !== 0) {
          const sq = 32 + ctz32(remHi);
          const base = featureIndex(persp, targetBhm, piece, sq) * HL;
          for (let i = 0; i < HL; i++) fAcc[i] -= ftw[base + i];
          remHi &= remHi - 1;
        }

        let addLo = (curLo & ~prevLo) >>> 0;
        let addHi = (curHi & ~prevHi) >>> 0;
        while (addLo !== 0) {
          const sq = ctz32(addLo);
          const base = featureIndex(persp, targetBhm, piece, sq) * HL;
          for (let i = 0; i < HL; i++) fAcc[i] += ftw[base + i];
          addLo &= addLo - 1;
        }
        while (addHi !== 0) {
          const sq = 32 + ctz32(addHi);
          const base = featureIndex(persp, targetBhm, piece, sq) * HL;
          for (let i = 0; i < HL; i++) fAcc[i] += ftw[base + i];
          addHi &= addHi - 1;
        }

        fBBLo[idx] = curLo;
        fBBHi[idx] = curHi;
      }
      idx++;
    }

    this.acc[ply][persp].set(fAcc);
    this.valid[ply][persp] = 1;
  }
}

// ---------------------------------------------------------------------------
// Classical Bitboard PeSTO Fallback Evaluator (exact match with v3/Evaluator.java)
// ---------------------------------------------------------------------------
export const PAWN_VAL = 100;
export const KNIGHT_VAL = 320;
export const BISHOP_VAL = 330;
export const ROOK_VAL = 500;
export const QUEEN_VAL = 900;

export function pieceValueV3(piece: number): number {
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

const MAX_PHASE = 24;
const PHASE_WEIGHT = [0, 0, 1, 1, 2, 4, 0];
const MG_VALUE = [0, 82, 337, 365, 477, 1025, 0];
const EG_VALUE = [0, 94, 281, 297, 512, 936, 0];
const KING_DANGER = [
  0, 0, 1, 2, 3, 5, 7, 10, 14, 19, 25, 32, 40, 49, 59, 70, 82, 95, 109, 124, 140, 157, 175, 194,
  214, 235, 257, 280, 304, 329, 355, 380,
];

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
const PASSED_MG = [0, 6, 12, 22, 38, 65, 105, 0];
const PASSED_EG = [0, 12, 24, 42, 72, 118, 180, 0];

const FILE_MASK_32 = [
  0x01010101, 0x02020202, 0x04040404, 0x08080808,
  0x10101010, 0x20202020, 0x40404040, 0x80808080 | 0,
];
const ADJ_FILE_32 = [
  0x02020202, 0x05050505, 0x0a0a0a0a, 0x14141414,
  0x28282828, 0x50505050, 0xa0a0a0a0 | 0, 0x40404040,
];

function chebyshev(sq1: number, sq2: number): number {
  return Math.max(Math.abs((sq1 >>> 3) - (sq2 >>> 3)), Math.abs((sq1 & 7) - (sq2 & 7)));
}

function evalKingShield(kingSq: number, white: boolean, pawnLo: number, pawnHi: number): number {
  const kr = kingSq >>> 3;
  const kc = kingSq & 7;
  let score = 0;
  const fM = FILE_MASK_32[kc];
  if (((pawnLo & fM) | (pawnHi & fM)) === 0) score += -16;
  if (white ? kr >= 6 : kr <= 1) {
    const dir = white ? -1 : 1;
    const r1 = kr + dir;
    const r2 = kr + 2 * dir;
    const left = kc > 0 ? kc - 1 : 0;
    const right = kc < 7 ? kc + 1 : 7;
    const hasPawn = (sq: number) => (((sq < 32 ? pawnLo >>> sq : pawnHi >>> (sq - 32)) & 1) !== 0);
    for (let f = left; f <= right; f++) {
      if ((r1 & ~7) === 0 && hasPawn((r1 << 3) | f)) score += 12;
      else if ((r2 & ~7) === 0 && hasPawn((r2 << 3) | f)) score += 6;
    }
  }
  return score;
}

export function evaluateClassicalV3(board: V3BoardLike): number {
  let mgWhite = 0;
  let egWhite = 0;
  let phase = 0;

  const allLo = board.occLo[2],
    allHi = board.occHi[2];
  const wOccLo = board.occLo[1],
    wOccHi = board.occHi[1];
  const bOccLo = board.occLo[0],
    bOccHi = board.occHi[0];

  const wpLo = board.pieceBBLo[WP + 6],
    wpHi = board.pieceBBHi[WP + 6];
  const bpLo = board.pieceBBLo[BP + 6],
    bpHi = board.pieceBBHi[BP + 6];

  const NOT_FA = 0xfefefefe | 0;
  const NOT_FH = 0x7f7f7f7f | 0;
  const wpAtkLo = (((wpLo & NOT_FA) >>> 9) | ((wpHi & NOT_FA) << 23) | ((wpLo & NOT_FH) >>> 7) | ((wpHi & NOT_FH) << 25)) >>> 0;
  const wpAtkHi = (((wpHi & NOT_FA) >>> 9) | ((wpHi & NOT_FH) >>> 7)) >>> 0;
  const bpAtkLo = (((bpLo & NOT_FA) << 7) | ((bpLo & NOT_FH) << 9)) >>> 0;
  const bpAtkHi = (((bpHi & NOT_FA) << 7) | ((bpLo & NOT_FA) >>> 25) | ((bpHi & NOT_FH) << 9) | ((bpLo & NOT_FH) >>> 23)) >>> 0;

  const wMobLo = (~(wOccLo | bpAtkLo)) >>> 0;
  const wMobHi = (~(wOccHi | bpAtkHi)) >>> 0;
  const bMobLo = (~(bOccLo | wpAtkLo)) >>> 0;
  const bMobHi = (~(bOccHi | wpAtkHi)) >>> 0;

  const wKingSq = board.kingSq[1];
  const bKingSq = board.kingSq[0];
  const wKzLo = wKingSq >= 0 ? KING_ZONE_LO[wKingSq] : 0;
  const wKzHi = wKingSq >= 0 ? KING_ZONE_HI[wKingSq] : 0;
  const bKzLo = bKingSq >= 0 ? KING_ZONE_LO[bKingSq] : 0;
  const bKzHi = bKingSq >= 0 ? KING_ZONE_HI[bKingSq] : 0;

  let wKingAtt = 0;
  let bKingAtt = 0;

  // White Pawns
  const iterBits = (lo: number, hi: number, fn: (sq: number) => void) => {
    let l = lo >>> 0,
      h = hi >>> 0;
    while (l !== 0) {
      fn(ctz32(l));
      l &= l - 1;
    }
    while (h !== 0) {
      fn(32 + ctz32(h));
      h &= h - 1;
    }
  };

  iterBits(wpLo, wpHi, (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    mgWhite += MG_VALUE[1] + MG_PAWN[r][c];
    egWhite += EG_VALUE[1] + EG_PAWN[r][c];
    if (((PASSED_MASK_LO[1][sq] & bpLo) | (PASSED_MASK_HI[1][sq] & bpHi)) === 0) {
      const rank = 7 - r;
      mgWhite += PASSED_MG[rank];
      egWhite += PASSED_EG[rank];
      if (((PAWN_ATK_LO[0][sq] & wpLo) | (PAWN_ATK_HI[0][sq] & wpHi)) !== 0) egWhite += 16;
      const blockSq = sq - 8;
      if (blockSq >= 0 && board.squares[blockSq] !== EMPTY) egWhite += -18;
      if (wKingSq >= 0 && bKingSq >= 0) egWhite += (chebyshev(bKingSq, sq) - chebyshev(wKingSq, sq)) * 4;
    }
  });

  iterBits(bpLo, bpHi, (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    mgWhite -= MG_VALUE[1] + MG_PAWN[7 - r][c];
    egWhite -= EG_VALUE[1] + EG_PAWN[7 - r][c];
    if (((PASSED_MASK_LO[0][sq] & wpLo) | (PASSED_MASK_HI[0][sq] & wpHi)) === 0) {
      const rank = r;
      mgWhite -= PASSED_MG[rank];
      egWhite -= PASSED_EG[rank];
      if (((PAWN_ATK_LO[1][sq] & bpLo) | (PAWN_ATK_HI[1][sq] & bpHi)) !== 0) egWhite -= 16;
      const blockSq = sq + 8;
      if (blockSq < 64 && board.squares[blockSq] !== EMPTY) egWhite -= -18;
      if (wKingSq >= 0 && bKingSq >= 0) egWhite -= (chebyshev(wKingSq, sq) - chebyshev(bKingSq, sq)) * 4;
    }
  });

  // Connected pawns
  const wConnLo = wpLo & (wpAtkLo | ((wpLo & NOT_FA) >>> 1) | ((wpLo & NOT_FH) << 1));
  const wConnHi = wpHi & (wpAtkHi | ((wpHi & NOT_FA) >>> 1) | ((wpHi & NOT_FH) << 1));
  const bConnLo = bpLo & (bpAtkLo | ((bpLo & NOT_FA) >>> 1) | ((bpLo & NOT_FH) << 1));
  const bConnHi = bpHi & (bpAtkHi | ((bpHi & NOT_FA) >>> 1) | ((bpHi & NOT_FH) << 1));
  const connDiff = popcount64(wConnLo, wConnHi) - popcount64(bConnLo, bConnHi);
  mgWhite += connDiff * 8;
  egWhite += connDiff * 10;

  // Doubled & Isolated pawns
  for (let f = 0; f < 8; f++) {
    const fM = FILE_MASK_32[f];
    const aM = ADJ_FILE_32[f];
    const wc = popcount64(wpLo & fM, wpHi & fM);
    const bc = popcount64(bpLo & fM, bpHi & fM);
    if (wc > 1) {
      mgWhite += (wc - 1) * -10;
      egWhite += (wc - 1) * -18;
    }
    if (bc > 1) {
      mgWhite -= (bc - 1) * -10;
      egWhite -= (bc - 1) * -18;
    }
    if (wc > 0 && ((wpLo & aM) | (wpHi & aM)) === 0) {
      mgWhite += wc * -12;
      egWhite += wc * -16;
    }
    if (bc > 0 && ((bpLo & aM) | (bpHi & aM)) === 0) {
      mgWhite -= bc * -12;
      egWhite -= bc * -16;
    }
  }

  // Knights
  iterBits(board.pieceBBLo[WN + 6], board.pieceBBHi[WN + 6], (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    phase += PHASE_WEIGHT[2];
    mgWhite += MG_VALUE[2] + MG_KNIGHT[r][c];
    egWhite += EG_VALUE[2] + EG_KNIGHT[r][c];
    const aLo = KNIGHT_ATK_LO[sq],
      aHi = KNIGHT_ATK_HI[sq];
    const mob = popcount64(aLo & wMobLo, aHi & wMobHi);
    mgWhite += (mob - 4) * 4;
    egWhite += (mob - 4) * 4;
    if (((aLo & bKzLo) | (aHi & bKzHi)) !== 0) bKingAtt += 2;
    if (r >= 3 && r <= 5 && ((PAWN_ATK_LO[0][sq] & wpLo) | (PAWN_ATK_HI[0][sq] & wpHi)) !== 0 && ((OUTPOST_THREAT_LO[1][sq] & bpLo) | (OUTPOST_THREAT_HI[1][sq] & bpHi)) === 0) {
      mgWhite += 22;
      egWhite += 12;
    }
  });
  iterBits(board.pieceBBLo[BN + 6], board.pieceBBHi[BN + 6], (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    phase += PHASE_WEIGHT[2];
    mgWhite -= MG_VALUE[2] + MG_KNIGHT[7 - r][c];
    egWhite -= EG_VALUE[2] + EG_KNIGHT[7 - r][c];
    const aLo = KNIGHT_ATK_LO[sq],
      aHi = KNIGHT_ATK_HI[sq];
    const mob = popcount64(aLo & bMobLo, aHi & bMobHi);
    mgWhite -= (mob - 4) * 4;
    egWhite -= (mob - 4) * 4;
    if (((aLo & wKzLo) | (aHi & wKzHi)) !== 0) wKingAtt += 2;
    if (r >= 2 && r <= 4 && ((PAWN_ATK_LO[1][sq] & bpLo) | (PAWN_ATK_HI[1][sq] & bpHi)) !== 0 && ((OUTPOST_THREAT_LO[0][sq] & wpLo) | (OUTPOST_THREAT_HI[0][sq] & wpHi)) === 0) {
      mgWhite -= 22;
      egWhite -= 12;
    }
  });

  // Bishops
  if (popcount64(board.pieceBBLo[WB + 6], board.pieceBBHi[WB + 6]) >= 2) {
    mgWhite += 30;
    egWhite += 46;
  }
  iterBits(board.pieceBBLo[WB + 6], board.pieceBBHi[WB + 6], (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    phase += PHASE_WEIGHT[3];
    mgWhite += MG_VALUE[3] + MG_BISHOP[r][c];
    egWhite += EG_VALUE[3] + EG_BISHOP[r][c];
    const tIdx = bishopAttackIndex(sq, allLo, allHi);
    const aLo = BISHOP_TBL_LO[tIdx],
      aHi = BISHOP_TBL_HI[tIdx];
    const mob = popcount64(aLo & wMobLo, aHi & wMobHi);
    mgWhite += (mob - 6) * 5;
    egWhite += (mob - 6) * 5;
    if (((aLo & bKzLo) | (aHi & bKzHi)) !== 0) bKingAtt += 2;
    if (r >= 3 && r <= 5 && ((PAWN_ATK_LO[0][sq] & wpLo) | (PAWN_ATK_HI[0][sq] & wpHi)) !== 0 && ((OUTPOST_THREAT_LO[1][sq] & bpLo) | (OUTPOST_THREAT_HI[1][sq] & bpHi)) === 0) {
      mgWhite += 14;
      egWhite += 8;
    }
  });
  if (popcount64(board.pieceBBLo[BB + 6], board.pieceBBHi[BB + 6]) >= 2) {
    mgWhite -= 30;
    egWhite -= 46;
  }
  iterBits(board.pieceBBLo[BB + 6], board.pieceBBHi[BB + 6], (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    phase += PHASE_WEIGHT[3];
    mgWhite -= MG_VALUE[3] + MG_BISHOP[7 - r][c];
    egWhite -= EG_VALUE[3] + EG_BISHOP[7 - r][c];
    const tIdx = bishopAttackIndex(sq, allLo, allHi);
    const aLo = BISHOP_TBL_LO[tIdx],
      aHi = BISHOP_TBL_HI[tIdx];
    const mob = popcount64(aLo & bMobLo, aHi & bMobHi);
    mgWhite -= (mob - 6) * 5;
    egWhite -= (mob - 6) * 5;
    if (((aLo & wKzLo) | (aHi & wKzHi)) !== 0) wKingAtt += 2;
    if (r >= 2 && r <= 4 && ((PAWN_ATK_LO[1][sq] & bpLo) | (PAWN_ATK_HI[1][sq] & bpHi)) !== 0 && ((OUTPOST_THREAT_LO[0][sq] & wpLo) | (OUTPOST_THREAT_HI[0][sq] & wpHi)) === 0) {
      mgWhite -= 14;
      egWhite -= 8;
    }
  });

  // Rooks
  iterBits(board.pieceBBLo[WR + 6], board.pieceBBHi[WR + 6], (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    phase += PHASE_WEIGHT[4];
    mgWhite += MG_VALUE[4] + MG_ROOK[r][c];
    egWhite += EG_VALUE[4] + EG_ROOK[r][c];
    const tIdx = rookAttackIndex(sq, allLo, allHi);
    const aLo = ROOK_TBL_LO[tIdx],
      aHi = ROOK_TBL_HI[tIdx];
    const mob = popcount64(aLo & wMobLo, aHi & wMobHi);
    mgWhite += (mob - 7) * 2;
    egWhite += (mob - 7) * 4;
    if (((aLo & bKzLo) | (aHi & bKzHi)) !== 0) bKingAtt += 3;
    const fM = FILE_MASK_32[c];
    if (((wpLo & fM) | (wpHi & fM)) === 0) {
      if (((bpLo & fM) | (bpHi & fM)) === 0) {
        mgWhite += 22;
        egWhite += 12;
      } else {
        mgWhite += 11;
        egWhite += 6;
      }
    }
    if (r === 1) {
      mgWhite += 18;
      egWhite += 26;
    }
  });
  iterBits(board.pieceBBLo[BR + 6], board.pieceBBHi[BR + 6], (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    phase += PHASE_WEIGHT[4];
    mgWhite -= MG_VALUE[4] + MG_ROOK[7 - r][c];
    egWhite -= EG_VALUE[4] + EG_ROOK[7 - r][c];
    const tIdx = rookAttackIndex(sq, allLo, allHi);
    const aLo = ROOK_TBL_LO[tIdx],
      aHi = ROOK_TBL_HI[tIdx];
    const mob = popcount64(aLo & bMobLo, aHi & bMobHi);
    mgWhite -= (mob - 7) * 2;
    egWhite -= (mob - 7) * 4;
    if (((aLo & wKzLo) | (aHi & wKzHi)) !== 0) wKingAtt += 3;
    const fM = FILE_MASK_32[c];
    if (((bpLo & fM) | (bpHi & fM)) === 0) {
      if (((wpLo & fM) | (wpHi & fM)) === 0) {
        mgWhite -= 22;
        egWhite -= 12;
      } else {
        mgWhite -= 11;
        egWhite -= 6;
      }
    }
    if (r === 6) {
      mgWhite -= 18;
      egWhite -= 26;
    }
  });

  // Queens
  iterBits(board.pieceBBLo[WQ + 6], board.pieceBBHi[WQ + 6], (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    phase += PHASE_WEIGHT[5];
    mgWhite += MG_VALUE[5] + MG_QUEEN[r][c];
    egWhite += EG_VALUE[5] + EG_QUEEN[r][c];
    const rIdx = rookAttackIndex(sq, allLo, allHi);
    const bIdx = bishopAttackIndex(sq, allLo, allHi);
    const aLo = ROOK_TBL_LO[rIdx] | BISHOP_TBL_LO[bIdx];
    const aHi = ROOK_TBL_HI[rIdx] | BISHOP_TBL_HI[bIdx];
    const mob = popcount64(aLo & wMobLo, aHi & wMobHi);
    mgWhite += (mob - 14) * 1;
    egWhite += (mob - 14) * 2;
    if (((aLo & bKzLo) | (aHi & bKzHi)) !== 0) bKingAtt += 5;
  });
  iterBits(board.pieceBBLo[BQ + 6], board.pieceBBHi[BQ + 6], (sq) => {
    const r = sq >>> 3,
      c = sq & 7;
    phase += PHASE_WEIGHT[5];
    mgWhite -= MG_VALUE[5] + MG_QUEEN[7 - r][c];
    egWhite -= EG_VALUE[5] + EG_QUEEN[7 - r][c];
    const rIdx = rookAttackIndex(sq, allLo, allHi);
    const bIdx = bishopAttackIndex(sq, allLo, allHi);
    const aLo = ROOK_TBL_LO[rIdx] | BISHOP_TBL_LO[bIdx];
    const aHi = ROOK_TBL_HI[rIdx] | BISHOP_TBL_HI[bIdx];
    const mob = popcount64(aLo & bMobLo, aHi & bMobHi);
    mgWhite -= (mob - 14) * 1;
    egWhite -= (mob - 14) * 2;
    if (((aLo & wKzLo) | (aHi & wKzHi)) !== 0) wKingAtt += 5;
  });

  if (wKingSq >= 0) {
    const r = wKingSq >>> 3,
      c = wKingSq & 7;
    mgWhite += MG_KING[r][c];
    egWhite += EG_KING[r][c];
    mgWhite += evalKingShield(wKingSq, true, wpLo, wpHi);
    mgWhite -= KING_DANGER[Math.min(31, wKingAtt)];
  }
  if (bKingSq >= 0) {
    const r = bKingSq >>> 3,
      c = bKingSq & 7;
    mgWhite -= MG_KING[7 - r][c];
    egWhite -= EG_KING[7 - r][c];
    mgWhite -= evalKingShield(bKingSq, false, bpLo, bpHi);
    mgWhite += KING_DANGER[Math.min(31, bKingAtt)];
  }

  const mgPhase = phase < MAX_PHASE ? phase : MAX_PHASE;
  const egPhase = MAX_PHASE - mgPhase;
  const whiteScore = Math.trunc((mgWhite * mgPhase + egWhite * egPhase) / MAX_PHASE);
  const stmScore = board.whiteToMove ? whiteScore : -whiteScore;
  const tempo = Math.trunc((10 * mgPhase + 5 * egPhase) / MAX_PHASE);
  return stmScore + tempo;
}

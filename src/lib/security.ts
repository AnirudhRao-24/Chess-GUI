import { Chess } from "chess.js";

/**
 * Strips control characters, trims, and bounds user-supplied strings.
 */
export function sanitizeText(
  value: unknown,
  maxLen: number,
  allowNewlines = false
): string {
  if (typeof value !== "string") return "";
  const pattern = allowNewlines
    ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
    : /[\u0000-\u001F\u007F]/g;
  return value.replace(pattern, "").trim().slice(0, maxLen);
}

/**
 * Ensures guest participant keys can never impersonate authenticated `u-<id>` keys.
 */
export function sanitizeGuestParticipantKey(raw: unknown): string {
  if (typeof raw !== "string") return "guest";
  const trimmed = raw.trim();
  return /^guest(?::[a-zA-Z0-9_-]{2,40})?$/.test(trimmed) ? trimmed : "guest";
}

/**
 * Validates external avatar URLs strictly to HTTPS to prevent javascript:/data: XSS.
 */
export function isSafeAvatarUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validates a chess FEN string strictly to block Stockfish UCI command injection.
 */
export function validateFenSafe(
  rawFen: unknown
): { ok: true; fen: string } | { ok: false; error: string } {
  if (typeof rawFen !== "string") {
    return { ok: false, error: "fen must be a string" };
  }
  const fen = rawFen.trim();
  if (!fen || fen.length > 128) {
    return { ok: false, error: "Invalid FEN length" };
  }
  if (/[\r\n\0]/.test(fen)) {
    return { ok: false, error: "Invalid characters in FEN" };
  }
  try {
    new Chess(fen);
    return { ok: true, fen };
  } catch {
    return { ok: false, error: "Invalid FEN position" };
  }
}

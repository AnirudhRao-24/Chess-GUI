import { NextResponse } from "next/server";
import { Chess } from "chess.js";

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

declare global {
  var __chessRateLimits: Map<string, RateLimitEntry> | undefined;
}

const MAX_RATE_LIMIT_KEYS = 10_000;

function getRateLimitStore(): Map<string, RateLimitEntry> {
  if (!globalThis.__chessRateLimits) {
    globalThis.__chessRateLimits = new Map();
  }
  return globalThis.__chessRateLimits;
}

/**
 * Fixed-window bounded in-memory rate limiter for API routes.
 */
export function checkRateLimit(
  bucket: string,
  identifier: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const store = getRateLimitStore();
  const now = Date.now();
  const key = `${bucket}:${identifier}`;

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    if (store.size >= MAX_RATE_LIMIT_KEYS) {
      for (const [k, entry] of store.entries()) {
        if (entry.resetAt <= now) store.delete(k);
        if (store.size < MAX_RATE_LIMIT_KEYS) break;
      }
      if (store.size >= MAX_RATE_LIMIT_KEYS) {
        const oldest = store.keys().next().value;
        if (oldest) store.delete(oldest);
      }
    }
    store.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      retryAfterSec: Math.ceil(windowMs / 1000),
      remaining: Math.max(0, maxRequests - 1),
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, maxRequests - existing.count);
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));

  return {
    allowed: existing.count <= maxRequests,
    retryAfterSec,
    remaining,
  };
}

export function rateLimitResponse(retryAfterSec: number): NextResponse {
  return NextResponse.json(
    { error: "Too many requests. Please wait a moment and try again." },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSec) },
    }
  );
}

/**
 * Extracts client IP safely from proxy headers for rate limiting.
 */
export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first && /^[a-fA-F0-9:.]+$/.test(first)) {
      return first.slice(0, 64);
    }
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp && /^[a-fA-F0-9:.]+$/.test(realIp)) {
    return realIp.slice(0, 64);
  }
  return "local";
}

/**
 * Detects whether the incoming request arrived over HTTPS (directly or behind a proxy).
 */
export function isHttpsRequest(req: Request): boolean {
  const xfProto = req.headers.get("x-forwarded-proto");
  if (xfProto) {
    return xfProto.split(",")[0]?.trim().toLowerCase() === "https";
  }
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Checks Same-Origin / Sec-Fetch-Site headers to mitigate cross-origin CSRF.
 */
export function isSameOriginRequest(req: Request): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const origin = req.headers.get("origin")?.trim();
  if (!origin) {
    return true;
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const reqHostRaw =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    (() => {
      try {
        return new URL(req.url).host;
      } catch {
        return "";
      }
    })();

  const expectedHost = reqHostRaw.split(",")[0]?.trim().toLowerCase();
  if (!expectedHost) {
    return false;
  }

  return originHost === expectedHost;
}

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

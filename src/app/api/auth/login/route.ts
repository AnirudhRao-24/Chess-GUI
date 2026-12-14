import { NextResponse } from "next/server";
import { getDb, UserRecord } from "@/lib/db";
import {
  createSessionToken,
  getSessionCookieOptions,
  SELF_USER_COLUMNS,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  sanitizeText,
} from "@/lib/security";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipRl = checkRateLimit("auth-login-ip", ip, 20, 60_000);
  if (!ipRl.allowed) {
    return rateLimitResponse(ipRl.retryAfterSec);
  }

  try {
    const body = (await req.json()) as { username?: string; password?: string };
    const username = sanitizeText(body.username, 30);
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password || password.length > 256) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 400 }
      );
    }

    const acctRl = checkRateLimit(
      "auth-login-acct",
      `${ip}:${username.toLowerCase()}`,
      8,
      5 * 60_000
    );
    if (!acctRl.allowed) {
      return rateLimitResponse(acctRl.retryAfterSec);
    }

    const db = getDb();
    const row = db
      .prepare(`SELECT ${SELF_USER_COLUMNS}, password_hash FROM users WHERE username = ?`)
      .get(username) as unknown as (UserRecord & { password_hash: string }) | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    const { password_hash: _, ...user } = row;
    void _;
    const token = createSessionToken(user.id, user.username);
    const response = NextResponse.json({ user });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      getSessionCookieOptions(req, 60 * 60 * 24 * 30)
    );
    return response;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Failed to sign in." },
      { status: 500 }
    );
  }
}

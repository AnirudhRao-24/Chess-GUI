import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb, UserRecord } from "@/lib/db";
import {
  createSessionToken,
  getSessionCookieOptions,
  hashPassword,
  SELF_USER_COLUMNS,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  isSafeAvatarUrl,
  rateLimitResponse,
  sanitizeText,
} from "@/lib/security";

const SECURE_TOKEN_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

const AVATAR_COLORS = [
  "#81b64c",
  "#f59e0b",
  "#3b82f6",
  "#ef4444",
  "#a855f7",
  "#14b8a6",
  "#ec4899",
];

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchFirebasePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }

  const res = await fetch(SECURE_TOKEN_CERTS_URL, { cache: "no-store" });
  if (!res.ok) {
    throw new Error("Failed to fetch Firebase public keys");
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  cachedCerts = {
    certs,
    expiresAt: Date.now() + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

interface FirebaseJwtPayload {
  iss?: string;
  aud?: string;
  sub?: string;
  auth_time?: number;
  iat?: number;
  exp?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string
): Promise<FirebaseJwtPayload> {
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid ID token format");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(
    Buffer.from(headerB64, "base64url").toString("utf8")
  ) as { alg?: string; kid?: string };
  const payload = JSON.parse(
    Buffer.from(payloadB64, "base64url").toString("utf8")
  ) as FirebaseJwtPayload;

  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Invalid ID token algorithm or key id");
  }

  const certs = await fetchFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error("Unknown Firebase signing certificate");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = Buffer.from(sigB64, "base64url");
  if (!verifier.verify(certPem, signature)) {
    throw new Error("Invalid Firebase token signature");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;

  if (payload.aud !== expectedProjectId || payload.iss !== expectedIssuer) {
    throw new Error("Firebase token audience/issuer mismatch");
  }
  if (!payload.sub || typeof payload.sub !== "string") {
    throw new Error("Firebase token missing subject");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("Firebase token expired");
  }
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) {
    throw new Error("Firebase token issued in the future");
  }

  return payload;
}

function sanitizeUsernameBase(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 14);
  return cleaned.length >= 3 ? cleaned : `player_${cleaned || "user"}`;
}

function generateUniqueUsername(
  db: ReturnType<typeof getDb>,
  email?: string,
  name?: string
): string {
  const rawSeed = email ? email.split("@")[0] : name || "player";
  const base = sanitizeUsernameBase(rawSeed);
  const existsStmt = db.prepare("SELECT id FROM users WHERE username = ?");
  if (!existsStmt.get(base)) return base;

  for (let i = 0; i < 12; i++) {
    const suffix = Math.floor(100 + Math.random() * 8999);
    const candidate = `${base.slice(0, 14)}_${suffix}`;
    if (!existsStmt.get(candidate)) return candidate;
  }
  return `user_${crypto.randomBytes(4).toString("hex")}`;
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit("auth-firebase", ip, 20, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const projectId = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "").trim();
    if (!projectId) {
      return NextResponse.json(
        { error: "Firebase authentication is not configured on this server." },
        { status: 503 }
      );
    }

    const body = (await req.json()) as { idToken?: string; country?: string };
    const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";
    if (!idToken || idToken.length > 8192) {
      return NextResponse.json(
        { error: "Missing or invalid Firebase ID token." },
        { status: 400 }
      );
    }

    const headerCountry =
      req.headers.get("cf-ipcountry") ||
      req.headers.get("x-vercel-ip-country") ||
      "";
    const bodyCountry = (body.country || "").trim().toUpperCase().slice(0, 2);
    const acceptLang = req.headers.get("accept-language") || "";
    const langMatch = acceptLang.match(/[a-z]{2}-([A-Z]{2})\b/);
    const detectedCountry =
      (/^[A-Z]{2}$/.test(bodyCountry) && bodyCountry) ||
      (/^[A-Z]{2}$/.test(headerCountry.toUpperCase()) && headerCountry.toUpperCase()) ||
      (langMatch ? langMatch[1] : "US");

    const decoded = await verifyFirebaseIdToken(idToken, projectId);
    const uid = decoded.sub!;
    const safePicture = isSafeAvatarUrl(decoded.picture) ? decoded.picture : null;

    const db = getDb();
    let user = db
      .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE google_sub = ?`)
      .get(uid) as unknown as UserRecord | undefined;

    if (!user && decoded.email && decoded.email_verified) {
      const byEmail = db
        .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE LOWER(email) = LOWER(?)`)
        .get(decoded.email) as unknown as UserRecord | undefined;
      if (byEmail) {
        db.prepare(
          `UPDATE users SET google_sub = ?, avatar_url = COALESCE(avatar_url, ?) WHERE id = ?`
        ).run(uid, safePicture, byEmail.id);
        user = db
          .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE id = ?`)
          .get(byEmail.id) as unknown as UserRecord;
      }
    }

    if (!user) {
      const username = generateUniqueUsername(db, decoded.email, decoded.name);
      const displayName = sanitizeText(decoded.name || username, 40) || username;
      const avatarColor =
        AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
      const randomPasswordHash = hashPassword(crypto.randomBytes(32).toString("hex"));

      const insertRes = db
        .prepare(
          `INSERT INTO users (
            username, password_hash, display_name, avatar_color, avatar_url, email, google_sub, country,
            rapid_rating, blitz_rating, bullet_rating, puzzle_rating
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 300, 300, 300, 300)`
        )
        .run(
          username,
          randomPasswordHash,
          displayName,
          avatarColor,
          safePicture,
          decoded.email || null,
          uid,
          detectedCountry
        );

      const newId = Number(insertRes.lastInsertRowid);
      user = db
        .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE id = ?`)
        .get(newId) as unknown as UserRecord;
    } else if (safePicture && user.avatar_url !== safePicture) {
      db.prepare(`UPDATE users SET avatar_url = ? WHERE id = ?`).run(
        safePicture,
        user.id
      );
      user = db
        .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE id = ?`)
        .get(user.id) as unknown as UserRecord;
    }

    const sessionToken = createSessionToken(user.id, user.username);
    const response = NextResponse.json({ user });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      sessionToken,
      getSessionCookieOptions(req, 60 * 60 * 24 * 30)
    );
    return response;
  } catch (err) {
    console.error("Firebase auth verification error:", err);
    return NextResponse.json(
      { error: "Failed to verify Google sign-in with Firebase." },
      { status: 401 }
    );
  }
}

import { NextResponse } from "next/server";
import { getCurrentUser, SELF_USER_COLUMNS } from "@/lib/auth";
import { getDb, UserRecord } from "@/lib/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  sanitizeText,
} from "@/lib/security";

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit("profile-patch", `u-${user.id}:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const body = (await req.json()) as {
      display_name?: string;
      bio?: string;
      country?: string;
      avatar_color?: string;
    };

    const displayName =
      body.display_name !== undefined
        ? sanitizeText(body.display_name, 30)
        : user.display_name;
    const bio =
      body.bio !== undefined ? sanitizeText(body.bio, 220, true) : user.bio;
    const rawCountry =
      body.country !== undefined
        ? sanitizeText(body.country, 2).toUpperCase()
        : user.country;
    const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : user.country || "US";
    const avatarColor = /^#[0-9a-fA-F]{6}$/.test(body.avatar_color ?? "")
      ? body.avatar_color!
      : user.avatar_color;

    const db = getDb();
    db.prepare(
      `UPDATE users SET display_name = ?, bio = ?, country = ?, avatar_color = ? WHERE id = ?`
    ).run(displayName || user.username, bio, country, avatarColor, user.id);

    const updated = db
      .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE id = ?`)
      .get(user.id) as unknown as UserRecord;

    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error("Profile update error:", err);
    return NextResponse.json(
      { error: "Failed to update profile." },
      { status: 500 }
    );
  }
}

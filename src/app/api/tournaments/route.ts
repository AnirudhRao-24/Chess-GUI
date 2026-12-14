import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, TournamentRecord } from "@/lib/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  sanitizeGuestParticipantKey,
  sanitizeText,
} from "@/lib/security";

const ALLOWED_FORMATS = new Set<TournamentRecord["format"]>(["Bullet", "Blitz", "Rapid"]);
const ALLOWED_TYPES = new Set<TournamentRecord["type"]>([
  "Arena",
  "Swiss",
  "Daily Knockout",
]);
const ALLOWED_GAME_TYPES = new Set(["Standard", "Chess960"]);

function clampInt(val: unknown, min: number, max: number): number | null {
  if (typeof val !== "number" || !Number.isFinite(val)) return null;
  const n = Math.floor(val);
  if (n < min || n > max) return Math.min(max, Math.max(min, n));
  return n;
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  const { searchParams } = new URL(req.url);
  const participantKey = user
    ? `u-${user.id}`
    : sanitizeGuestParticipantKey(searchParams.get("participantKey"));

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT t.*,
        (SELECT COUNT(*) FROM tournament_entries te WHERE te.tournament_id = t.id) AS players_count,
        EXISTS(
          SELECT 1 FROM tournament_entries te
          WHERE te.tournament_id = t.id AND te.participant_key = ?
        ) AS joined
       FROM tournaments t
       ORDER BY t.id DESC
       LIMIT 100`
    )
    .all(participantKey) as unknown as Array<
    Omit<TournamentRecord, "joined"> & { joined: number }
  >;

  return NextResponse.json({
    tournaments: rows.map((r) => ({ ...r, joined: Boolean(r.joined) })),
  });
}

export async function POST(req: Request) {
  const rl = checkRateLimit("tournaments-create", getClientIp(req), 10, 5 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const user = await getCurrentUser();
    const body = (await req.json()) as {
      title?: string;
      description?: string;
      tc?: string;
      format?: string;
      type?: string;
      gameType?: string;
      gameTime?: string;
      duration?: string;
      rated?: boolean;
      pairingLogic?: string;
      rounds?: number | null;
      daysPerMove?: number | null;
      groupSize?: number | null;
      minRating?: number | null;
      maxRating?: number | null;
      maxPlayers?: number | null;
      setupType?: string;
      startAt?: string | null;
      participantKey?: string;
    };

    const rawGameType = sanitizeText(body.gameType || "Standard", 20);
    const gameType = ALLOWED_GAME_TYPES.has(rawGameType) ? rawGameType : "Standard";
    const format: TournamentRecord["format"] = ALLOWED_FORMATS.has(
      body.format as TournamentRecord["format"]
    )
      ? (body.format as TournamentRecord["format"])
      : "Blitz";
    const type: TournamentRecord["type"] = ALLOWED_TYPES.has(
      body.type as TournamentRecord["type"]
    )
      ? (body.type as TournamentRecord["type"])
      : "Arena";

    const rounds =
      type === "Swiss" ? clampInt(body.rounds ?? 5, 2, 20) : clampInt(body.rounds, 1, 20);
    const daysPerMove =
      type === "Daily Knockout"
        ? clampInt(body.daysPerMove ?? 3, 1, 14)
        : clampInt(body.daysPerMove, 1, 14);
    const groupSize =
      type === "Daily Knockout"
        ? clampInt(body.groupSize ?? 5, 2, 20)
        : clampInt(body.groupSize, 2, 20);

    const gameTime =
      sanitizeText(
        body.gameTime || (type === "Daily Knockout" ? `${daysPerMove || 3} days` : "5 min"),
        24
      ) || "5 min";
    const title =
      sanitizeText(
        body.title || `${gameTime} ${gameType !== "Standard" ? gameType : format} ${type}`,
        80
      ) || `${format} ${type}`;
    const tc =
      sanitizeText(
        body.tc ||
          (format === "Bullet"
            ? "1+0"
            : format === "Blitz"
              ? "3+2"
              : type === "Daily Knockout"
                ? `${daysPerMove || 3}d`
                : "10+0"),
        20
      ) || "3+2";
    const duration =
      sanitizeText(
        body.duration ||
          (type === "Swiss"
            ? `${rounds || 5} Rounds`
            : type === "Daily Knockout"
              ? "Daily"
              : "1 hr"),
        30
      ) || "1 hr";

    const minRating =
      typeof body.minRating === "number" && body.minRating > 0
        ? clampInt(body.minRating, 100, 3500)
        : null;
    const maxRating =
      typeof body.maxRating === "number" && body.maxRating > 0
        ? clampInt(body.maxRating, 100, 3500)
        : null;
    const maxPlayers =
      typeof body.maxPlayers === "number" && body.maxPlayers > 0
        ? clampInt(body.maxPlayers, 2, 500)
        : null;

    const pairingLogic = sanitizeText(body.pairingLogic || "Rating-based", 32) || "Rating-based";
    const setupType = sanitizeText(body.setupType || "Standard", 32) || "Standard";
    const startDateParsed = body.startAt ? new Date(body.startAt) : new Date();
    const startAt = Number.isNaN(startDateParsed.getTime())
      ? new Date().toISOString()
      : startDateParsed.toISOString();

    const db = getDb();
    const creatorName = sanitizeText(user?.display_name || "Guest", 40) || "Guest";
    const insert = db
      .prepare(
        `INSERT INTO tournaments (
          title, description, tc, format, type, game_type, game_time, duration,
          rated, pairing_logic, rounds, days_per_move, group_size,
          min_rating, max_rating, max_players, setup_type, start_at,
          status, created_by_user_id, created_by_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?)`
      )
      .run(
        title,
        sanitizeText(body.description || "", 400, true),
        tc,
        format,
        type,
        gameType,
        gameTime,
        duration,
        body.rated === false ? 0 : 1,
        pairingLogic,
        rounds,
        daysPerMove,
        groupSize,
        minRating,
        maxRating,
        maxPlayers,
        setupType,
        startAt,
        user?.id ?? null,
        creatorName
      );

    const tournamentId = Number(insert.lastInsertRowid);
    const pKey = user ? `u-${user.id}` : sanitizeGuestParticipantKey(body.participantKey);
    db.prepare(
      `INSERT OR IGNORE INTO tournament_entries (tournament_id, participant_key, participant_name, rating)
       VALUES (?, ?, ?, ?)`
    ).run(tournamentId, pKey, creatorName, user?.rapid_rating ?? 300);

    const created = db
      .prepare(
        `SELECT t.*,
          (SELECT COUNT(*) FROM tournament_entries te WHERE te.tournament_id = t.id) AS players_count,
          1 AS joined
         FROM tournaments t WHERE t.id = ?`
      )
      .get(tournamentId) as unknown as Omit<TournamentRecord, "joined"> & {
      joined: number;
    };

    return NextResponse.json(
      { tournament: { ...created, joined: true } },
      { status: 201 }
    );
  } catch (err) {
    console.error("Failed to create tournament:", err);
    return NextResponse.json(
      { error: "Unable to create tournament." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const rl = checkRateLimit("tournaments-join", getClientIp(req), 40, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const user = await getCurrentUser();
    const body = (await req.json()) as {
      tournamentId?: number;
      action?: "join" | "leave";
      participantKey?: string;
    };

    const tournamentId = Number(body.tournamentId);
    if (!Number.isInteger(tournamentId) || tournamentId <= 0) {
      return NextResponse.json({ error: "Invalid tournament ID." }, { status: 400 });
    }

    const db = getDb();
    const tournament = db
      .prepare("SELECT * FROM tournaments WHERE id = ?")
      .get(tournamentId) as unknown as TournamentRecord | undefined;

    if (!tournament) {
      return NextResponse.json({ error: "Tournament not found." }, { status: 404 });
    }

    const pKey = user ? `u-${user.id}` : sanitizeGuestParticipantKey(body.participantKey);
    const pName = sanitizeText(user?.display_name || "Guest", 40) || "Guest";
    const playerRating =
      tournament.format === "Bullet"
        ? (user?.bullet_rating ?? 300)
        : tournament.format === "Blitz"
          ? (user?.blitz_rating ?? 300)
          : (user?.rapid_rating ?? 300);

    if (body.action === "leave") {
      db.prepare(
        `DELETE FROM tournament_entries WHERE tournament_id = ? AND participant_key = ?`
      ).run(tournamentId, pKey);
    } else {
      if (tournament.min_rating && playerRating < tournament.min_rating) {
        return NextResponse.json(
          { error: `Minimum rating required is ${tournament.min_rating}.` },
          { status: 403 }
        );
      }
      if (tournament.max_rating && playerRating > tournament.max_rating) {
        return NextResponse.json(
          { error: `Maximum allowed rating is ${tournament.max_rating}.` },
          { status: 403 }
        );
      }
      if (tournament.max_players) {
        const cntRow = db
          .prepare("SELECT COUNT(*) AS cnt FROM tournament_entries WHERE tournament_id = ?")
          .get(tournamentId) as { cnt: number };
        if (cntRow.cnt >= tournament.max_players) {
          return NextResponse.json(
            { error: "Tournament is full." },
            { status: 409 }
          );
        }
      }

      db.prepare(
        `INSERT OR IGNORE INTO tournament_entries (tournament_id, participant_key, participant_name, rating)
         VALUES (?, ?, ?, ?)`
      ).run(tournamentId, pKey, pName, playerRating);
    }

    const updated = db
      .prepare(
        `SELECT t.*,
          (SELECT COUNT(*) FROM tournament_entries te WHERE te.tournament_id = t.id) AS players_count,
          EXISTS(
            SELECT 1 FROM tournament_entries te
            WHERE te.tournament_id = t.id AND te.participant_key = ?
          ) AS joined
         FROM tournaments t WHERE t.id = ?`
      )
      .get(pKey, tournamentId) as unknown as
      | (Omit<TournamentRecord, "joined"> & { joined: number })
      | undefined;

    return NextResponse.json({
      tournament: { ...updated, joined: Boolean(updated?.joined) },
    });
  } catch (err) {
    console.error("Failed to update tournament membership:", err);
    return NextResponse.json(
      { error: "Unable to update tournament entry." },
      { status: 500 }
    );
  }
}

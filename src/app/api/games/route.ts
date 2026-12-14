import { NextResponse } from "next/server";
import { Chess } from "chess.js";
import { getCurrentUser, SELF_USER_COLUMNS } from "@/lib/auth";
import { BOTS } from "@/lib/bots";
import {
  computeEloDelta,
  GameRecord,
  getDb,
  ratingColumnForTimeControl,
  UserRecord,
} from "@/lib/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  sanitizeGuestParticipantKey,
  sanitizeText,
  validateFenSafe,
} from "@/lib/security";

const ALLOWED_CLIENT_MODES = new Set(["bot", "local", "coach"]);
const ALLOWED_RESULTS = new Set(["1-0", "0-1", "1/2-1/2"]);

export async function GET(req: Request) {
  const currentUser = await getCurrentUser();
  const { searchParams } = new URL(req.url);
  const userIdParam = searchParams.get("userId");
  const mineParam = searchParams.get("mine");
  const guestOnly = searchParams.get("guestOnly") === "1";
  const participantKey = currentUser
    ? `u-${currentUser.id}`
    : sanitizeGuestParticipantKey(searchParams.get("participantKey"));
  const rawLimit = Number(searchParams.get("limit") || 40);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
    : 40;

  const db = getDb();
  const parsedUid = Number(userIdParam);
  const targetUid =
    userIdParam && Number.isInteger(parsedUid) && parsedUid > 0
      ? parsedUid
      : mineParam === "1" && currentUser
        ? currentUser.id
        : null;

  const baseSelect = `
    SELECT g.*,
      wu.country AS white_country,
      bu.country AS black_country,
      wu.avatar_url AS white_avatar_url,
      bu.avatar_url AS black_avatar_url,
      EXISTS(
        SELECT 1 FROM game_favorites gf
        WHERE gf.game_id = g.id AND gf.participant_key = ?
      ) AS is_favorite
    FROM games g
    LEFT JOIN users wu ON wu.id = g.white_user_id
    LEFT JOIN users bu ON bu.id = g.black_user_id
  `;

  type RawGameRow = Omit<GameRecord, "is_favorite"> & { is_favorite: number };
  const rows = (
    targetUid !== null
      ? db
          .prepare(
            `${baseSelect}
             WHERE g.white_user_id = ? OR g.black_user_id = ?
             ORDER BY g.id DESC LIMIT ?`
          )
          .all(participantKey, targetUid, targetUid, limit)
      : guestOnly
        ? db
            .prepare(
              `${baseSelect}
               WHERE g.white_user_id IS NULL AND g.black_user_id IS NULL
               ORDER BY g.id DESC LIMIT ?`
            )
            .all(participantKey, limit)
        : db
            .prepare(`${baseSelect} ORDER BY g.id DESC LIMIT ?`)
            .all(participantKey, limit)
  ) as unknown as RawGameRow[];

  return NextResponse.json({
    games: rows.map((r) => ({ ...r, is_favorite: Boolean(r.is_favorite) })),
  });
}

export async function PATCH(req: Request) {
  const rl = checkRateLimit("games-fav", getClientIp(req), 60, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const currentUser = await getCurrentUser();
    const body = (await req.json()) as {
      gameId?: number;
      favorite?: boolean;
      participantKey?: string;
    };
    const gameId = Number(body.gameId);
    if (!Number.isInteger(gameId) || gameId <= 0) {
      return NextResponse.json({ error: "Invalid gameId." }, { status: 400 });
    }

    const db = getDb();
    const existingGame = db
      .prepare("SELECT id, white_user_id, black_user_id FROM games WHERE id = ?")
      .get(gameId) as
      | { id: number; white_user_id: number | null; black_user_id: number | null }
      | undefined;

    if (!existingGame) {
      return NextResponse.json({ error: "Game not found." }, { status: 404 });
    }

    if (
      !currentUser &&
      (existingGame.white_user_id !== null || existingGame.black_user_id !== null)
    ) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const participantKey = currentUser
      ? `u-${currentUser.id}`
      : sanitizeGuestParticipantKey(body.participantKey);

    if (body.favorite) {
      db.prepare(
        `INSERT OR IGNORE INTO game_favorites (game_id, participant_key) VALUES (?, ?)`
      ).run(gameId, participantKey);
    } else {
      db.prepare(
        `DELETE FROM game_favorites WHERE game_id = ? AND participant_key = ?`
      ).run(gameId, participantKey);
    }
    return NextResponse.json({ gameId, is_favorite: Boolean(body.favorite) });
  } catch (err) {
    console.error("Toggle favorite error:", err);
    return NextResponse.json(
      { error: "Failed to update favorite." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const rl = checkRateLimit("games-create", getClientIp(req), 30, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  try {
    const currentUser = await getCurrentUser();
    const body = (await req.json()) as {
      whiteName?: string;
      blackName?: string;
      whiteRating?: number;
      blackRating?: number;
      mode?: string;
      timeControl?: string;
      result?: string;
      termination?: string;
      pgn?: string;
      finalFen?: string;
      movesCount?: number;
      accuracyWhite?: number | null;
      accuracyBlack?: number | null;
      openingName?: string | null;
      humanColor?: "w" | "b";
      rated?: boolean;
    };

    const mode = typeof body.mode === "string" ? body.mode.trim() : "local";
    if (!ALLOWED_CLIENT_MODES.has(mode)) {
      return NextResponse.json(
        { error: "Unsupported game mode for client submission." },
        { status: 400 }
      );
    }

    const result = typeof body.result === "string" ? body.result.trim() : "";
    if (!ALLOWED_RESULTS.has(result)) {
      return NextResponse.json(
        { error: "Invalid game result." },
        { status: 400 }
      );
    }

    if (typeof body.pgn !== "string" || !body.pgn.trim() || body.pgn.length > 32_768) {
      return NextResponse.json(
        { error: "Missing or oversized PGN payload." },
        { status: 400 }
      );
    }

    const fenCheck = validateFenSafe(body.finalFen);
    if (!fenCheck.ok) {
      return NextResponse.json(
        { error: "Invalid final FEN." },
        { status: 400 }
      );
    }

    let derivedMovesCount = Number.isFinite(body.movesCount)
      ? Math.max(0, Math.min(500, Math.floor(Number(body.movesCount))))
      : 0;
    try {
      const pgnChess = new Chess();
      pgnChess.loadPgn(body.pgn);
      derivedMovesCount = pgnChess.history().length;
    } catch {
      return NextResponse.json(
        { error: "Invalid PGN format." },
        { status: 400 }
      );
    }

    const db = getDb();
    const timeControl = sanitizeText(body.timeControl || "10+0", 20) || "10+0";
    const ratingCol = ratingColumnForTimeControl(timeControl);

    const whiteName = sanitizeText(body.whiteName || "White", 40) || "White";
    const blackName = sanitizeText(body.blackName || "Black", 40) || "Black";

    const clampRating = (r: unknown, fallback = 1200) =>
      typeof r === "number" && Number.isFinite(r)
        ? Math.max(100, Math.min(3500, Math.round(r)))
        : fallback;

    let whiteUserId: number | null = null;
    let blackUserId: number | null = null;
    let whiteRating = clampRating(body.whiteRating, 300);
    let blackRating = clampRating(body.blackRating, 300);

    if (mode === "bot") {
      const isHumanBlack = body.humanColor === "b";
      const botName = isHumanBlack ? whiteName : blackName;
      const officialBot = BOTS.find((b) => b.name === botName);
      if (isHumanBlack) {
        whiteRating = officialBot ? officialBot.rating : clampRating(body.whiteRating, 800);
        if (currentUser) {
          blackUserId = currentUser.id;
          blackRating = currentUser[ratingCol];
        }
      } else {
        blackRating = officialBot ? officialBot.rating : clampRating(body.blackRating, 800);
        if (currentUser) {
          whiteUserId = currentUser.id;
          whiteRating = currentUser[ratingCol];
        }
      }
    } else if (mode === "coach" && currentUser) {
      if (body.humanColor === "b") {
        blackUserId = currentUser.id;
        blackRating = currentUser[ratingCol];
      } else {
        whiteUserId = currentUser.id;
        whiteRating = currentUser[ratingCol];
      }
    }

    const clampAcc = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v)
        ? Math.max(0, Math.min(100, Number(v.toFixed(1))))
        : null;

    const termination = sanitizeText(body.termination || "normal", 40) || "normal";
    const openingName = body.openingName ? sanitizeText(body.openingName, 120) : null;

    const insertRes = db
      .prepare(
        `INSERT INTO games (
          white_user_id, black_user_id, white_name, black_name,
          white_rating, black_rating, mode, time_control, result, termination,
          pgn, final_fen, moves_count, accuracy_white, accuracy_black, opening_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        whiteUserId,
        blackUserId,
        whiteName,
        blackName,
        whiteRating,
        blackRating,
        mode,
        timeControl,
        result,
        termination,
        body.pgn.trim(),
        fenCheck.fen,
        derivedMovesCount,
        clampAcc(body.accuracyWhite),
        clampAcc(body.accuracyBlack),
        openingName
      );

    const gameId = Number(insertRes.lastInsertRowid);
    const game = db
      .prepare("SELECT * FROM games WHERE id = ?")
      .get(gameId) as unknown as GameRecord;

    let ratingDelta = 0;
    let updatedUser: UserRecord | null = currentUser;

    // Update stats and Elo strictly for logged-in user playing completed bot games
    if (
      currentUser &&
      body.rated !== false &&
      mode === "bot" &&
      derivedMovesCount >= 2
    ) {
      const isWhite = whiteUserId === currentUser.id;
      const isBlack = blackUserId === currentUser.id;
      if (isWhite || isBlack) {
        const score: 1 | 0.5 | 0 =
          result === "1/2-1/2"
            ? 0.5
            : (isWhite && result === "1-0") ||
                (isBlack && result === "0-1")
              ? 1
              : 0;

        const playerRating = currentUser[ratingCol];
        const oppRating = isWhite ? blackRating : whiteRating;
        ratingDelta = computeEloDelta(playerRating, oppRating, score, 16);
        const newRating = Math.max(100, playerRating + ratingDelta);

        const winInc = score === 1 ? 1 : 0;
        const lossInc = score === 0 ? 1 : 0;
        const drawInc = score === 0.5 ? 1 : 0;

        db.prepare(
          `UPDATE users SET
            ${ratingCol} = ?,
            games_played = games_played + 1,
            wins = wins + ?,
            losses = losses + ?,
            draws = draws + ?
           WHERE id = ?`
        ).run(newRating, winInc, lossInc, drawInc, currentUser.id);

        if (isWhite) {
          db.prepare(`UPDATE games SET white_rating_after = ? WHERE id = ?`).run(
            newRating,
            gameId
          );
        } else {
          db.prepare(`UPDATE games SET black_rating_after = ? WHERE id = ?`).run(
            newRating,
            gameId
          );
        }

        updatedUser = db
          .prepare(`SELECT ${SELF_USER_COLUMNS} FROM users WHERE id = ?`)
          .get(currentUser.id) as unknown as UserRecord;
      }
    }

    return NextResponse.json(
      { game, ratingDelta, user: updatedUser },
      { status: 201 }
    );
  } catch (err) {
    console.error("Save game error:", err);
    return NextResponse.json(
      { error: "Failed to save game." },
      { status: 500 }
    );
  }
}

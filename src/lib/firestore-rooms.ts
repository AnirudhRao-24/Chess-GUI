import { Chess, Color, PieceSymbol } from "chess.js";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { getFirebaseDb, isFirebaseConfigured } from "@/lib/firebase";
import { detectOpening } from "@/lib/openings";
import { sanitizeText } from "@/lib/security";
import type { LobbyActiveRoom, LobbyState } from "@/components/PlayOnlinePanel";
import {
  computeEloDelta,
  ratingColumnForTimeControl,
  UserRecord,
} from "@/types/models";
import { increment } from "firebase/firestore";

const TIME_CONTROLS: Record<string, { baseMs: number; incMs: number }> = {
  "1+0": { baseMs: 60_000, incMs: 0 },
  "1+1": { baseMs: 60_000, incMs: 1_000 },
  "2+1": { baseMs: 120_000, incMs: 1_000 },
  "3+0": { baseMs: 180_000, incMs: 0 },
  "3+2": { baseMs: 180_000, incMs: 2_000 },
  "5+0": { baseMs: 300_000, incMs: 0 },
  "10+0": { baseMs: 600_000, incMs: 0 },
  "10+5": { baseMs: 600_000, incMs: 5_000 },
  "15+10": { baseMs: 900_000, incMs: 10_000 },
  "30+0": { baseMs: 1_800_000, incMs: 0 },
  "45+45": { baseMs: 2_700_000, incMs: 45_000 },
  "1d": { baseMs: 86_400_000, incMs: 0 },
  "2d": { baseMs: 172_800_000, incMs: 0 },
  "3d": { baseMs: 259_200_000, incMs: 0 },
  "7d": { baseMs: 604_800_000, incMs: 0 },
  "14d": { baseMs: 1_209_600_000, incMs: 0 },
};

export interface RoomSeat {
  uid: string | null;
  playerKey: string;
  name: string;
  rating: number;
  remainingMs: number;
  connected: boolean;
}

export interface OnlineRoomDoc {
  code: string;
  timeControl: string;
  variant: "standard" | "chess960";
  baseMs: number;
  incMs: number;
  status: "waiting" | "active" | "finished";
  fen: string;
  pgn: string;
  turn: Color;
  inCheck: boolean;
  lastMove: { from: string; to: string } | null;
  moves: string[];
  white: RoomSeat | null;
  black: RoomSeat | null;
  drawOfferFrom: Color | null;
  rematchVotes: string[];
  result: "1-0" | "0-1" | "1/2-1/2" | null;
  termination: string | null;
  savedGameId?: string | null;
  eloAppliedFor?: string[];
  clockStarted: boolean;
  lastMoveAt: number | null;
  chat: Array<{ id: string; sender: string; text: string; ts: number }>;
  createdAtMs: number;
  updatedAtMs: number;
}

function generateChess960Fen(): string {
  const rank = new Array(8).fill("");
  const even = [0, 2, 4, 6];
  const odd = [1, 3, 5, 7];
  rank[even[Math.floor(Math.random() * even.length)]] = "B";
  rank[odd[Math.floor(Math.random() * odd.length)]] = "B";
  const emptyAfterB = rank.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
  rank[emptyAfterB[Math.floor(Math.random() * emptyAfterB.length)]] = "Q";
  const emptyAfterQ = rank.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
  rank[emptyAfterQ[Math.floor(Math.random() * emptyAfterQ.length)]] = "N";
  const emptyForN2 = rank.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
  rank[emptyForN2[Math.floor(Math.random() * emptyForN2.length)]] = "N";
  const rem = rank.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
  rank[rem[0]] = "R";
  rank[rem[1]] = "K";
  rank[rem[2]] = "R";
  const wRow = rank.join("");
  return `${wRow.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${wRow} w - - 0 1`;
}

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function getClientPlayerKey(user: UserRecord | null): string {
  if (user) return `u:${user.id}`;
  if (typeof window === "undefined") return "g:ssr";
  const storageKey = "chessclone_online_guest_id";
  let existing = window.localStorage.getItem(storageKey);
  if (!existing || !/^g:[a-z0-9]{6,16}$/.test(existing)) {
    existing = `g:${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(storageKey, existing);
  }
  return existing;
}

export function computeLiveClocks(room: OnlineRoomDoc): {
  whiteMs: number;
  blackMs: number;
} {
  let whiteMs = room.white?.remainingMs ?? room.baseMs;
  let blackMs = room.black?.remainingMs ?? room.baseMs;
  if (room.status === "active" && room.clockStarted && room.lastMoveAt) {
    const elapsed = Math.max(0, Date.now() - room.lastMoveAt);
    if (room.turn === "w") whiteMs = Math.max(0, whiteMs - elapsed);
    else blackMs = Math.max(0, blackMs - elapsed);
  }
  return { whiteMs, blackMs };
}

export function subscribeLobby(onUpdate: (lobby: LobbyState) => void): () => void {
  if (!isFirebaseConfigured()) {
    onUpdate({ playingCount: 0, gamesToday: 0, activeRooms: [] });
    return () => {};
  }

  const db = getFirebaseDb();
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  const q = query(
    collection(db, "rooms"),
    where("status", "in", ["waiting", "active"]),
    limit(25)
  );

  return onSnapshot(
    q,
    (snaps) => {
      const activeRooms: LobbyActiveRoom[] = [];
      let players = 0;
      for (const d of snaps.docs) {
        const r = d.data() as OnlineRoomDoc;
        if ((r.updatedAtMs || 0) < cutoff) continue;
        if (r.white) players++;
        if (r.black) players++;
        activeRooms.push({
          code: r.code,
          status: r.status === "active" ? "active" : "waiting",
          timeControl: r.timeControl,
          variant: r.variant || "standard",
          whiteName: r.white?.name || "Open Seat",
          whiteRating: r.white?.rating ?? null,
          blackName: r.black?.name || "Open Seat",
          blackRating: r.black?.rating ?? null,
          movesCount: Array.isArray(r.moves) ? r.moves.length : 0,
          fen: r.fen,
        });
      }
      onUpdate({
        playingCount: Math.max(1, players),
        gamesToday: activeRooms.length,
        activeRooms,
      });
    },
    () => {
      onUpdate({ playingCount: 0, gamesToday: 0, activeRooms: [] });
    }
  );
}

export function subscribeRoom(
  code: string,
  onRoom: (room: OnlineRoomDoc | null) => void
): () => void {
  if (!isFirebaseConfigured() || !code) {
    onRoom(null);
    return () => {};
  }
  const db = getFirebaseDb();
  return onSnapshot(
    doc(db, "rooms", code.toUpperCase()),
    (snap) => {
      if (!snap.exists()) {
        onRoom(null);
        return;
      }
      onRoom(snap.data() as OnlineRoomDoc);
    },
    () => onRoom(null)
  );
}

export async function createOnlineRoom(params: {
  timeControl: string;
  preferredColor: "w" | "b" | "random";
  variant: "standard" | "chess960";
  user: UserRecord | null;
}): Promise<{ code: string; color: "w" | "b" }> {
  const db = getFirebaseDb();
  const tc = TIME_CONTROLS[params.timeControl] ? params.timeControl : "10+0";
  const { baseMs, incMs } = TIME_CONTROLS[tc];
  const variant = params.variant === "chess960" ? "chess960" : "standard";
  const chess = variant === "chess960" ? new Chess(generateChess960Fen()) : new Chess();

  let code = generateRoomCode();
  for (let i = 0; i < 6; i++) {
    const existing = await getDoc(doc(db, "rooms", code));
    if (!existing.exists()) break;
    code = generateRoomCode();
  }

  let assignWhite = true;
  if (params.preferredColor === "b") assignWhite = false;
  else if (params.preferredColor === "random") assignWhite = Math.random() < 0.5;

  const ratingCol = ratingColumnForTimeControl(tc);
  const playerSeat: RoomSeat = {
    uid: params.user?.id ?? null,
    playerKey: getClientPlayerKey(params.user),
    name: sanitizeText(params.user?.display_name || "Host", 30) || "Host",
    rating: params.user ? params.user[ratingCol] : 300,
    remainingMs: baseMs,
    connected: true,
  };

  const now = Date.now();
  const roomDoc: OnlineRoomDoc = {
    code,
    timeControl: tc,
    variant,
    baseMs,
    incMs,
    status: "waiting",
    fen: chess.fen(),
    pgn: chess.pgn() || "*",
    turn: chess.turn(),
    inCheck: chess.inCheck(),
    lastMove: null,
    moves: [],
    white: assignWhite ? playerSeat : null,
    black: assignWhite ? null : playerSeat,
    drawOfferFrom: null,
    rematchVotes: [],
    result: null,
    termination: null,
    savedGameId: null,
    eloAppliedFor: [],
    clockStarted: false,
    lastMoveAt: null,
    chat: [
      {
        id: `sys-${now}`,
        sender: "System",
        text: `Room ${code} created (${tc}${variant === "chess960" ? " Chess960" : ""}). Waiting for opponent...`,
        ts: now,
      },
    ],
    createdAtMs: now,
    updatedAtMs: now,
  };

  await setDoc(doc(db, "rooms", code), roomDoc);
  return { code, color: assignWhite ? "w" : "b" };
}

export async function joinOnlineRoom(
  rawCode: string,
  user: UserRecord | null
): Promise<{ ok: true; code: string; color: "w" | "b" | "spectator" } | { ok: false; error: string }> {
  const code = sanitizeText(rawCode, 10).toUpperCase();
  if (!code) return { ok: false, error: "Invalid room code." };
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code);
  const myKey = getClientPlayerKey(user);

  try {
    const color = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error(`Room "${code}" not found.`);
      }
      const room = snap.data() as OnlineRoomDoc;
      if (room.white?.playerKey === myKey) return "w" as const;
      if (room.black?.playerKey === myKey) return "b" as const;
      if (room.status === "finished") {
        throw new Error("This game has already finished.");
      }

      const ratingCol = ratingColumnForTimeControl(room.timeControl);
      const joinSeat: RoomSeat = {
        uid: user?.id ?? null,
        playerKey: myKey,
        name: sanitizeText(user?.display_name || "Challenger", 30) || "Challenger",
        rating: user ? user[ratingCol] : 300,
        remainingMs: room.baseMs,
        connected: true,
      };

      let assigned: "w" | "b" | "spectator" = "spectator";
      const updates: Partial<OnlineRoomDoc> = { updatedAtMs: Date.now() };
      if (!room.white) {
        assigned = "w";
        updates.white = joinSeat;
      } else if (!room.black) {
        assigned = "b";
        updates.black = joinSeat;
      }

      const nextWhite = updates.white ?? room.white;
      const nextBlack = updates.black ?? room.black;
      if (nextWhite && nextBlack && room.status === "waiting") {
        updates.status = "active";
        updates.chat = [
          ...(room.chat || []).slice(-38),
          {
            id: `sys-${Date.now()}`,
            sender: "System",
            text: `${nextWhite.name} vs ${nextBlack.name} — Game started!`,
            ts: Date.now(),
          },
        ];
      }

      tx.update(roomRef, updates);
      return assigned;
    });

    return { ok: true, code, color };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not join room.",
    };
  }
}

export async function findOrCreateQuickMatch(params: {
  timeControl: string;
  variant: "standard" | "chess960";
  user: UserRecord | null;
}): Promise<{ code: string; color: "w" | "b"; waiting: boolean }> {
  const db = getFirebaseDb();
  const tc = TIME_CONTROLS[params.timeControl] ? params.timeControl : "10+0";
  const variant = params.variant === "chess960" ? "chess960" : "standard";
  const myKey = getClientPlayerKey(params.user);
  const cutoff = Date.now() - 10 * 60 * 1000;

  const q = query(
    collection(db, "rooms"),
    where("status", "==", "waiting"),
    limit(15)
  );
  const snaps = await getDocs(q);
  for (const d of snaps.docs) {
    const r = d.data() as OnlineRoomDoc;
    if (r.timeControl !== tc || r.variant !== variant) continue;
    if ((r.updatedAtMs || 0) < cutoff) continue;
    if (r.white?.playerKey === myKey || r.black?.playerKey === myKey) {
      const color = r.white?.playerKey === myKey ? "w" : "b";
      return { code: r.code, color, waiting: true };
    }
    const joined = await joinOnlineRoom(r.code, params.user);
    if (joined.ok && (joined.color === "w" || joined.color === "b")) {
      return { code: joined.code, color: joined.color, waiting: false };
    }
  }

  const created = await createOnlineRoom({
    timeControl: tc,
    preferredColor: "random",
    variant,
    user: params.user,
  });
  return { code: created.code, color: created.color, waiting: true };
}

async function persistFinishedRoomGame(
  room: OnlineRoomDoc,
  result: "1-0" | "0-1" | "1/2-1/2",
  termination: string
): Promise<string | null> {
  if (!isFirebaseConfigured()) return null;
  try {
    const db = getFirebaseDb();
    const opening = detectOpening(room.moves || []);
    const participants = [room.white?.uid, room.black?.uid].filter(
      (x): x is string => Boolean(x)
    );
    const ref = await addDoc(collection(db, "games"), {
      white_user_id: room.white?.uid ?? null,
      black_user_id: room.black?.uid ?? null,
      participants,
      white_name: room.white?.name || "White",
      black_name: room.black?.name || "Black",
      white_rating: room.white?.rating || 300,
      black_rating: room.black?.rating || 300,
      mode: "online",
      time_control: room.timeControl,
      result,
      termination,
      pgn: room.pgn || "*",
      final_fen: room.fen,
      moves_count: room.moves?.length || 0,
      accuracy_white: null,
      accuracy_black: null,
      opening_name: opening.name,
      created_at: new Date().toISOString(),
    });
    return ref.id;
  } catch {
    return null;
  }
}

export async function applyMyOnlineEloIfNeeded(
  room: OnlineRoomDoc,
  user: UserRecord | null
): Promise<void> {
  if (!user || room.status !== "finished" || !room.result || !room.savedGameId) return;
  if ((room.moves?.length || 0) < 2) return;
  if (room.eloAppliedFor?.includes(user.id)) return;

  const isWhite = room.white?.uid === user.id;
  const isBlack = room.black?.uid === user.id;
  if (!isWhite && !isBlack) return;

  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", room.code);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const latest = snap.data() as OnlineRoomDoc;
      if (latest.eloAppliedFor?.includes(user.id)) return;

      const ratingCol = ratingColumnForTimeControl(latest.timeControl);
      const myRating = user[ratingCol];
      const oppRating = isWhite
        ? (latest.black?.rating ?? 300)
        : (latest.white?.rating ?? 300);
      const score: 1 | 0.5 | 0 =
        latest.result === "1/2-1/2"
          ? 0.5
          : (isWhite && latest.result === "1-0") || (!isWhite && latest.result === "0-1")
            ? 1
            : 0;

      const delta = computeEloDelta(myRating, oppRating, score, 24);
      const newRating = Math.max(100, myRating + delta);

      tx.update(doc(db, "users", user.id), {
        [ratingCol]: newRating,
        games_played: increment(1),
        wins: increment(score === 1 ? 1 : 0),
        losses: increment(score === 0 ? 1 : 0),
        draws: increment(score === 0.5 ? 1 : 0),
      });

      tx.update(roomRef, {
        eloAppliedFor: [...(latest.eloAppliedFor || []), user.id],
      });

      if (latest.savedGameId) {
        tx.update(doc(db, "games", latest.savedGameId), {
          [isWhite ? "white_rating_after" : "black_rating_after"]: newRating,
        });
      }
    });
  } catch {
    // ignore duplicate/offline conflicts
  }
}

export async function makeOnlineMove(params: {
  code: string;
  myColor: Color;
  from: string;
  to: string;
  promotion?: PieceSymbol;
}): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", params.code);

  try {
    let finishedPayload: {
      room: OnlineRoomDoc;
      result: "1-0" | "0-1" | "1/2-1/2";
      termination: string;
    } | null = null;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error("Room not found");
      const room = snap.data() as OnlineRoomDoc;
      if (room.status !== "active") throw new Error("Game is not active");
      if (room.turn !== params.myColor) throw new Error("Not your turn");

      const now = Date.now();
      const { whiteMs, blackMs } = computeLiveClocks(room);
      const activeRemaining = params.myColor === "w" ? whiteMs : blackMs;

      if (room.clockStarted && activeRemaining <= 0) {
        const result = params.myColor === "w" ? "0-1" : "1-0";
        const updatedRoom: OnlineRoomDoc = {
          ...room,
          status: "finished",
          result,
          termination: "timeout",
          drawOfferFrom: null,
          white: room.white ? { ...room.white, remainingMs: whiteMs } : null,
          black: room.black ? { ...room.black, remainingMs: blackMs } : null,
          updatedAtMs: now,
        };
        tx.update(roomRef, updatedRoom);
        finishedPayload = { room: updatedRoom, result, termination: "timeout" };
        return;
      }

      const chess = new Chess(room.fen);
      const moved = chess.move({
        from: params.from,
        to: params.to,
        promotion: params.promotion || "q",
      });
      if (!moved) throw new Error("Illegal move");

      let nextWhiteMs = whiteMs;
      let nextBlackMs = blackMs;
      if (room.clockStarted) {
        if (params.myColor === "w") nextWhiteMs += room.incMs;
        else nextBlackMs += room.incMs;
      }

      const nextMoves = [...(room.moves || []), moved.san];
      let status: OnlineRoomDoc["status"] = "active";
      let result: OnlineRoomDoc["result"] = null;
      let termination: string | null = null;

      if (chess.isCheckmate()) {
        status = "finished";
        result = params.myColor === "w" ? "1-0" : "0-1";
        termination = "checkmate";
      } else if (chess.isStalemate()) {
        status = "finished";
        result = "1/2-1/2";
        termination = "stalemate";
      } else if (chess.isDraw()) {
        status = "finished";
        result = "1/2-1/2";
        termination = "draw";
      }

      const updatedRoom: OnlineRoomDoc = {
        ...room,
        status,
        fen: chess.fen(),
        pgn: nextMoves.map((s, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${s}` : s)).join(" "),
        turn: chess.turn(),
        inCheck: chess.inCheck(),
        lastMove: { from: moved.from, to: moved.to },
        moves: nextMoves,
        clockStarted: true,
        lastMoveAt: now,
        drawOfferFrom: null,
        result,
        termination,
        white: room.white ? { ...room.white, remainingMs: nextWhiteMs } : null,
        black: room.black ? { ...room.black, remainingMs: nextBlackMs } : null,
        updatedAtMs: now,
      };

      tx.update(roomRef, updatedRoom);
      if (status === "finished" && result && termination) {
        finishedPayload = { room: updatedRoom, result, termination };
      }
    });

    if (finishedPayload) {
      const f = finishedPayload as {
        room: OnlineRoomDoc;
        result: "1-0" | "0-1" | "1/2-1/2";
        termination: string;
      };
      const gid = await persistFinishedRoomGame(f.room, f.result, f.termination);
      if (gid) {
        await updateDoc(roomRef, { savedGameId: gid }).catch(() => {});
      }
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Move failed",
    };
  }
}

export async function resignOnlineGame(code: string, myColor: Color): Promise<void> {
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code);
  let finished: OnlineRoomDoc | null = null;
  const result: "1-0" | "0-1" = myColor === "w" ? "0-1" : "1-0";

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    if (room.status !== "active") return;
    const { whiteMs, blackMs } = computeLiveClocks(room);
    finished = {
      ...room,
      status: "finished",
      result,
      termination: "resignation",
      drawOfferFrom: null,
      white: room.white ? { ...room.white, remainingMs: whiteMs } : null,
      black: room.black ? { ...room.black, remainingMs: blackMs } : null,
      updatedAtMs: Date.now(),
    };
    tx.update(roomRef, finished);
  });

  if (finished) {
    const gid = await persistFinishedRoomGame(finished, result, "resignation");
    if (gid) await updateDoc(roomRef, { savedGameId: gid }).catch(() => {});
  }
}

export async function offerOnlineDraw(code: string, myColor: Color): Promise<void> {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "rooms", code), {
    drawOfferFrom: myColor,
    updatedAtMs: Date.now(),
  }).catch(() => {});
}

export async function declineOnlineDraw(code: string): Promise<void> {
  const db = getFirebaseDb();
  await updateDoc(doc(db, "rooms", code), {
    drawOfferFrom: null,
    updatedAtMs: Date.now(),
  }).catch(() => {});
}

export async function acceptOnlineDraw(code: string, myColor: Color): Promise<void> {
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code);
  let finished: OnlineRoomDoc | null = null;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    if (
      room.status !== "active" ||
      !room.drawOfferFrom ||
      room.drawOfferFrom === myColor
    ) {
      return;
    }
    const { whiteMs, blackMs } = computeLiveClocks(room);
    finished = {
      ...room,
      status: "finished",
      result: "1/2-1/2",
      termination: "agreement",
      drawOfferFrom: null,
      white: room.white ? { ...room.white, remainingMs: whiteMs } : null,
      black: room.black ? { ...room.black, remainingMs: blackMs } : null,
      updatedAtMs: Date.now(),
    };
    tx.update(roomRef, finished);
  });

  if (finished) {
    const gid = await persistFinishedRoomGame(finished, "1/2-1/2", "agreement");
    if (gid) await updateDoc(roomRef, { savedGameId: gid }).catch(() => {});
  }
}

export async function voteOnlineRematch(code: string, myColor: Color): Promise<void> {
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    if (room.status !== "finished") return;

    const votes = Array.from(new Set([...(room.rematchVotes || []), myColor]));
    if (votes.includes("w") && votes.includes("b") && room.white && room.black) {
      const chess =
        room.variant === "chess960"
          ? new Chess(generateChess960Fen())
          : new Chess();
      const now = Date.now();
      tx.update(roomRef, {
        white: { ...room.black, remainingMs: room.baseMs },
        black: { ...room.white, remainingMs: room.baseMs },
        status: "active",
        fen: chess.fen(),
        pgn: "*",
        turn: chess.turn(),
        inCheck: false,
        lastMove: null,
        moves: [],
        clockStarted: false,
        lastMoveAt: null,
        drawOfferFrom: null,
        rematchVotes: [],
        result: null,
        termination: null,
        savedGameId: null,
        eloAppliedFor: [],
        chat: [
          ...(room.chat || []).slice(-38),
          {
            id: `sys-${now}`,
            sender: "System",
            text: "Rematch started with swapped colors!",
            ts: now,
          },
        ],
        updatedAtMs: now,
      });
    } else {
      tx.update(roomRef, { rematchVotes: votes, updatedAtMs: Date.now() });
    }
  });
}

export async function sendOnlineChat(
  code: string,
  sender: string,
  rawText: string
): Promise<void> {
  const text = sanitizeText(rawText, 200);
  if (!text) return;
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    const nextChat = [
      ...(room.chat || []).slice(-39),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: sanitizeText(sender, 30) || "Player",
        text,
        ts: Date.now(),
      },
    ];
    tx.update(roomRef, { chat: nextChat, updatedAtMs: Date.now() });
  });
}

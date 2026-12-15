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
import { getFirebaseDb, isFirebaseConfigured, waitForFirebaseAuthUser } from "@/lib/firebase";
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

const PUBLIC_APP_ORIGIN = "https://chess-b4386.web.app";
const GUEST_STORAGE_KEY = "chessclone_online_guest_id";

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/**
 * Extracts a 4-10 char alphanumeric room code from raw codes ("chk492", "ROOM CHK492")
 * or full invite URLs ("https://chess-b4386.web.app/play/online/?room=CHK492").
 */
export function extractRoomCode(rawInput: string): string {
  const trimmed = sanitizeText(rawInput, 260);
  if (!trimmed) return "";

  const urlMatch = trimmed.match(/[?&#]room=([A-Za-z0-9]{4,10})/i);
  if (urlMatch?.[1]) {
    return urlMatch[1].toUpperCase();
  }

  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const parsed = new URL(trimmed);
      const qRoom = parsed.searchParams.get("room");
      if (qRoom && /^[A-Za-z0-9]{4,10}$/.test(qRoom.trim())) {
        return qRoom.trim().toUpperCase();
      }
    }
  } catch {
    // ignore URL parse error and fall back to token scan
  }

  const normalized = trimmed.replace(/^room\s+/i, "").trim().toUpperCase();
  if (/^[A-Z0-9]{4,10}$/.test(normalized)) {
    return normalized;
  }

  const token = normalized.match(/\b([A-Z0-9]{4,10})\b/);
  return token?.[1] ?? "";
}

/**
 * Builds a shareable invite URL that works even when copied from APK (https://localhost)
 * or Desktop Electron (http://localhost:PORT) by falling back to the live public origin.
 */
export function getShareableOnlineRoomUrl(code: string): string {
  const cleanCode = extractRoomCode(code) || code.trim().toUpperCase();
  let origin = PUBLIC_APP_ORIGIN;
  if (typeof window !== "undefined") {
    const { protocol, hostname, origin: curOrigin } = window.location;
    const isLocalHost =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      hostname === "10.0.2.2" ||
      hostname.endsWith(".local");
    if ((protocol === "https:" || protocol === "http:") && !isLocalHost) {
      origin = curOrigin;
    }
  }
  return `${origin}/play/online/?room=${encodeURIComponent(cleanCode)}`;
}

function generateValidGuestId(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let suffix = "";
  for (let i = 0; i < 10; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `g:${suffix}`;
}

export function getStoredGuestPlayerKey(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const existing = window.localStorage.getItem(GUEST_STORAGE_KEY);
    return existing && /^g:[a-z0-9]{6,16}$/.test(existing) ? existing : null;
  } catch {
    return null;
  }
}

export function getClientPlayerKey(user: UserRecord | null): string {
  if (user) return `u:${user.id}`;
  if (typeof window === "undefined") return "g:ssrid1";
  try {
    let existing = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!existing || !/^g:[a-z0-9]{6,16}$/.test(existing)) {
      existing = generateValidGuestId();
      window.localStorage.setItem(GUEST_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return generateValidGuestId();
  }
}

function clampRoomRating(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 300;
  return Math.max(100, Math.min(3500, Math.round(raw)));
}

function nextRoomTimestamp(room: Pick<OnlineRoomDoc, "createdAtMs" | "updatedAtMs">): number {
  return Math.max(Date.now(), room.createdAtMs || 0, room.updatedAtMs || 0);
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
  const fbUser = await waitForFirebaseAuthUser();
  const authedUser =
    fbUser && params.user && fbUser.uid === params.user.id ? params.user : null;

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
  const playerKey = fbUser ? `u:${fbUser.uid}` : getClientPlayerKey(null);
  const displayName =
    authedUser?.display_name || fbUser?.displayName || fbUser?.email?.split("@")[0] || "Host";
  const playerSeat: RoomSeat = {
    uid: fbUser?.uid ?? null,
    playerKey,
    name: sanitizeText(displayName, 30) || "Host",
    rating: clampRoomRating(authedUser ? authedUser[ratingCol] : 300),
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
  const code = extractRoomCode(rawCode);
  if (!code) {
    return {
      ok: false,
      error: "Invalid room code or invite link. Enter the 6-character code or paste the invite link.",
    };
  }
  const fbUser = await waitForFirebaseAuthUser();
  const authedUser = fbUser && user && fbUser.uid === user.id ? user : null;
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code);
  const myKey = fbUser ? `u:${fbUser.uid}` : getClientPlayerKey(null);
  const storedGuestKey = getStoredGuestPlayerKey();

  try {
    const color = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error(`Room "${code}" not found. Check the code or ask your friend for a new invite.`);
      }
      const room = snap.data() as OnlineRoomDoc;
      if (
        room.white?.playerKey === myKey ||
        (fbUser && room.white?.uid === fbUser.uid) ||
        (!room.white?.uid && storedGuestKey && room.white?.playerKey === storedGuestKey)
      ) {
        return "w" as const;
      }
      if (
        room.black?.playerKey === myKey ||
        (fbUser && room.black?.uid === fbUser.uid) ||
        (!room.black?.uid && storedGuestKey && room.black?.playerKey === storedGuestKey)
      ) {
        return "b" as const;
      }
      if (room.status === "finished") {
        throw new Error("This game has already finished.");
      }
      if (room.white && room.black) {
        return "spectator" as const;
      }

      const ratingCol = ratingColumnForTimeControl(room.timeControl);
      const displayName =
        authedUser?.display_name || fbUser?.displayName || fbUser?.email?.split("@")[0] || "Challenger";
      const joinSeat: RoomSeat = {
        uid: fbUser?.uid ?? null,
        playerKey: myKey,
        name: sanitizeText(displayName, 30) || "Challenger",
        rating: clampRoomRating(authedUser ? authedUser[ratingCol] : 300),
        remainingMs: room.baseMs,
        connected: true,
      };

      const nextTs = nextRoomTimestamp(room);
      let assigned: "w" | "b" | "spectator" = "spectator";
      const updates: Partial<OnlineRoomDoc> = { updatedAtMs: nextTs };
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
            id: `sys-${nextTs}`,
            sender: "System",
            text: `${nextWhite.name} (White) vs ${nextBlack.name} (Black) — White moves first!`,
            ts: nextTs,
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
  const fbUser = await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const tc = TIME_CONTROLS[params.timeControl] ? params.timeControl : "10+0";
  const variant = params.variant === "chess960" ? "chess960" : "standard";
  const myKey = fbUser ? `u:${fbUser.uid}` : getClientPlayerKey(null);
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
): Promise<{ applied: boolean; delta: number | null; newRating: number | null }> {
  if (!user || room.status !== "finished" || !room.result || !room.savedGameId) {
    return { applied: false, delta: null, newRating: null };
  }
  if ((room.moves?.length || 0) < 2) {
    return { applied: false, delta: null, newRating: null };
  }
  if (room.eloAppliedFor?.includes(user.id)) {
    return { applied: false, delta: null, newRating: null };
  }

  const fbUser = await waitForFirebaseAuthUser();
  if (!fbUser || fbUser.uid !== user.id) {
    return { applied: false, delta: null, newRating: null };
  }

  const isWhite = room.white?.uid === user.id;
  const isBlack = room.black?.uid === user.id;
  if (!isWhite && !isBlack) {
    return { applied: false, delta: null, newRating: null };
  }

  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", room.code);

  try {
    let appliedDelta: number | null = null;
    let appliedRating: number | null = null;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const latest = snap.data() as OnlineRoomDoc;
      if (latest.eloAppliedFor?.includes(user.id)) return;

      const ratingCol = ratingColumnForTimeControl(latest.timeControl);
      const myRating = clampRoomRating(user[ratingCol]);
      const oppRating = isWhite
        ? clampRoomRating(latest.black?.rating ?? 300)
        : clampRoomRating(latest.white?.rating ?? 300);
      const score: 1 | 0.5 | 0 =
        latest.result === "1/2-1/2"
          ? 0.5
          : (isWhite && latest.result === "1-0") || (!isWhite && latest.result === "0-1")
            ? 1
            : 0;

      const delta = computeEloDelta(myRating, oppRating, score, 24);
      const newRating = Math.max(100, Math.min(3500, myRating + delta));
      appliedDelta = newRating - myRating;
      appliedRating = newRating;

      tx.update(doc(db, "users", user.id), {
        [ratingCol]: newRating,
        games_played: increment(1),
        wins: increment(score === 1 ? 1 : 0),
        losses: increment(score === 0 ? 1 : 0),
        draws: increment(score === 0.5 ? 1 : 0),
      });

      tx.update(roomRef, {
        eloAppliedFor: [...(latest.eloAppliedFor || []), user.id],
        updatedAtMs: nextRoomTimestamp(latest),
      });

      if (latest.savedGameId) {
        tx.update(doc(db, "games", latest.savedGameId), {
          [isWhite ? "white_rating_after" : "black_rating_after"]: newRating,
        });
      }
    });
    return { applied: appliedDelta !== null, delta: appliedDelta, newRating: appliedRating };
  } catch {
    return { applied: false, delta: null, newRating: null };
  }
}

export async function makeOnlineMove(params: {
  code: string;
  myColor: Color;
  from: string;
  to: string;
  promotion?: PieceSymbol;
}): Promise<{ ok: boolean; error?: string }> {
  await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", params.code.toUpperCase());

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

      const nextTs = nextRoomTimestamp(room);
      const { whiteMs, blackMs } = computeLiveClocks(room);
      const clampedWhiteMs = Math.max(0, Math.min(1_209_600_000, Math.round(whiteMs)));
      const clampedBlackMs = Math.max(0, Math.min(1_209_600_000, Math.round(blackMs)));
      const activeRemaining = params.myColor === "w" ? clampedWhiteMs : clampedBlackMs;

      if (room.clockStarted && activeRemaining <= 0) {
        const result = params.myColor === "w" ? "0-1" : "1-0";
        const updatedRoom: OnlineRoomDoc = {
          ...room,
          status: "finished",
          result,
          termination: "timeout",
          drawOfferFrom: null,
          white: room.white ? { ...room.white, remainingMs: clampedWhiteMs } : null,
          black: room.black ? { ...room.black, remainingMs: clampedBlackMs } : null,
          updatedAtMs: nextTs,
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

      let nextWhiteMs = clampedWhiteMs;
      let nextBlackMs = clampedBlackMs;
      if (room.clockStarted) {
        if (params.myColor === "w") nextWhiteMs = Math.min(1_209_600_000, nextWhiteMs + room.incMs);
        else nextBlackMs = Math.min(1_209_600_000, nextBlackMs + room.incMs);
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
        pgn:
          nextMoves.map((s, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${s}` : s)).join(" ") ||
          "*",
        turn: chess.turn(),
        inCheck: chess.inCheck(),
        lastMove: { from: moved.from, to: moved.to },
        moves: nextMoves,
        clockStarted: true,
        lastMoveAt: nextTs,
        drawOfferFrom: null,
        result,
        termination,
        white: room.white ? { ...room.white, remainingMs: nextWhiteMs } : null,
        black: room.black ? { ...room.black, remainingMs: nextBlackMs } : null,
        updatedAtMs: nextTs,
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

export async function claimOnlineTimeout(code: string): Promise<void> {
  await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code.toUpperCase());
  let finished: { room: OnlineRoomDoc; result: "1-0" | "0-1" } | null = null;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    if (room.status !== "active" || !room.clockStarted) return;
    const { whiteMs, blackMs } = computeLiveClocks(room);
    const activeRemaining = room.turn === "w" ? whiteMs : blackMs;
    if (activeRemaining > 0) return;

    const result: "1-0" | "0-1" = room.turn === "w" ? "0-1" : "1-0";
    const updatedRoom: OnlineRoomDoc = {
      ...room,
      status: "finished",
      result,
      termination: "timeout",
      drawOfferFrom: null,
      white: room.white ? { ...room.white, remainingMs: Math.max(0, Math.round(whiteMs)) } : null,
      black: room.black ? { ...room.black, remainingMs: Math.max(0, Math.round(blackMs)) } : null,
      updatedAtMs: nextRoomTimestamp(room),
    };
    tx.update(roomRef, updatedRoom);
    finished = { room: updatedRoom, result };
  }).catch(() => {});

  if (finished) {
    const f = finished as { room: OnlineRoomDoc; result: "1-0" | "0-1" };
    const gid = await persistFinishedRoomGame(f.room, f.result, "timeout");
    if (gid) await updateDoc(roomRef, { savedGameId: gid }).catch(() => {});
  }
}

export async function resignOnlineGame(code: string, myColor: Color): Promise<void> {
  await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code.toUpperCase());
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
      white: room.white ? { ...room.white, remainingMs: Math.max(0, Math.round(whiteMs)) } : null,
      black: room.black ? { ...room.black, remainingMs: Math.max(0, Math.round(blackMs)) } : null,
      updatedAtMs: nextRoomTimestamp(room),
    };
    tx.update(roomRef, finished);
  });

  if (finished) {
    const gid = await persistFinishedRoomGame(finished, result, "resignation");
    if (gid) await updateDoc(roomRef, { savedGameId: gid }).catch(() => {});
  }
}

export async function offerOnlineDraw(code: string, myColor: Color): Promise<void> {
  await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code.toUpperCase());
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    if (room.status !== "active") return;
    tx.update(roomRef, {
      drawOfferFrom: myColor,
      updatedAtMs: nextRoomTimestamp(room),
    });
  }).catch(() => {});
}

export async function declineOnlineDraw(code: string): Promise<void> {
  await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code.toUpperCase());
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    tx.update(roomRef, {
      drawOfferFrom: null,
      updatedAtMs: nextRoomTimestamp(room),
    });
  }).catch(() => {});
}

export async function acceptOnlineDraw(code: string, myColor: Color): Promise<void> {
  await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code.toUpperCase());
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
      white: room.white ? { ...room.white, remainingMs: Math.max(0, Math.round(whiteMs)) } : null,
      black: room.black ? { ...room.black, remainingMs: Math.max(0, Math.round(blackMs)) } : null,
      updatedAtMs: nextRoomTimestamp(room),
    };
    tx.update(roomRef, finished);
  });

  if (finished) {
    const gid = await persistFinishedRoomGame(finished, "1/2-1/2", "agreement");
    if (gid) await updateDoc(roomRef, { savedGameId: gid }).catch(() => {});
  }
}

export async function voteOnlineRematch(code: string, myColor: Color): Promise<void> {
  await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code.toUpperCase());
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    if (room.status !== "finished") return;

    const votes = Array.from(new Set([...(room.rematchVotes || []), myColor]));
    const nextTs = nextRoomTimestamp(room);
    if (votes.includes("w") && votes.includes("b") && room.white && room.black) {
      const chess =
        room.variant === "chess960"
          ? new Chess(generateChess960Fen())
          : new Chess();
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
            id: `sys-${nextTs}`,
            sender: "System",
            text: "Rematch started with swapped colors!",
            ts: nextTs,
          },
        ],
        updatedAtMs: nextTs,
      });
    } else {
      tx.update(roomRef, { rematchVotes: votes, updatedAtMs: nextTs });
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
  await waitForFirebaseAuthUser();
  const db = getFirebaseDb();
  const roomRef = doc(db, "rooms", code.toUpperCase());
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as OnlineRoomDoc;
    const nextTs = nextRoomTimestamp(room);
    const nextChat = [
      ...(room.chat || []).slice(-39),
      {
        id: `${nextTs}-${Math.random().toString(36).slice(2, 6)}`,
        sender: sanitizeText(sender, 30) || "Player",
        text,
        ts: nextTs,
      },
    ];
    tx.update(roomRef, { chat: nextChat, updatedAtMs: nextTs });
  });
}

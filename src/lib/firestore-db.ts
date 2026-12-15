import { Chess } from "chess.js";
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import type { User as FirebaseUser } from "firebase/auth";
import { BOTS } from "@/lib/bots";
import { detectBrowserCountry } from "@/lib/country";
import {
  getFirebaseDb,
  isFirebaseConfigured,
  waitForFirebaseAuthUser,
} from "@/lib/firebase";
import {
  isSafeAvatarUrl,
  sanitizeGuestParticipantKey,
  sanitizeText,
  validateFenSafe,
} from "@/lib/security";
import type { RichGameSummary } from "@/lib/review-math";
import { buildFullStatsResponse, FullUserStatsResponse } from "@/lib/stats-calc";
import {
  computeEloDelta,
  FriendRecord,
  GameRecord,
  ratingColumnForTimeControl,
  TournamentRecord,
  UserRecord,
} from "@/types/models";

const LOCAL_GAMES_KEY = "chessclone_local_games_v1";
const LOCAL_FAVS_KEY = "chessclone_local_favs_v1";

const AVATAR_COLORS = [
  "#81b64c",
  "#f59e0b",
  "#3b82f6",
  "#ef4444",
  "#a855f7",
  "#14b8a6",
  "#ec4899",
];

function sanitizeUsernameBase(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 14);
  return cleaned.length >= 3 ? cleaned : `player_${cleaned || "user"}`;
}

function getLocalGames(): GameRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_GAMES_KEY);
    const parsed = raw ? (JSON.parse(raw) as GameRecord[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalGames(games: GameRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_GAMES_KEY, JSON.stringify(games.slice(0, 120)));
  } catch {
    // ignore quota errors
  }
}

function getLocalFavSet(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(LOCAL_FAVS_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveLocalFavSet(set: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_FAVS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

function mapUserDoc(uid: string, data: Record<string, unknown>, ownEmail?: string | null): UserRecord {
  return {
    id: uid,
    username: String(data.username || "player"),
    display_name: String(data.display_name || data.username || "Player"),
    avatar_color: String(data.avatar_color || "#81b64c"),
    avatar_url: isSafeAvatarUrl(data.avatar_url) ? data.avatar_url : null,
    email: ownEmail ?? null,
    role: data.role === "admin" ? "admin" : "user",
    country: String(data.country || "US"),
    bio: String(data.bio || "Chess enthusiast on ChessClone."),
    rapid_rating: Number(data.rapid_rating ?? 300),
    blitz_rating: Number(data.blitz_rating ?? 300),
    bullet_rating: Number(data.bullet_rating ?? 300),
    puzzle_rating: Number(data.puzzle_rating ?? 300),
    puzzle_rush_best: Number(data.puzzle_rush_best ?? 0),
    games_played: Number(data.games_played ?? 0),
    wins: Number(data.wins ?? 0),
    losses: Number(data.losses ?? 0),
    draws: Number(data.draws ?? 0),
    created_at: String(data.created_at || new Date().toISOString()),
  };
}

function mapGameDoc(id: string, d: Record<string, unknown>, isFavorite = false): GameRecord {
  return {
    id,
    white_user_id: (d.white_user_id as string | null) ?? null,
    black_user_id: (d.black_user_id as string | null) ?? null,
    white_name: String(d.white_name || "White"),
    black_name: String(d.black_name || "Black"),
    white_rating: Number(d.white_rating ?? 300),
    black_rating: Number(d.black_rating ?? 300),
    mode: (d.mode as GameRecord["mode"]) || "local",
    time_control: String(d.time_control || "10+0"),
    result: (d.result as GameRecord["result"]) || "1/2-1/2",
    termination: String(d.termination || "normal"),
    pgn: String(d.pgn || "*"),
    final_fen: String(
      d.final_fen || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    ),
    moves_count: Number(d.moves_count ?? 0),
    accuracy_white: typeof d.accuracy_white === "number" ? d.accuracy_white : null,
    accuracy_black: typeof d.accuracy_black === "number" ? d.accuracy_black : null,
    opening_name: typeof d.opening_name === "string" ? d.opening_name : null,
    opening_acc_white: typeof d.opening_acc_white === "number" ? d.opening_acc_white : null,
    opening_acc_black: typeof d.opening_acc_black === "number" ? d.opening_acc_black : null,
    middlegame_acc_white: typeof d.middlegame_acc_white === "number" ? d.middlegame_acc_white : null,
    middlegame_acc_black: typeof d.middlegame_acc_black === "number" ? d.middlegame_acc_black : null,
    endgame_acc_white: typeof d.endgame_acc_white === "number" ? d.endgame_acc_white : null,
    endgame_acc_black: typeof d.endgame_acc_black === "number" ? d.endgame_acc_black : null,
    brilliant_white: typeof d.brilliant_white === "number" ? d.brilliant_white : 0,
    brilliant_black: typeof d.brilliant_black === "number" ? d.brilliant_black : 0,
    great_white: typeof d.great_white === "number" ? d.great_white : 0,
    great_black: typeof d.great_black === "number" ? d.great_black : 0,
    best_white: typeof d.best_white === "number" ? d.best_white : 0,
    best_black: typeof d.best_black === "number" ? d.best_black : 0,
    inaccuracy_white: typeof d.inaccuracy_white === "number" ? d.inaccuracy_white : 0,
    inaccuracy_black: typeof d.inaccuracy_black === "number" ? d.inaccuracy_black : 0,
    mistake_white: typeof d.mistake_white === "number" ? d.mistake_white : 0,
    mistake_black: typeof d.mistake_black === "number" ? d.mistake_black : 0,
    blunder_white: typeof d.blunder_white === "number" ? d.blunder_white : 0,
    blunder_black: typeof d.blunder_black === "number" ? d.blunder_black : 0,
    miss_white: typeof d.miss_white === "number" ? d.miss_white : 0,
    miss_black: typeof d.miss_black === "number" ? d.miss_black : 0,
    white_rating_after: typeof d.white_rating_after === "number" ? d.white_rating_after : null,
    black_rating_after: typeof d.black_rating_after === "number" ? d.black_rating_after : null,
    brilliant_moves_json:
      typeof d.brilliant_moves_json === "string" ? d.brilliant_moves_json : null,
    white_country: typeof d.white_country === "string" ? d.white_country : null,
    black_country: typeof d.black_country === "string" ? d.black_country : null,
    white_avatar_url: isSafeAvatarUrl(d.white_avatar_url) ? d.white_avatar_url : null,
    black_avatar_url: isSafeAvatarUrl(d.black_avatar_url) ? d.black_avatar_url : null,
    is_favorite: isFavorite,
    created_at: String(d.created_at || new Date().toISOString()),
  };
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  if (!isFirebaseConfigured()) return true;
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, "usernames", username.trim().toLowerCase()));
  return !snap.exists();
}

const inFlightProfileEnsures = new Map<string, Promise<UserRecord>>();

export async function ensureUserProfileFromFirebase(
  fbUser: FirebaseUser,
  options?: {
    preferredUsername?: string;
    displayName?: string;
    country?: string;
  }
): Promise<UserRecord> {
  const inflight = inFlightProfileEnsures.get(fbUser.uid);
  if (inflight) {
    return inflight;
  }

  const work = (async (): Promise<UserRecord> => {
    const db = getFirebaseDb();
    const userRef = doc(db, "users", fbUser.uid);
    const existing = await getDoc(userRef);
    const safePicture = isSafeAvatarUrl(fbUser.photoURL) ? fbUser.photoURL : null;

    if (existing.exists()) {
      const data = existing.data() as Record<string, unknown>;
      if (safePicture && data.avatar_url !== safePicture) {
        await updateDoc(userRef, { avatar_url: safePicture }).catch(() => {});
        data.avatar_url = safePicture;
      }
      return mapUserDoc(fbUser.uid, data, fbUser.email);
    }

    let username = options?.preferredUsername
      ? sanitizeText(options.preferredUsername, 20)
      : "";

    if (!username || !/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      const seed = fbUser.email
        ? fbUser.email.split("@")[0]
        : fbUser.displayName || "player";
      const base = sanitizeUsernameBase(seed);
      username = base;
      for (let i = 0; i < 8; i++) {
        const checkSnap = await getDoc(doc(db, "usernames", username.toLowerCase()));
        if (!checkSnap.exists()) break;
        username = `${base.slice(0, 14)}_${Math.floor(100 + Math.random() * 8999)}`;
      }
    }

    const displayName =
      sanitizeText(options?.displayName || fbUser.displayName || username, 30) ||
      username;
    const detectedCountry = detectBrowserCountry();
    const rawCountry = sanitizeText(options?.country || detectedCountry || "IN", 2).toUpperCase();
    const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "IN";
    const avatarColor =
      AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const nowIso = new Date().toISOString();

    const newDoc = {
      username,
      username_lower: username.toLowerCase(),
      display_name: displayName,
      avatar_color: avatarColor,
      avatar_url: safePicture,
      role: "user",
      country,
      bio: "Chess enthusiast on ChessClone.",
      rapid_rating: 300,
      blitz_rating: 300,
      bullet_rating: 300,
      puzzle_rating: 300,
      puzzle_rush_best: 0,
      games_played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      created_at: nowIso,
    };

    await setDoc(userRef, newDoc);
    await setDoc(doc(db, "usernames", username.toLowerCase()), {
      uid: fbUser.uid,
      username,
    }).catch(() => {});

    if (fbUser.email) {
      await setDoc(doc(db, "users", fbUser.uid, "private", "account"), {
        email: fbUser.email,
        updated_at: nowIso,
      }).catch(() => {});
    }

    return mapUserDoc(fbUser.uid, newDoc, fbUser.email);
  })().finally(() => {
    inFlightProfileEnsures.delete(fbUser.uid);
  });

  inFlightProfileEnsures.set(fbUser.uid, work);
  return work;
}

export async function getUserProfileByUid(
  uid: string,
  ownEmail?: string | null
): Promise<UserRecord | null> {
  if (!isFirebaseConfigured()) return null;
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  return mapUserDoc(snap.id, snap.data() as Record<string, unknown>, ownEmail);
}

export async function getUserByUsername(
  username: string
): Promise<{ user: UserRecord; games: GameRecord[] } | null> {
  if (!isFirebaseConfigured()) return null;
  const clean = sanitizeText(username, 30);
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(clean)) return null;

  const db = getFirebaseDb();
  const unameSnap = await getDoc(doc(db, "usernames", clean.toLowerCase()));
  let targetUser: UserRecord | null = null;

  if (unameSnap.exists()) {
    const uid = String((unameSnap.data() as { uid?: string }).uid || "");
    if (uid) {
      targetUser = await getUserProfileByUid(uid, null);
    }
  } else {
    const q = query(
      collection(db, "users"),
      where("username_lower", "==", clean.toLowerCase()),
      limit(1)
    );
    const snaps = await getDocs(q);
    if (!snaps.empty) {
      const d = snaps.docs[0];
      targetUser = mapUserDoc(d.id, d.data() as Record<string, unknown>, null);
    }
  }

  if (!targetUser) return null;
  const games = await getGamesList({ userId: targetUser.id, limitCount: 20 });
  return { user: targetUser, games };
}

export async function updateMyProfile(
  user: UserRecord,
  patch: {
    display_name?: string;
    bio?: string;
    country?: string;
    avatar_color?: string;
  }
): Promise<UserRecord> {
  const displayName =
    patch.display_name !== undefined
      ? sanitizeText(patch.display_name, 30) || user.username
      : user.display_name;
  const bio =
    patch.bio !== undefined ? sanitizeText(patch.bio, 220, true) : user.bio;
  const rawCountry =
    patch.country !== undefined
      ? sanitizeText(patch.country, 2).toUpperCase()
      : user.country;
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : user.country || "US";
  const avatarColor = /^#[0-9a-fA-F]{6}$/.test(patch.avatar_color ?? "")
    ? patch.avatar_color!
    : user.avatar_color;

  const db = getFirebaseDb();
  await updateDoc(doc(db, "users", user.id), {
    display_name: displayName,
    bio,
    country,
    avatar_color: avatarColor,
  });

  return {
    ...user,
    display_name: displayName,
    bio,
    country,
    avatar_color: avatarColor,
  };
}

export async function getLeaderboard(
  category: "rapid" | "blitz" | "bullet" = "rapid"
): Promise<UserRecord[]> {
  if (!isFirebaseConfigured()) return [];
  const field =
    category === "blitz"
      ? "blitz_rating"
      : category === "bullet"
        ? "bullet_rating"
        : "rapid_rating";

  try {
    const db = getFirebaseDb();
    const q = query(collection(db, "users"), orderBy(field, "desc"), limit(50));
    const snaps = await getDocs(q);
    return snaps.docs.map((d) =>
      mapUserDoc(d.id, d.data() as Record<string, unknown>, null)
    );
  } catch {
    return [];
  }
}

export async function getFriendsList(uid: string): Promise<FriendRecord[]> {
  if (!isFirebaseConfigured() || !uid) return [];
  try {
    const db = getFirebaseDb();
    const snaps = await getDocs(collection(db, "users", uid, "friends"));
    return snaps.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          username: String(data.username || ""),
          display_name: String(data.display_name || data.username || ""),
          avatar_color: String(data.avatar_color || "#81b64c"),
          avatar_url: isSafeAvatarUrl(data.avatar_url) ? data.avatar_url : null,
          country: String(data.country || "US"),
          rapid_rating: Number(data.rapid_rating ?? 300),
          blitz_rating: Number(data.blitz_rating ?? 300),
          bullet_rating: Number(data.bullet_rating ?? 300),
          created_at: String(data.created_at || new Date().toISOString()),
        };
      })
      .sort((a, b) => a.display_name.localeCompare(b.display_name));
  } catch {
    return [];
  }
}

export async function addFriendByUsername(
  currentUser: UserRecord,
  username: string
): Promise<{ ok: boolean; error?: string }> {
  const clean = sanitizeText(username, 30);
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(clean)) {
    return { ok: false, error: "Valid username required." };
  }
  const found = await getUserByUsername(clean);
  if (!found) {
    return { ok: false, error: "Player not found." };
  }
  if (found.user.id === currentUser.id) {
    return { ok: false, error: "You cannot add yourself as a friend." };
  }

  const db = getFirebaseDb();
  await setDoc(doc(db, "users", currentUser.id, "friends", found.user.id), {
    username: found.user.username,
    display_name: found.user.display_name,
    avatar_color: found.user.avatar_color,
    avatar_url: found.user.avatar_url ?? null,
    country: found.user.country,
    rapid_rating: found.user.rapid_rating,
    blitz_rating: found.user.blitz_rating,
    bullet_rating: found.user.bullet_rating,
    created_at: new Date().toISOString(),
  });
  return { ok: true };
}

export async function getGamesList(options: {
  userId?: string | null;
  guestOnly?: boolean;
  limitCount?: number;
  viewerUid?: string | null;
}): Promise<GameRecord[]> {
  const limitCount = Math.min(100, Math.max(1, options.limitCount ?? 40));
  const localFavs = getLocalFavSet();

  if (options.guestOnly || !isFirebaseConfigured()) {
    const locals = getLocalGames();
    const filtered = options.userId
      ? locals.filter(
          (g) =>
            g.white_user_id === options.userId || g.black_user_id === options.userId
        )
      : locals;
    return filtered
      .slice(0, limitCount)
      .map((g) => ({ ...g, is_favorite: localFavs.has(g.id) }));
  }

  try {
    const db = getFirebaseDb();
    let favSet = localFavs;
    if (options.viewerUid) {
      const favSnaps = await getDocs(
        collection(db, "users", options.viewerUid, "favorites")
      ).catch(() => null);
      if (favSnaps) {
        favSet = new Set(favSnaps.docs.map((d) => d.id));
      }
    }

    if (options.userId) {
      const q = query(
        collection(db, "games"),
        where("participants", "array-contains", options.userId),
        limit(100)
      );
      const snaps = await getDocs(q);
      return snaps.docs
        .map((d) =>
          mapGameDoc(d.id, d.data() as Record<string, unknown>, favSet.has(d.id))
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, limitCount);
    }

    const q = query(
      collection(db, "games"),
      orderBy("created_at", "desc"),
      limit(limitCount)
    );
    const snaps = await getDocs(q);
    return snaps.docs.map((d) =>
      mapGameDoc(d.id, d.data() as Record<string, unknown>, favSet.has(d.id))
    );
  } catch {
    return getLocalGames()
      .slice(0, limitCount)
      .map((g) => ({ ...g, is_favorite: localFavs.has(g.id) }));
  }
}

export async function getGameById(gameId: string): Promise<GameRecord | null> {
  if (!gameId) return null;
  const localMatch = getLocalGames().find((g) => g.id === gameId);
  if (localMatch) {
    return { ...localMatch, is_favorite: getLocalFavSet().has(localMatch.id) };
  }
  if (!isFirebaseConfigured()) return null;
  try {
    const db = getFirebaseDb();
    const snap = await getDoc(doc(db, "games", gameId));
    if (!snap.exists()) return null;
    return mapGameDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function toggleFavoriteGame(
  gameId: string,
  favorite: boolean,
  viewerUid?: string | null
): Promise<void> {
  if (!gameId) return;
  if (viewerUid && isFirebaseConfigured() && !gameId.startsWith("local:")) {
    const db = getFirebaseDb();
    const ref = doc(db, "users", viewerUid, "favorites", gameId);
    if (favorite) {
      await setDoc(ref, { gameId, created_at: new Date().toISOString() });
    } else {
      await deleteDoc(ref);
    }
    return;
  }

  const favs = getLocalFavSet();
  if (favorite) favs.add(gameId);
  else favs.delete(gameId);
  saveLocalFavSet(favs);
}

export async function saveGameRecord(
  input: {
    whiteName: string;
    blackName: string;
    whiteRating?: number;
    blackRating?: number;
    mode: "online" | "bot" | "local" | "coach";
    timeControl: string;
    result: "1-0" | "0-1" | "1/2-1/2";
    termination: string;
    pgn: string;
    finalFen: string;
    movesCount: number;
    openingName?: string | null;
    humanColor?: "w" | "b";
    rated?: boolean;
  },
  currentUser: UserRecord | null
): Promise<{
  game: GameRecord | null;
  ratingDelta: number;
  user: UserRecord | null;
}> {
  const fenCheck = validateFenSafe(input.finalFen);
  if (!fenCheck.ok) {
    return { game: null, ratingDelta: 0, user: currentUser };
  }

  let derivedMoves = Math.max(0, Math.min(500, Math.floor(input.movesCount || 0)));
  try {
    const c = new Chess();
    c.loadPgn(input.pgn);
    derivedMoves = c.history().length;
  } catch {
    // fallback to provided count if non-standard Chess960 PGN
  }

  const timeControl = sanitizeText(input.timeControl || "10+0", 20) || "10+0";
  const ratingCol = ratingColumnForTimeControl(timeControl);
  const whiteName = sanitizeText(input.whiteName || "White", 40) || "White";
  const blackName = sanitizeText(input.blackName || "Black", 40) || "Black";

  const clampRating = (r: unknown, fallback = 300) =>
    typeof r === "number" && Number.isFinite(r)
      ? Math.max(100, Math.min(3500, Math.round(r)))
      : fallback;

  let whiteUserId: string | null = null;
  let blackUserId: string | null = null;
  let whiteRating = clampRating(input.whiteRating, 300);
  let blackRating = clampRating(input.blackRating, 300);

  if (input.mode === "bot") {
    const isHumanBlack = input.humanColor === "b";
    const botName = isHumanBlack ? whiteName : blackName;
    const officialBot = BOTS.find((b) => b.name === botName);
    if (isHumanBlack) {
      whiteRating = officialBot ? officialBot.rating : clampRating(input.whiteRating, 800);
      if (currentUser) {
        blackUserId = currentUser.id;
        blackRating = currentUser[ratingCol];
      }
    } else {
      blackRating = officialBot ? officialBot.rating : clampRating(input.blackRating, 800);
      if (currentUser) {
        whiteUserId = currentUser.id;
        whiteRating = currentUser[ratingCol];
      }
    }
  } else if (input.mode === "coach" && currentUser) {
    if (input.humanColor === "b") {
      blackUserId = currentUser.id;
      blackRating = currentUser[ratingCol];
    } else {
      whiteUserId = currentUser.id;
      whiteRating = currentUser[ratingCol];
    }
  }

  const nowIso = new Date().toISOString();
  const participants = [whiteUserId, blackUserId].filter((x): x is string => Boolean(x));

  let ratingDelta = 0;
  let updatedUser = currentUser;
  let whiteRatingAfter: number | null = null;
  let blackRatingAfter: number | null = null;

  if (
    currentUser &&
    input.rated !== false &&
    input.mode === "bot" &&
    derivedMoves >= 2 &&
    participants.includes(currentUser.id)
  ) {
    const isWhite = whiteUserId === currentUser.id;
    const score: 1 | 0.5 | 0 =
      input.result === "1/2-1/2"
        ? 0.5
        : (isWhite && input.result === "1-0") || (!isWhite && input.result === "0-1")
          ? 1
          : 0;
    const playerRating = currentUser[ratingCol];
    const oppRating = isWhite ? blackRating : whiteRating;
    ratingDelta = computeEloDelta(playerRating, oppRating, score, 16);
    const newRating = Math.max(100, playerRating + ratingDelta);
    if (isWhite) whiteRatingAfter = newRating;
    else blackRatingAfter = newRating;

    updatedUser = {
      ...currentUser,
      [ratingCol]: newRating,
      games_played: currentUser.games_played + 1,
      wins: currentUser.wins + (score === 1 ? 1 : 0),
      losses: currentUser.losses + (score === 0 ? 1 : 0),
      draws: currentUser.draws + (score === 0.5 ? 1 : 0),
    };
  }

  const payload = {
    white_user_id: whiteUserId,
    black_user_id: blackUserId,
    participants,
    white_name: whiteName,
    black_name: blackName,
    white_rating: whiteRating,
    black_rating: blackRating,
    mode: input.mode,
    time_control: timeControl,
    result: input.result,
    termination: sanitizeText(input.termination || "normal", 40) || "normal",
    pgn: input.pgn.slice(0, 32_768),
    final_fen: fenCheck.fen,
    moves_count: derivedMoves,
    accuracy_white: null,
    accuracy_black: null,
    opening_name: input.openingName ? sanitizeText(input.openingName, 120) : null,
    white_rating_after: whiteRatingAfter,
    black_rating_after: blackRatingAfter,
    white_country: whiteUserId && currentUser ? currentUser.country : null,
    black_country: blackUserId && currentUser ? currentUser.country : null,
    white_avatar_url: whiteUserId && currentUser ? currentUser.avatar_url ?? null : null,
    black_avatar_url: blackUserId && currentUser ? currentUser.avatar_url ?? null : null,
    created_at: nowIso,
  };

  if (currentUser && isFirebaseConfigured()) {
    try {
      const fbUser = await waitForFirebaseAuthUser();
      if (!fbUser || fbUser.uid !== currentUser.id) {
        throw new Error("AUTH_NOT_READY");
      }
      const db = getFirebaseDb();
      const docRef = await addDoc(collection(db, "games"), payload);
      if (updatedUser && updatedUser !== currentUser) {
        const score: 1 | 0.5 | 0 =
          input.result === "1/2-1/2"
            ? 0.5
            : (whiteUserId === currentUser.id && input.result === "1-0") ||
                (blackUserId === currentUser.id && input.result === "0-1")
              ? 1
              : 0;
        await updateDoc(doc(db, "users", currentUser.id), {
          [ratingCol]: updatedUser[ratingCol],
          games_played: increment(1),
          wins: increment(score === 1 ? 1 : 0),
          losses: increment(score === 0 ? 1 : 0),
          draws: increment(score === 0.5 ? 1 : 0),
        }).catch(() => {});
      }
      return {
        game: mapGameDoc(docRef.id, payload, false),
        ratingDelta,
        user: updatedUser,
      };
    } catch {
      // Fall through to local offline cache
    }
  }

  const localId = `local:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const localGame = mapGameDoc(localId, payload, false);
  const existingLocals = getLocalGames();
  saveLocalGames([localGame, ...existingLocals]);
  return { game: localGame, ratingDelta: 0, user: currentUser };
}

export async function saveGameReviewMetrics(
  gameId: string,
  summary: RichGameSummary
): Promise<void> {
  if (!gameId) return;
  const clampAcc = (v: number | null) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.max(0, Math.min(100, Number(v.toFixed(1))))
      : null;
  const clampCnt = (v: number | undefined) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.max(0, Math.min(500, Math.floor(v)))
      : 0;

  const brilliantMoves = summary.moves
    .filter((m) => m.quality === "Brilliant" || m.quality === "Great")
    .slice(0, 200)
    .map((m) => ({
      ply: m.ply,
      moveNumber: m.moveNumber,
      color: m.color,
      san: sanitizeText(m.san, 12),
      quality: m.quality,
    }));

  const patch = {
    accuracy_white: clampAcc(summary.whiteAccuracy),
    accuracy_black: clampAcc(summary.blackAccuracy),
    opening_acc_white: clampAcc(summary.phases.w.opening.accuracy),
    opening_acc_black: clampAcc(summary.phases.b.opening.accuracy),
    middlegame_acc_white: clampAcc(summary.phases.w.middlegame.accuracy),
    middlegame_acc_black: clampAcc(summary.phases.b.middlegame.accuracy),
    endgame_acc_white: clampAcc(summary.phases.w.endgame.accuracy),
    endgame_acc_black: clampAcc(summary.phases.b.endgame.accuracy),
    brilliant_white: clampCnt(summary.counts.w.Brilliant),
    brilliant_black: clampCnt(summary.counts.b.Brilliant),
    great_white: clampCnt(summary.counts.w.Great),
    great_black: clampCnt(summary.counts.b.Great),
    best_white: clampCnt(summary.counts.w.Best),
    best_black: clampCnt(summary.counts.b.Best),
    inaccuracy_white: clampCnt(summary.counts.w.Inaccuracy),
    inaccuracy_black: clampCnt(summary.counts.b.Inaccuracy),
    mistake_white: clampCnt(summary.counts.w.Mistake),
    mistake_black: clampCnt(summary.counts.b.Mistake),
    blunder_white: clampCnt(summary.counts.w.Blunder),
    blunder_black: clampCnt(summary.counts.b.Blunder),
    miss_white: clampCnt(summary.counts.w.Miss),
    miss_black: clampCnt(summary.counts.b.Miss),
    brilliant_moves_json: JSON.stringify(brilliantMoves),
  };

  if (gameId.startsWith("local:")) {
    const locals = getLocalGames();
    const idx = locals.findIndex((g) => g.id === gameId);
    if (idx >= 0) {
      locals[idx] = { ...locals[idx], ...patch };
      saveLocalGames(locals);
    }
    return;
  }

  if (!isFirebaseConfigured()) return;
  try {
    const db = getFirebaseDb();
    await updateDoc(doc(db, "games", gameId), patch);
  } catch {
    // ignore if offline or unowned game
  }
}

export async function getFullUserStats(
  user: UserRecord,
  days = "90"
): Promise<FullUserStatsResponse> {
  const [games, friends, allUsersSample, tournamentsJoined] = await Promise.all([
    getGamesList({ userId: user.id, limitCount: 100, viewerUid: user.id }),
    getFriendsList(user.id),
    getLeaderboard("rapid"),
    (async () => {
      if (!isFirebaseConfigured()) return 0;
      try {
        const db = getFirebaseDb();
        const q = query(
          collection(db, "tournaments"),
          where("participant_keys", "array-contains", `u-${user.id}`)
        );
        const snaps = await getDocs(q);
        return snaps.size;
      } catch {
        return 0;
      }
    })(),
  ]);

  return buildFullStatsResponse({
    user,
    days,
    games,
    friends,
    allUsersSample: allUsersSample.length > 0 ? allUsersSample : [user],
    tournamentsJoined,
  });
}

function mapTournamentDoc(
  id: string,
  d: Record<string, unknown>,
  pKey: string
): TournamentRecord {
  const keys = Array.isArray(d.participant_keys) ? (d.participant_keys as string[]) : [];
  return {
    id,
    title: String(d.title || "Tournament"),
    description: typeof d.description === "string" ? d.description : "",
    tc: String(d.tc || "3+2"),
    format: (d.format as TournamentRecord["format"]) || "Blitz",
    type: (d.type as TournamentRecord["type"]) || "Arena",
    game_type: typeof d.game_type === "string" ? d.game_type : "Standard",
    game_time: String(d.game_time || "3 min"),
    duration: String(d.duration || "30 min"),
    rated: typeof d.rated === "number" ? d.rated : 1,
    pairing_logic: typeof d.pairing_logic === "string" ? d.pairing_logic : "Rating-based",
    rounds: typeof d.rounds === "number" ? d.rounds : null,
    days_per_move: typeof d.days_per_move === "number" ? d.days_per_move : null,
    group_size: typeof d.group_size === "number" ? d.group_size : null,
    min_rating: typeof d.min_rating === "number" ? d.min_rating : null,
    max_rating: typeof d.max_rating === "number" ? d.max_rating : null,
    max_players: typeof d.max_players === "number" ? d.max_players : null,
    setup_type: typeof d.setup_type === "string" ? d.setup_type : "Standard",
    start_at: typeof d.start_at === "string" ? d.start_at : null,
    status: String(d.status || "Open"),
    created_by_user_id: (d.created_by_user_id as string | null) ?? null,
    created_by_name: String(d.created_by_name || "Host"),
    players_count: keys.length || Number(d.players_count ?? 0),
    joined: keys.includes(pKey),
    created_at: String(d.created_at || new Date().toISOString()),
  };
}

export async function getTournamentsList(
  user: UserRecord | null,
  guestParticipantKey?: string
): Promise<TournamentRecord[]> {
  if (!isFirebaseConfigured()) return [];
  const pKey = user ? `u-${user.id}` : sanitizeGuestParticipantKey(guestParticipantKey);
  try {
    const db = getFirebaseDb();
    const q = query(
      collection(db, "tournaments"),
      orderBy("created_at", "desc"),
      limit(60)
    );
    const snaps = await getDocs(q);
    return snaps.docs.map((d) =>
      mapTournamentDoc(d.id, d.data() as Record<string, unknown>, pKey)
    );
  } catch {
    return [];
  }
}

export async function createTournamentRecord(
  body: {
    title?: string;
    description?: string;
    tc?: string;
    format?: "Bullet" | "Blitz" | "Rapid";
    type?: "Arena" | "Swiss" | "Daily Knockout";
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
  },
  user: UserRecord | null
): Promise<TournamentRecord> {
  const fbUser = await waitForFirebaseAuthUser();
  const effectiveUser = fbUser && user && fbUser.uid === user.id ? user : null;
  const pKey = effectiveUser
    ? `u-${effectiveUser.id}`
    : sanitizeGuestParticipantKey(body.participantKey);
  const creatorName = sanitizeText(effectiveUser?.display_name || "Guest", 40) || "Guest";
  const format = body.format || "Blitz";
  const type = body.type || "Arena";
  const nowIso = new Date().toISOString();

  const clampIntOrNull = (val: unknown, min: number, max: number): number | null => {
    if (typeof val !== "number" || !Number.isFinite(val)) return null;
    const rounded = Math.round(val);
    if (rounded < min || rounded > max) return null;
    return rounded;
  };

  const docData = {
    title: sanitizeText(body.title || `${format} ${type}`, 80) || `${format} ${type}`,
    description: sanitizeText(body.description || "", 400, true),
    tc: sanitizeText(body.tc || "3+2", 20) || "3+2",
    format,
    type,
    game_type: body.gameType === "Chess960" ? "Chess960" : "Standard",
    game_time: sanitizeText(body.gameTime || "5 min", 24) || "5 min",
    duration: sanitizeText(body.duration || "1 hr", 30) || "1 hr",
    rated: body.rated === false ? 0 : 1,
    pairing_logic: sanitizeText(body.pairingLogic || "Rating-based", 32) || "Rating-based",
    rounds: type === "Swiss" ? clampIntOrNull(body.rounds, 1, 50) : null,
    days_per_move: type === "Daily Knockout" ? clampIntOrNull(body.daysPerMove, 1, 30) : null,
    group_size: type === "Daily Knockout" ? clampIntOrNull(body.groupSize, 2, 100) : null,
    min_rating: clampIntOrNull(body.minRating, 100, 3500),
    max_rating: clampIntOrNull(body.maxRating, 100, 3500),
    max_players: clampIntOrNull(body.maxPlayers, 2, 500),
    setup_type: sanitizeText(body.setupType || "Standard", 32) || "Standard",
    start_at: body.startAt || nowIso,
    status: "Open",
    created_by_user_id: effectiveUser?.id ?? null,
    created_by_name: creatorName,
    participant_keys: [pKey],
    players_count: 1,
    created_at: nowIso,
  };

  const db = getFirebaseDb();
  const ref = await addDoc(collection(db, "tournaments"), docData);
  return mapTournamentDoc(ref.id, docData, pKey);
}

export async function toggleTournamentMembership(
  tournamentId: string,
  action: "join" | "leave",
  user: UserRecord | null,
  guestParticipantKey?: string
): Promise<TournamentRecord> {
  const fbUser = await waitForFirebaseAuthUser();
  const effectiveUser = fbUser && user && fbUser.uid === user.id ? user : null;
  const pKey = effectiveUser
    ? `u-${effectiveUser.id}`
    : sanitizeGuestParticipantKey(guestParticipantKey);
  const db = getFirebaseDb();
  const ref = doc(db, "tournaments", tournamentId);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw new Error("Tournament not found.");
    }
    const data = snap.data() as Record<string, unknown>;
    const currentKeys = Array.isArray(data.participant_keys)
      ? (data.participant_keys as string[])
      : [];

    if (action === "leave") {
      const nextKeys = currentKeys.filter((k) => k !== pKey);
      tx.update(ref, {
        participant_keys: arrayRemove(pKey),
        players_count: nextKeys.length,
      });
      return mapTournamentDoc(
        snap.id,
        { ...data, participant_keys: nextKeys, players_count: nextKeys.length },
        pKey
      );
    }

    const maxPlayers = typeof data.max_players === "number" ? data.max_players : null;
    if (maxPlayers && !currentKeys.includes(pKey) && currentKeys.length >= maxPlayers) {
      throw new Error("Tournament is full.");
    }

    const nextKeys = currentKeys.includes(pKey)
      ? currentKeys
      : [...currentKeys, pKey];
    tx.update(ref, {
      participant_keys: arrayUnion(pKey),
      players_count: nextKeys.length,
    });
    return mapTournamentDoc(
      snap.id,
      { ...data, participant_keys: nextKeys, players_count: nextKeys.length },
      pKey
    );
  });
}

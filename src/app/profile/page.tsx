"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Check,
  Edit3,
  Flame,
  Heart,
  User as UserIcon,
  UserPlus,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { UserAvatar } from "@/components/UserAvatar";
import { CountryFlag } from "@/components/CountryFlag";
import { ChessPiece } from "@/components/ChessPiece";
import {
  BlitzIcon,
  BotHeadIcon,
  BulletIcon,
  CoachAvatar,
  LeaderboardPodiumIcon,
  RapidClockIcon,
} from "@/components/ChessIcons";
import { COUNTRY_OPTIONS } from "@/lib/country";
import { FriendRecord, GameRecord, UserRecord } from "@/lib/db";

const COLORS = ["#81b64c", "#f59e0b", "#3b82f6", "#ef4444", "#a855f7", "#14b8a6"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatProfileDate(raw: string | undefined): string {
  if (!raw) return "";
  const datePart = raw.trim().replace(" ", "T").split("T")[0];
  const parts = datePart.split("-");
  if (parts.length === 3) {
    const monIdx = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    if (monIdx >= 0 && monIdx < 12 && Number.isFinite(day)) {
      return `${MONTHS_SHORT[monIdx]} ${day}, ${parts[0]}`;
    }
  }
  return datePart;
}

function classifyMode(g: GameRecord): "live" | "daily" | "bot" | "coach" {
  if (g.mode === "bot") return "bot";
  if (g.mode === "coach") return "coach";
  const tcLower = (g.time_control || "").toLowerCase();
  if (tcLower.endsWith("d") || tcLower.includes("day")) return "daily";
  return "live";
}

function classifySpeed(tc: string): "Rapid" | "Blitz" | "Bullet" {
  const baseMin = parseInt((tc || "10").split(/[|+/\s]/)[0] || "10", 10);
  if (!Number.isFinite(baseMin)) return "Rapid";
  if (baseMin < 3) return "Bullet";
  if (baseMin < 10) return "Blitz";
  return "Rapid";
}

function formatTimeShort(tc: string, mode: "live" | "daily" | "bot" | "coach"): string {
  if (mode === "bot") return "Bot";
  if (mode === "coach") return "Coach";
  if (!tc || tc === "untimed") return "10 min";
  if (/^\d+\+0$/.test(tc)) return `${tc.split("+")[0]} min`;
  return tc.replace("+", " + ");
}

function RatingSparkline({
  points,
  color,
}: {
  points: number[];
  color: string;
}) {
  const safePts = points.length >= 2 ? points : [points[0] ?? 300, points[0] ?? 300];
  const min = Math.min(...safePts);
  const max = Math.max(...safePts);
  const span = Math.max(20, max - min);
  const coords = safePts
    .map((val, idx) => {
      const x = (idx / Math.max(1, safePts.length - 1)) * 180;
      const y = 34 - ((val - min) / span) * 26;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 180 40" className="w-full h-10 overflow-visible" aria-hidden="true">
      <line x1="0" y1="36" x2="180" y2="36" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

function ProfileInner() {
  const searchParams = useSearchParams();
  const targetUsername = searchParams.get("user");

  const { user: currentUser, loadingUser, setUser, openSettings } = useApp();
  const [fetchedProfile, setFetchedProfile] = useState<UserRecord | null>(null);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const [bioInput, setBioInput] = useState("");
  const [displayInput, setDisplayInput] = useState("");
  const [colorInput, setColorInput] = useState("#81b64c");
  const [countryInput, setCountryInput] = useState("IN");
  const [saving, setSaving] = useState(false);
  const [friendAddedMsg, setFriendAddedMsg] = useState<string | null>(null);

  const isOwnProfile =
    !targetUsername ||
    Boolean(
      currentUser && targetUsername.toLowerCase() === currentUser.username.toLowerCase()
    );

  const fetchKey = targetUsername
    ? `user:${targetUsername}`
    : currentUser
      ? `me:${currentUser.id}`
      : loadingUser
        ? "loading"
        : "guest";

  useEffect(() => {
    if (fetchKey === "loading") return;
    let active = true;

    if (targetUsername) {
      fetch(`/api/users/${encodeURIComponent(targetUsername)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { user: UserRecord; games: GameRecord[] } | null) => {
          if (!active) return;
          setFetchedProfile(data?.user ?? null);
          setGames(data?.games || []);
        })
        .catch(() => {
          if (!active) return;
          setFetchedProfile(null);
          setGames([]);
        })
        .finally(() => {
          if (active) setLoadedKey(fetchKey);
        });
    } else if (currentUser) {
      Promise.all([
        fetch(`/api/games?userId=${currentUser.id}&limit=25`, { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => ({ games: [] })),
        fetch("/api/friends", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : { friends: [] }))
          .catch(() => ({ friends: [] })),
      ])
        .then(([gamesData, friendsData]: [{ games?: GameRecord[] }, { friends?: FriendRecord[] }]) => {
          if (!active) return;
          setGames(Array.isArray(gamesData.games) ? gamesData.games : []);
          setFriends(Array.isArray(friendsData.friends) ? friendsData.friends : []);
        })
        .finally(() => {
          if (active) setLoadedKey(fetchKey);
        });
    } else {
      Promise.resolve().then(() => {
        if (!active) return;
        setFetchedProfile(null);
        setGames([]);
        setFriends([]);
        setLoadedKey(fetchKey);
      });
    }

    return () => {
      active = false;
    };
  }, [targetUsername, currentUser, fetchKey]);

  const profile = targetUsername ? fetchedProfile : currentUser;
  const loading = fetchKey === "loading" || loadedKey !== fetchKey;

  const dailyGames = useMemo(
    () => games.filter((g) => classifyMode(g) === "daily"),
    [games]
  );

  const rapidSpark = useMemo(() => {
    if (!profile) return [300, 300];
    const pts = games
      .filter((g) => classifySpeed(g.time_control) === "Rapid" && g.mode === "online")
      .slice(0, 12)
      .reverse()
      .map((g) =>
        g.white_user_id === profile.id
          ? (g.white_rating_after ?? g.white_rating)
          : (g.black_rating_after ?? g.black_rating)
      );
    return pts.length >= 2 ? pts : [profile.rapid_rating, profile.rapid_rating];
  }, [games, profile]);

  const blitzSpark = useMemo(() => {
    if (!profile) return [300, 300];
    const pts = games
      .filter((g) => classifySpeed(g.time_control) === "Blitz" && g.mode === "online")
      .slice(0, 12)
      .reverse()
      .map((g) =>
        g.white_user_id === profile.id
          ? (g.white_rating_after ?? g.white_rating)
          : (g.black_rating_after ?? g.black_rating)
      );
    return pts.length >= 2 ? pts : [profile.blitz_rating, profile.blitz_rating];
  }, [games, profile]);

  const streakDays = useMemo(() => {
    const distinctDays = new Set(
      games.map((g) => g.created_at?.slice(0, 10)).filter(Boolean)
    );
    return distinctDays.size;
  }, [games]);

  const handleOpenEdit = () => {
    if (!profile) return;
    if (!editing) {
      setDisplayInput(profile.display_name);
      setBioInput(profile.bio || "");
      setColorInput(profile.avatar_color || "#81b64c");
      setCountryInput(profile.country || "IN");
    }
    setEditing((v) => !v);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: displayInput,
          bio: bioInput,
          avatar_color: colorInput,
          country: countryInput,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { user: UserRecord };
        setUser(data.user);
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddFriend = async () => {
    if (!profile || isOwnProfile) return;
    const res = await fetch("/api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: profile.username }),
    });
    if (res.ok) {
      setFriendAddedMsg("Added to Friends");
    } else {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setFriendAddedMsg(data.error || "Could not add friend");
    }
  };

  const toggleFavorite = async (g: GameRecord) => {
    const nextFav = !g.is_favorite;
    setGames((prev) =>
      prev.map((row) => (row.id === g.id ? { ...row, is_favorite: nextFav } : row))
    );
    await fetch("/api/games", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameId: g.id, favorite: nextFav }),
    }).catch(() => {});
  };

  if (loading) {
    return (
      <div className="max-w-[1060px] mx-auto h-80 rounded-lg bg-[#262421] animate-pulse" />
    );
  }

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto mt-10 bg-[#262421] border border-white/10 rounded-xl p-8 text-center space-y-4">
        <UserIcon className="w-12 h-12 text-[#81b64c] mx-auto" />
        <h1 className="text-2xl font-extrabold text-white">
          {targetUsername ? `Player "${targetUsername}" not found` : "Sign in to view your Profile"}
        </h1>
        <p className="text-sm text-[#bababa]">
          Create a free account to track your Rapid, Blitz, Bullet, and Puzzle ratings plus full game history.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <Link href="/auth?mode=register" className="chess-btn-green px-6 py-2.5 rounded-lg text-sm">
            Sign Up Free
          </Link>
          <Link href="/auth?mode=login" className="chess-btn-secondary px-6 py-2.5 rounded-lg text-sm">
            Log In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1060px] mx-auto space-y-5">
      {/* TOP PROFILE HEADER + TABS CARD matching Screenshot 7 */}
      <div className="bg-[#262421] border border-white/10 rounded-md shadow-xl overflow-hidden">
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-5">
            <UserAvatar
              name={profile.display_name}
              avatarColor={profile.avatar_color}
              avatarUrl={profile.avatar_url}
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-[4px] shadow-lg shrink-0"
              textClassName="text-4xl font-black text-white"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl font-black text-white leading-tight">
                  {profile.display_name}
                </h1>
                <CountryFlag code={profile.country} className="w-6 h-4" />
              </div>

              <div className="text-sm text-[#dad8d4] mt-1">@{profile.username}</div>
              <p className="text-xs text-[#9e9c98] mt-1 max-w-xl">
                {profile.bio || "Chess enthusiast on Chess.com"}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#c7c5c0]">
                <span>
                  <strong className="text-white">{formatProfileDate(profile.created_at)}</strong> Joined
                </span>
                <span>
                  <strong className="text-white">{friends.length}</strong>{" "}
                  {friends.length === 1 ? "Friend" : "Friends"}
                </span>
                {isOwnProfile && (
                  <span className="inline-flex items-center gap-1.5 text-[#81b64c] font-semibold">
                    <span className="w-2 h-2 rounded-full bg-[#81b64c]" />
                    Online now
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start shrink-0">
            {isOwnProfile && currentUser ? (
              <button
                type="button"
                onClick={handleOpenEdit}
                className="px-4 py-2 rounded bg-[#3a3734] hover:bg-[#494642] text-xs font-bold text-white flex items-center gap-1.5 transition"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{editing ? "Cancel" : "Edit Profile"}</span>
              </button>
            ) : currentUser ? (
              <button
                type="button"
                onClick={handleAddFriend}
                className="px-4 py-2 rounded bg-[#81b64c] hover:bg-[#93c75a] text-xs font-bold text-white flex items-center gap-1.5 transition"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{friendAddedMsg || "Add Friend"}</span>
              </button>
            ) : null}
          </div>
        </div>

        {editing && (
          <form
            onSubmit={handleSaveProfile}
            className="mx-6 mb-5 pt-5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            <div>
              <label className="block text-xs font-bold uppercase text-[#bababa] mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={displayInput}
                onChange={(e) => setDisplayInput(e.target.value)}
                className="w-full px-3 py-2 rounded bg-[#21201d] border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#bababa] mb-1">
                Avatar Color
              </label>
              <div className="flex items-center gap-2 py-1">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColorInput(c)}
                    style={{ backgroundColor: c }}
                    className={`w-7 h-7 rounded-full border-2 ${
                      colorInput === c ? "border-white scale-110" : "border-transparent"
                    }`}
                  />
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#bababa] mb-1">
                Country
              </label>
              <div className="flex items-center gap-2">
                <CountryFlag code={countryInput} className="w-6 h-4" />
                <select
                  value={countryInput}
                  onChange={(e) => setCountryInput(e.target.value)}
                  className="flex-1 px-3 py-2 rounded bg-[#21201d] border border-white/10 text-sm text-white"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code} className="bg-[#262421] text-white">
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#bababa] mb-1">
                Bio / Status
              </label>
              <input
                type="text"
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                className="w-full px-3 py-2 rounded bg-[#21201d] border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={saving}
                className="chess-btn-green px-5 py-2 rounded text-sm inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? "Saving..." : "Save Changes"}</span>
              </button>
            </div>
          </form>
        )}

        {/* Horizontal Sub-Tabs matching Screenshot 7 */}
        <div className="px-6 border-t border-white/10 flex items-center gap-7 text-xs sm:text-sm font-bold overflow-x-auto">
          <span className="py-3 text-white border-b-[3px] border-[#81b64c] whitespace-nowrap">
            Overview
          </span>
          <Link href="/games/archive" className="py-3 text-[#9e9c98] hover:text-white transition whitespace-nowrap">
            Games
          </Link>
          <Link href="/play/stats" className="py-3 text-[#9e9c98] hover:text-white transition whitespace-nowrap">
            Stats
          </Link>
          <Link href="/social" className="py-3 text-[#9e9c98] hover:text-white transition whitespace-nowrap">
            Friends
          </Link>
          <Link href="/leaderboard" className="py-3 text-[#9e9c98] hover:text-white transition whitespace-nowrap">
            Awards
          </Link>
        </div>
      </div>

      {/* MAIN 2-COLUMN LAYOUT (NO ADS) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: 3 Sparkline Rating Cards + Daily Games + Game History */}
        <div className="lg:col-span-8 space-y-5">
          {/* 3 Rating Cards matching Screenshot 7 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Link
              href="/play/stats?mode=rapid"
              className="bg-[#262421] border border-white/10 rounded-md p-4 hover:border-white/25 transition space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <RapidClockIcon className="w-6 h-6 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-[#c7c5c0]">Rapid</div>
                  <div className="text-2xl font-black text-white leading-none mt-1">
                    {profile.rapid_rating}
                  </div>
                </div>
              </div>
              <RatingSparkline points={rapidSpark} color="#3b82f6" />
            </Link>

            <Link
              href="/play/stats?mode=blitz"
              className="bg-[#262421] border border-white/10 rounded-md p-4 hover:border-white/25 transition space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <BlitzIcon className="w-6 h-6 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-[#c7c5c0]">Blitz</div>
                  <div className="text-2xl font-black text-white leading-none mt-1">
                    {profile.blitz_rating}
                  </div>
                </div>
              </div>
              <RatingSparkline points={blitzSpark} color="#3b82f6" />
            </Link>

            <Link
              href="/play/stats?mode=bullet"
              className="bg-[#262421] border border-white/10 rounded-md p-4 hover:border-white/25 transition space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <BulletIcon className="w-6 h-6 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-[#c7c5c0]">Bullet</div>
                  <div className="text-2xl font-black text-white leading-none mt-1">
                    {profile.bullet_rating}
                  </div>
                </div>
              </div>
              <RatingSparkline points={[profile.bullet_rating, profile.bullet_rating]} color="#3b82f6" />
            </Link>
          </div>

          {/* Daily Games Widget */}
          <div className="bg-[#262421] border border-white/10 rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10">
              <h2 className="text-sm font-extrabold text-white">
                Daily Games ({dailyGames.length})
              </h2>
            </div>
            {dailyGames.length === 0 ? (
              <div className="px-5 py-8 flex items-center justify-center gap-3 text-xs text-[#9e9c98]">
                <span>You don&apos;t have active daily games.</span>
                <Link
                  href="/play/online"
                  className="px-3.5 py-1.5 rounded bg-[#81b64c] hover:bg-[#93c75a] text-white font-bold transition"
                >
                  Play
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] px-5 py-2">
                {dailyGames.slice(0, 3).map((g) => (
                  <Link
                    key={g.id}
                    href={`/analysis?gameId=${g.id}`}
                    className="py-2.5 flex items-center justify-between text-xs hover:text-[#81b64c]"
                  >
                    <span className="font-bold text-white">
                      {g.white_name} vs {g.black_name}
                    </span>
                    <span className="text-[#9e9c98]">{g.result}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Game History Table Card matching Screenshot 7 */}
          <div className="bg-[#262421] border border-white/10 rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <Link href="/games/archive" className="text-sm font-extrabold text-white hover:text-[#81b64c]">
                Game History ({games.length})
              </Link>
              <Link href="/games/archive" className="text-xs font-semibold text-[#9e9c98] hover:text-white">
                View All →
              </Link>
            </div>

            {games.length === 0 ? (
              <div className="px-5 py-12 text-center space-y-3">
                <p className="text-xs text-[#9e9c98]">
                  No completed games yet. Play an online or bot game to build your history.
                </p>
                <Link
                  href="/play/online"
                  className="inline-block px-4 py-2 rounded bg-[#81b64c] hover:bg-[#93c75a] text-xs font-bold text-white"
                >
                  Play Now
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-[11px] font-bold text-[#8b8985]">
                      <th className="py-2.5 px-4 w-16"></th>
                      <th className="py-2.5 px-2">Players</th>
                      <th className="py-2.5 px-2 text-center w-20">Result</th>
                      <th className="py-2.5 px-2 text-center w-24">Accuracy</th>
                      <th className="py-2.5 px-2 text-center w-16">Moves</th>
                      <th className="py-2.5 px-3 text-right w-28">Date</th>
                      <th className="py-2.5 px-3 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {games.slice(0, 8).map((g) => {
                      const mode = classifyMode(g);
                      const speed = classifySpeed(g.time_control);
                      const isBlack = g.black_user_id === profile.id;
                      const won =
                        (g.result === "1-0" && !isBlack) || (g.result === "0-1" && isBlack);
                      const draw = g.result === "1/2-1/2";
                      const wScore = g.result === "1-0" ? "1" : g.result === "0-1" ? "0" : "½";
                      const bScore = g.result === "0-1" ? "1" : g.result === "1-0" ? "0" : "½";
                      const hasAcc = g.accuracy_white != null && g.accuracy_black != null;

                      return (
                        <tr key={g.id} className="hover:bg-white/[0.03] transition">
                          <td className="py-3 px-4 text-center">
                            <div className="flex flex-col items-center justify-center gap-0.5">
                              {mode === "bot" ? (
                                <BotHeadIcon className="w-5 h-5" />
                              ) : mode === "coach" ? (
                                <CoachAvatar className="w-5 h-5 rounded" />
                              ) : speed === "Bullet" ? (
                                <BulletIcon className="w-4 h-4" />
                              ) : speed === "Blitz" ? (
                                <BlitzIcon className="w-4 h-4" />
                              ) : (
                                <RapidClockIcon className="w-4 h-4" />
                              )}
                              <span className="text-[10px] font-bold text-[#9e9c98]">
                                {formatTimeShort(g.time_control, mode)}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-xs">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-[1px] bg-white shrink-0" />
                                <span className="font-bold text-white truncate max-w-[130px]">
                                  {g.white_name}
                                </span>
                                <span className="text-[#8b8985]">({g.white_rating})</span>
                                {g.white_country && <CountryFlag code={g.white_country} />}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-[1px] bg-[#524f4b] border border-white/25 shrink-0" />
                                <span className="font-bold text-white truncate max-w-[130px]">
                                  {g.black_name}
                                </span>
                                <span className="text-[#8b8985]">({g.black_rating})</span>
                                {g.black_country && <CountryFlag code={g.black_country} />}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-2">
                            <div className="flex items-center justify-center gap-2 text-xs font-bold">
                              <div className="leading-4 text-[#dad8d4]">
                                <div>{wScore}</div>
                                <div>{bScore}</div>
                              </div>
                              <span
                                className={`w-4 h-4 rounded-[3px] flex items-center justify-center text-[10px] font-black ${
                                  draw
                                    ? "bg-[#5c5955] text-white"
                                    : won
                                      ? "bg-[#81b64c] text-[#1e1d1b]"
                                      : "bg-[#ca3431] text-white"
                                }`}
                              >
                                {draw ? "=" : won ? "+" : "-"}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center">
                            {hasAcc ? (
                              <Link
                                href={`/analysis?gameId=${g.id}`}
                                className="text-xs font-bold leading-4 text-[#e6e4e0] hover:text-[#81b64c]"
                              >
                                <div>{Number(g.accuracy_white).toFixed(1)}</div>
                                <div>{Number(g.accuracy_black).toFixed(1)}</div>
                              </Link>
                            ) : (
                              <Link
                                href={`/analysis?gameId=${g.id}`}
                                className="inline-block px-3 py-1 rounded bg-[#3a3734] hover:bg-[#494642] text-xs font-bold text-white"
                              >
                                Review
                              </Link>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center text-xs text-[#c7c5c0]">
                            {g.moves_count}
                          </td>
                          <td className="py-3 px-3 text-right text-xs text-[#9e9c98] whitespace-nowrap">
                            {formatProfileDate(g.created_at)}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => void toggleFavorite(g)}
                              aria-label="Favorite game"
                              className={`p-1 transition ${
                                g.is_favorite ? "text-red-400" : "text-[#8b8985] hover:text-white"
                              }`}
                            >
                              <Heart className="w-4 h-4" fill={g.is_favorite ? "currentColor" : "none"} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT SIDEBAR COLUMN: Streak / Summary + Your Theme + Friends */}
        <div className="lg:col-span-4 space-y-5">
          {/* Streak & Player Summary Card */}
          <div className="bg-[#262421] border border-white/10 rounded-md p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded bg-black/25 flex items-center justify-center">
                <Flame className="w-5 h-5 text-amber-400" fill="currentColor" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-white">
                  {streakDays} Day Streak
                </div>
                <div className="text-[11px] text-[#9e9c98]">
                  Active days recorded
                </div>
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded bg-black/25 flex items-center justify-center">
                <LeaderboardPodiumIcon className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-white">
                  {profile.games_played} {profile.games_played === 1 ? "Game" : "Games"}
                </div>
                <div className="text-[11px] text-[#9e9c98]">
                  {profile.wins}W / {profile.draws}D / {profile.losses}L
                </div>
              </div>
            </div>
          </div>

          {/* Your Theme Strip Card matching Screenshot 7 */}
          <button
            type="button"
            onClick={openSettings}
            className="w-full bg-[#262421] border border-white/10 hover:border-white/25 rounded-md p-3.5 flex items-center justify-between gap-3 transition text-left"
          >
            <span className="text-xs font-bold text-[#dad8d4]">Your theme</span>
            <div className="grid grid-cols-4 grid-rows-2 w-28 h-14 rounded overflow-hidden border border-black/40 shrink-0">
              {[
                { bg: "#739552", piece: null },
                { bg: "#ebecd0", piece: { t: "q" as const, c: "b" as const } },
                { bg: "#739552", piece: { t: "b" as const, c: "b" as const } },
                { bg: "#ebecd0", piece: { t: "p" as const, c: "b" as const } },
                { bg: "#ebecd0", piece: null },
                { bg: "#739552", piece: { t: "k" as const, c: "w" as const } },
                { bg: "#ebecd0", piece: { t: "n" as const, c: "w" as const } },
                { bg: "#739552", piece: { t: "r" as const, c: "w" as const } },
              ].map((cell, idx) => (
                <div
                  key={idx}
                  style={{ backgroundColor: cell.bg }}
                  className="flex items-center justify-center p-0.5"
                >
                  {cell.piece && (
                    <ChessPiece
                      type={cell.piece.t}
                      color={cell.piece.c}
                      className="w-full h-full"
                    />
                  )}
                </div>
              ))}
            </div>
          </button>

          {/* Friends Grid Card matching Screenshot 7 */}
          <div className="bg-[#262421] border border-white/10 rounded-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-extrabold text-white">
                Friends <span className="text-[#8b8985] font-semibold text-xs">{friends.length}</span>
              </div>
              <Link href="/social" className="text-xs font-semibold text-[#9e9c98] hover:text-white">
                See all
              </Link>
            </div>

            {friends.length === 0 ? (
              <div className="py-4 text-center space-y-2">
                <p className="text-xs text-[#9e9c98]">No friends added yet.</p>
                <Link
                  href="/social"
                  className="inline-block text-xs font-bold text-[#81b64c] hover:underline"
                >
                  Find Players
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {friends.slice(0, 8).map((f) => (
                  <Link
                    key={f.id}
                    href={`/profile?user=${encodeURIComponent(f.username)}`}
                    title={f.display_name}
                    className="aspect-square rounded overflow-hidden border border-white/10 hover:border-[#81b64c] transition"
                  >
                    <UserAvatar
                      name={f.display_name}
                      avatarColor={f.avatar_color}
                      avatarUrl={f.avatar_url}
                      className="w-full h-full"
                      textClassName="text-sm font-bold text-white"
                    />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-[1060px] mx-auto h-80 rounded-lg bg-[#262421] animate-pulse" />
      }
    >
      <ProfileInner />
    </Suspense>
  );
}

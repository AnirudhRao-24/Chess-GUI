"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Chess } from "chess.js";
import {
  Ban,
  BookOpen,
  Download,
  FileSearch,
  Heart,
  LayoutGrid,
  List,
  Search,
} from "lucide-react";
import {
  ArchiveFolderIcon,
  BlitzIcon,
  BotHeadIcon,
  BulletIcon,
  CoachAvatar,
  RapidClockIcon,
} from "@/components/ChessIcons";
import { ChessPiece } from "@/components/ChessPiece";
import { CountryFlag } from "@/components/CountryFlag";
import { GameRecord } from "@/lib/db";
import { useApp } from "@/components/AppProvider";

type HistoryFilter = "All" | "Favorites" | "Live" | "Daily" | "Bot" | "Coach";
type TimeTypeFilter = "All" | "Rapid" | "Blitz" | "Bullet";
type SortOrder = "latest" | "oldest" | "moves";

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatArchiveDate(raw: string | undefined): string {
  if (!raw) return "";
  const iso = raw.trim().replace(" ", "T");
  const datePart = iso.split("T")[0];
  const parts = datePart.split("-");
  if (parts.length === 3) {
    const year = parts[0];
    const monIdx = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    if (monIdx >= 0 && monIdx < 12 && Number.isFinite(day)) {
      return `${MONTHS_SHORT[monIdx]} ${day}, ${year}`;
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

function formatTimeLabel(tc: string, mode: "live" | "daily" | "bot" | "coach"): string {
  if (mode === "bot") return "Bot";
  if (mode === "coach") return "Coach";
  if (!tc || tc === "untimed") return "10 min";
  if (/^\d+\+0$/.test(tc)) return `${tc.split("+")[0]} min`;
  if (tc.includes("+")) return tc.replace("+", " + ");
  if (tc.endsWith("d")) {
    const n = parseInt(tc, 10);
    return n === 1 ? "1 day" : `${n} days`;
  }
  return tc;
}

function getGuestParticipantKey(): string {
  if (typeof window === "undefined") return "guest";
  const key = "chessclone_guest_participant";
  let stored = window.localStorage.getItem(key);
  if (!stored) {
    stored = `guest:${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, stored);
  }
  return stored;
}

function DailySunIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className}>
      <path
        d="M18 2.5l3.2 4.6 5.4-1.5.5 5.6 5.2 2-2.6 4.9 2.6 4.9-5.2 2-.5 5.6-5.4-1.5L18 33.5l-3.2-4.6-5.4 1.5-.5-5.6-5.2-2 2.6-4.9-2.6-4.9 5.2-2 .5-5.6 5.4 1.5L18 2.5z"
        fill="#F6C844"
      />
      <circle cx="18" cy="18" r="8.2" fill="#E6A81E" />
      <circle cx="18" cy="18" r="6.2" fill="#FBE178" />
    </svg>
  );
}

function MiniBoardThumb({ fen, size = "md" }: { fen: string; size?: "md" | "lg" }) {
  const board = useMemo(() => {
    try {
      return new Chess(fen).board();
    } catch {
      return new Chess().board();
    }
  }, [fen]);

  const boxClass = size === "lg" ? "w-full aspect-square" : "w-[88px] h-[88px] shrink-0";

  return (
    <div
      className={`${boxClass} grid grid-cols-8 grid-rows-8 rounded-[3px] overflow-hidden border border-black/40 select-none`}
    >
      {board.map((row, r) =>
        row.map((sq, c) => {
          const isLight = (r + c) % 2 === 0;
          return (
            <div
              key={`${r}-${c}`}
              style={{ backgroundColor: isLight ? "#ebecd0" : "#739552" }}
              className="flex items-center justify-center p-[0.5px]"
            >
              {sq && (
                <ChessPiece
                  type={sq.type}
                  color={sq.color}
                  className="w-full h-full"
                  styleId="neo"
                />
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

export default function GameHistoryPage() {
  const router = useRouter();
  const { user, loadingUser } = useApp();

  const [dbGames, setDbGames] = useState<GameRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<HistoryFilter>("All");
  const [timeTypeFilter, setTimeTypeFilter] = useState<TimeTypeFilter>("All");
  const [sortOrder, setSortOrder] = useState<SortOrder>("latest");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  useEffect(() => {
    if (loadingUser) return;
    let active = true;
    const pk = encodeURIComponent(getGuestParticipantKey());
    const url = user
      ? `/api/games?userId=${user.id}&limit=100&participantKey=${pk}`
      : `/api/games?guestOnly=1&limit=100&participantKey=${pk}`;

    fetch(url, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { games?: GameRecord[] }) => {
        if (!active) return;
        setDbGames(Array.isArray(d.games) ? d.games : []);
      })
      .catch(() => {
        if (!active) return;
        setDbGames([]);
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadingUser, user]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = dbGames.filter((g) => {
      const m = classifyMode(g);
      if (filterTab === "Favorites" && !g.is_favorite) return false;
      if (filterTab === "Live" && m !== "live") return false;
      if (filterTab === "Daily" && m !== "daily") return false;
      if (filterTab === "Bot" && m !== "bot") return false;
      if (filterTab === "Coach" && m !== "coach") return false;

      if ((filterTab === "All" || filterTab === "Live") && timeTypeFilter !== "All") {
        if (classifySpeed(g.time_control) !== timeTypeFilter) return false;
      }

      if (q) {
        const hay = `${g.white_name} ${g.black_name} ${g.opening_name || ""} ${g.termination || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortOrder === "oldest") {
      return [...list].reverse();
    }
    if (sortOrder === "moves") {
      return [...list].sort((a, b) => (b.moves_count || 0) - (a.moves_count || 0));
    }
    return list;
  }, [dbGames, filterTab, timeTypeFilter, searchQuery, sortOrder]);

  const toggleFavorite = async (game: GameRecord) => {
    const nextFav = !game.is_favorite;
    setDbGames((prev) =>
      prev.map((g) => (g.id === game.id ? { ...g, is_favorite: nextFav } : g))
    );
    try {
      const res = await fetch("/api/games", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId: game.id,
          favorite: nextFav,
          participantKey: getGuestParticipantKey(),
        }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setDbGames((prev) =>
        prev.map((g) => (g.id === game.id ? { ...g, is_favorite: !nextFav } : g))
      );
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((g) => selectedIds.includes(g.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((g) => g.id));
    }
  };

  const handleDownloadPgn = () => {
    const target =
      selectedIds.length > 0
        ? filtered.filter((g) => selectedIds.includes(g.id))
        : filtered;
    if (target.length === 0) return;
    const pgnContent = target.map((g) => g.pgn).join("\n\n");
    const blob = new Blob([pgnContent], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${user?.username || "chessclone"}-games.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleReviewSelected = () => {
    const idToReview = selectedIds[0] ?? filtered[0]?.id;
    if (idToReview) {
      router.push(`/analysis?gameId=${idToReview}`);
    }
  };

  const renderModeIcon = (g: GameRecord) => {
    const m = classifyMode(g);
    if (m === "bot") return <BotHeadIcon className="w-6 h-6" />;
    if (m === "coach") return <CoachAvatar className="w-6 h-6 rounded" />;
    if (m === "daily") return <DailySunIcon className="w-6 h-6" />;
    const speed = classifySpeed(g.time_control);
    if (speed === "Bullet") return <BulletIcon className="w-5 h-5" />;
    if (speed === "Blitz") return <BlitzIcon className="w-5 h-5" />;
    return <RapidClockIcon className="w-5 h-5" />;
  };

  const renderPlayerAvatar = (
    name: string,
    avatarUrl: string | null | undefined,
    isBotOpponent: boolean,
    isCoachOpponent: boolean
  ) => {
    if (isBotOpponent) return <BotHeadIcon className="w-4 h-4 shrink-0" />;
    if (isCoachOpponent) return <CoachAvatar className="w-4 h-4 rounded-[2px] shrink-0" />;
    if (avatarUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={name}
          className="w-4 h-4 rounded-[2px] object-cover shrink-0"
        />
      );
    }
    return (
      <span className="w-4 h-4 rounded-[2px] bg-[#55524d] text-[9px] font-bold text-white flex items-center justify-center shrink-0">
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  };

  const renderEmptyState = () => {
    if (filterTab === "Favorites") {
      return (
        <div className="py-28 px-6 flex flex-col items-center justify-center text-center">
          <Heart className="w-12 h-12 text-[#8b8985] mb-3" strokeWidth={1.8} />
          <div className="text-base font-extrabold text-white">No Favorite Games</div>
          <p className="text-xs text-[#9e9c98] mt-1">
            Select the heart icon next to games to add them as favorites
          </p>
        </div>
      );
    }
    if (filterTab === "Daily") {
      return (
        <div className="py-24 px-6 flex flex-col items-center justify-center text-center">
          <DailySunIcon className="w-12 h-12 mb-3" />
          <div className="text-base font-extrabold text-white">No Daily Games yet.</div>
          <p className="text-xs text-[#9e9c98] mt-1 mb-4">
            Completed Daily games will appear here
          </p>
          <Link
            href="/play/online"
            className="px-5 py-2.5 rounded bg-[#81b64c] hover:bg-[#93c75a] text-white text-xs font-extrabold transition-colors shadow-[0_3px_0_0_#4f7928]"
          >
            Play Daily Chess
          </Link>
        </div>
      );
    }
    if (filterTab === "Coach") {
      return (
        <div className="py-24 px-6 flex flex-col items-center justify-center text-center">
          <CoachAvatar className="w-12 h-12 rounded-md mb-3" />
          <div className="text-base font-extrabold text-white">No Coach Games yet.</div>
          <p className="text-xs text-[#9e9c98] mt-1 mb-4">
            Completed Coach games will appear here
          </p>
          <Link
            href="/play/coach"
            className="px-5 py-2.5 rounded bg-[#81b64c] hover:bg-[#93c75a] text-white text-xs font-extrabold transition-colors shadow-[0_3px_0_0_#4f7928]"
          >
            Play Coach
          </Link>
        </div>
      );
    }
    if (filterTab === "Bot") {
      return (
        <div className="py-24 px-6 flex flex-col items-center justify-center text-center">
          <BotHeadIcon className="w-12 h-12 mb-3" />
          <div className="text-base font-extrabold text-white">No Bot Games yet.</div>
          <p className="text-xs text-[#9e9c98] mt-1 mb-4">
            Completed Bot games will appear here
          </p>
          <Link
            href="/play/computer"
            className="px-5 py-2.5 rounded bg-[#81b64c] hover:bg-[#93c75a] text-white text-xs font-extrabold transition-colors shadow-[0_3px_0_0_#4f7928]"
          >
            Play Bots
          </Link>
        </div>
      );
    }
    return (
      <div className="py-24 px-6 flex flex-col items-center justify-center text-center">
        <ArchiveFolderIcon className="w-12 h-12 mb-3 opacity-85" />
        <div className="text-base font-extrabold text-white">
          {searchQuery ? "No matching games found." : "No Games yet."}
        </div>
        <p className="text-xs text-[#9e9c98] mt-1 mb-4">
          {searchQuery
            ? "Try clearing your search or switching tabs."
            : "Completed Live, Bot, Daily, and Coach games will appear here"}
        </p>
        {!searchQuery && (
          <Link
            href="/play/online"
            className="px-5 py-2.5 rounded bg-[#81b64c] hover:bg-[#93c75a] text-white text-xs font-extrabold transition-colors shadow-[0_3px_0_0_#4f7928]"
          >
            Play Online
          </Link>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-[980px] mx-auto px-2 sm:px-4 py-4 space-y-5">
      {/* Page Title matching Screenshot 1..6 */}
      <div className="flex items-center gap-3">
        <ArchiveFolderIcon className="w-8 h-8 shrink-0" />
        <h1 className="text-[24px] sm:text-[26px] font-extrabold text-white tracking-tight">
          {user ? `${user.display_name}'s Game History` : "Game History"}
        </h1>
      </div>

      {/* Main Dark Panel */}
      <div className="bg-[#262421] rounded-md border border-white/10 shadow-2xl overflow-hidden">
        {/* Top Tab Navigation + Expandable Search Icon */}
        <div className="px-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-6 text-[13px] font-bold">
            {(["All", "Favorites", "Live", "Daily", "Bot", "Coach"] as const).map((tab) => {
              const isActive = filterTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setFilterTab(tab);
                    setSelectedIds([]);
                  }}
                  className={`relative py-3.5 transition-colors ${
                    isActive ? "text-white" : "text-[#9e9c98] hover:text-white"
                  }`}
                >
                  {tab}
                  {isActive && (
                    <span className="absolute left-0 right-0 bottom-0 h-[3px] bg-[#81b64c] rounded-t" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 py-2">
            {searchOpen && (
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search player or opening..."
                className="w-44 sm:w-52 bg-[#312e2b] border border-white/15 rounded px-2.5 py-1 text-xs text-white placeholder-[#8b8985] focus:outline-none focus:border-[#81b64c]"
              />
            )}
            <button
              type="button"
              onClick={() => {
                if (searchOpen && !searchQuery) {
                  setSearchOpen(false);
                } else {
                  setSearchOpen(true);
                }
              }}
              aria-label="Search games"
              className="p-1.5 rounded text-[#c7c5c0] hover:text-white hover:bg-white/5 transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-Toolbar matching Screenshots 1..6 */}
        <div className="px-5 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3 bg-[#21201d]/60">
          <div className="flex items-center gap-4 text-xs">
            {filterTab === "All" || filterTab === "Live" ? (
              <>
                <select
                  value={timeTypeFilter}
                  onChange={(e) => setTimeTypeFilter(e.target.value as TimeTypeFilter)}
                  className="bg-transparent text-[#dad8d4] font-semibold focus:outline-none cursor-pointer hover:text-white"
                >
                  <option value="All" className="bg-[#262421]">
                    {filterTab === "Live"
                      ? `All Live Games (${filtered.length})`
                      : `All Games (${filtered.length})`}
                  </option>
                  <option value="Rapid" className="bg-[#262421]">
                    Rapid
                  </option>
                  <option value="Blitz" className="bg-[#262421]">
                    Blitz
                  </option>
                  <option value="Bullet" className="bg-[#262421]">
                    Bullet
                  </option>
                </select>

                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                  className="bg-transparent text-[#dad8d4] font-semibold focus:outline-none cursor-pointer hover:text-white"
                >
                  <option value="latest" className="bg-[#262421]">
                    Date: Latest First
                  </option>
                  <option value="oldest" className="bg-[#262421]">
                    Date: Oldest First
                  </option>
                  <option value="moves" className="bg-[#262421]">
                    Most Moves
                  </option>
                </select>
              </>
            ) : (
              <span className="text-[#c7c5c0] font-semibold">
                {filtered.length} {filtered.length === 1 ? "Game" : "Games"}
              </span>
            )}
          </div>

          {/* Right Action Bar Icons */}
          <div className="flex items-center gap-2.5 text-[#8b8985]">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              title="Board Grid View"
              className={`p-1 rounded transition-colors ${
                viewMode === "grid" ? "text-white" : "hover:text-[#dad8d4]"
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              title="List View"
              className={`p-1 rounded transition-colors ${
                viewMode === "list" ? "text-white" : "hover:text-[#dad8d4]"
              }`}
            >
              <List className="w-4 h-4" />
            </button>

            <span className="h-4 w-px bg-white/10 mx-0.5" />

            <button
              type="button"
              onClick={handleReviewSelected}
              disabled={filtered.length === 0}
              title="Review Selected Game"
              className="p-1 rounded hover:text-white disabled:opacity-35 transition-colors"
            >
              <FileSearch className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleDownloadPgn}
              disabled={filtered.length === 0}
              title={selectedIds.length > 0 ? "Download Selected PGN" : "Download Filtered PGN"}
              className="p-1 rounded hover:text-white disabled:opacity-35 transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              disabled={selectedIds.length === 0}
              title="Clear Selection"
              className="p-1 rounded hover:text-white disabled:opacity-35 transition-colors"
            >
              <Ban className="w-4 h-4" />
            </button>

            <span className="h-4 w-px bg-white/10 mx-0.5" />

            <input
              type="checkbox"
              checked={allVisibleSelected}
              disabled={filtered.length === 0}
              onChange={toggleSelectAll}
              title="Select all games"
              className="w-3.5 h-3.5 rounded border border-white/25 bg-transparent accent-[#81b64c] cursor-pointer disabled:opacity-35"
            />
          </div>
        </div>

        {/* Body */}
        {loading ? (
          <div className="py-24 text-center text-sm text-[#9e9c98]">Loading game history...</div>
        ) : filtered.length === 0 ? (
          renderEmptyState()
        ) : viewMode === "grid" ? (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((g) => {
              const mode = classifyMode(g);
              const isSelected = selectedIds.includes(g.id);
              const userIsBlack = Boolean(user && g.black_user_id === user.id);
              const userWon =
                (g.result === "1-0" && !userIsBlack) || (g.result === "0-1" && userIsBlack);
              const isDraw = g.result === "1/2-1/2";
              return (
                <div
                  key={g.id}
                  className={`bg-[#312e2b] rounded border p-3 space-y-3 transition-colors ${
                    isSelected ? "border-[#81b64c]" : "border-white/10 hover:border-white/25"
                  }`}
                >
                  <Link href={`/analysis?gameId=${g.id}`} className="block">
                    <MiniBoardThumb fen={g.final_fen} size="lg" />
                  </Link>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {g.white_name} vs {g.black_name}
                      </div>
                      <div className="text-[11px] text-[#9e9c98] truncate">
                        {formatTimeLabel(g.time_control, mode)} · {g.moves_count} moves
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${
                        isDraw
                          ? "bg-white/15 text-white/80"
                          : userWon
                            ? "bg-[#81b64c] text-white"
                            : "bg-[#ca3431] text-white"
                      }`}
                    >
                      {g.result}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                    <Link
                      href={`/analysis?gameId=${g.id}`}
                      className="px-3 py-1 rounded bg-[#3a3734] hover:bg-[#494642] text-xs font-bold text-white"
                    >
                      Review
                    </Link>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(g)}
                      className={`p-1 transition-colors ${
                        g.is_favorite ? "text-red-400" : "text-[#8b8985] hover:text-white"
                      }`}
                      title="Favorite Game"
                    >
                      <Heart className="w-4 h-4" fill={g.is_favorite ? "currentColor" : "none"} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filtered.map((g) => {
              const mode = classifyMode(g);
              const timeLabel = formatTimeLabel(g.time_control, mode);
              const wScore = g.result === "1-0" ? "1" : g.result === "0-1" ? "0" : "½";
              const bScore = g.result === "0-1" ? "1" : g.result === "1-0" ? "0" : "½";

              const userIsBlack = Boolean(user && g.black_user_id === user.id);
              const userWon =
                (g.result === "1-0" && !userIsBlack) || (g.result === "0-1" && userIsBlack);
              const isDraw = g.result === "1/2-1/2";

              const whiteDelta =
                g.white_rating_after != null ? g.white_rating_after - g.white_rating : 0;
              const blackDelta =
                g.black_rating_after != null ? g.black_rating_after - g.black_rating : 0;

              const hasAccuracy = g.accuracy_white != null && g.accuracy_black != null;
              const isSelected = selectedIds.includes(g.id);

              return (
                <div
                  key={g.id}
                  className="px-5 py-4 flex flex-wrap md:flex-nowrap items-center gap-4 hover:bg-white/[0.03] transition-colors"
                >
                  {/* Board Thumbnail */}
                  <Link href={`/analysis?gameId=${g.id}`} className="shrink-0">
                    <MiniBoardThumb fen={g.final_fen} />
                  </Link>

                  {/* Mode Icon & Time Control */}
                  <div className="w-16 flex flex-col items-center justify-center text-center shrink-0">
                    {renderModeIcon(g)}
                    <span className="text-[11px] font-bold text-[#c7c5c0] mt-1">
                      {timeLabel}
                    </span>
                  </div>

                  {/* Players + Opening Footer */}
                  <div className="flex-1 min-w-[230px]">
                    <div className="space-y-1.5 text-xs">
                      {/* White Player */}
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-[2px] bg-[#f2f0ed] inline-block shrink-0" />
                        {renderPlayerAvatar(
                          g.white_name,
                          g.white_avatar_url,
                          mode === "bot" && g.white_user_id == null,
                          mode === "coach" && g.white_user_id == null
                        )}
                        <span className="font-bold text-white">{g.white_name}</span>
                        <span className="text-[#9e9c98] font-medium">({g.white_rating})</span>
                        {g.white_country && <CountryFlag code={g.white_country} />}
                        {whiteDelta !== 0 && (
                          <span
                            className={`font-bold ${
                              whiteDelta > 0 ? "text-[#81b64c]" : "text-[#e05652]"
                            }`}
                          >
                            {whiteDelta > 0 ? `+${whiteDelta}` : whiteDelta}
                          </span>
                        )}
                      </div>

                      {/* Black Player */}
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-[2px] bg-[#524f4b] border border-white/25 inline-block shrink-0" />
                        {renderPlayerAvatar(
                          g.black_name,
                          g.black_avatar_url,
                          mode === "bot" && g.black_user_id == null,
                          mode === "coach" && g.black_user_id == null
                        )}
                        <span className="font-bold text-white">{g.black_name}</span>
                        <span className="text-[#9e9c98] font-medium">({g.black_rating})</span>
                        {g.black_country && <CountryFlag code={g.black_country} />}
                        {blackDelta !== 0 && (
                          <span
                            className={`font-bold ${
                              blackDelta > 0 ? "text-[#81b64c]" : "text-[#e05652]"
                            }`}
                          >
                            {blackDelta > 0 ? `+${blackDelta}` : blackDelta}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Opening + Moves + Termination */}
                    <div className="mt-2.5 pt-2 border-t border-white/[0.06] flex items-center gap-2 text-[11px] text-[#9e9c98]">
                      <BookOpen className="w-3.5 h-3.5 text-[#8b8985] shrink-0" />
                      <span className="truncate">
                        {g.opening_name || "Standard Opening"}
                      </span>
                      <span className="shrink-0 text-[#dad8d4] font-medium">
                        {g.moves_count} moves
                      </span>
                      <span className="shrink-0 capitalize">{g.termination}</span>
                    </div>
                  </div>

                  {/* Score Stack + Result Sign (+ / - / =) */}
                  <div className="w-16 flex items-center justify-center gap-3 shrink-0">
                    <div className="text-right font-bold text-xs leading-5 text-[#dad8d4]">
                      <div>{wScore}</div>
                      <div>{bScore}</div>
                    </div>
                    <span
                      className={`w-4 h-4 rounded-[3px] flex items-center justify-center text-[11px] font-black leading-none ${
                        isDraw
                          ? "bg-[#5c5955] text-white"
                          : userWon
                            ? "bg-[#81b64c] text-[#1e1d1b]"
                            : "bg-[#ca3431] text-white"
                      }`}
                    >
                      {isDraw ? "=" : userWon ? "+" : "-"}
                    </span>
                  </div>

                  {/* Accuracy Numbers or Review Button */}
                  <div className="w-24 flex items-center justify-center shrink-0">
                    {hasAccuracy ? (
                      <Link
                        href={`/analysis?gameId=${g.id}`}
                        className="text-center font-bold text-xs leading-5 text-[#e6e4e0] hover:text-[#81b64c] transition-colors"
                      >
                        <div>{Number(g.accuracy_white).toFixed(1)}</div>
                        <div>{Number(g.accuracy_black).toFixed(1)}</div>
                      </Link>
                    ) : (
                      <Link
                        href={`/analysis?gameId=${g.id}`}
                        className="px-3.5 py-1.5 rounded bg-[#3a3734] hover:bg-[#494642] text-xs font-bold text-white transition-colors"
                      >
                        Review
                      </Link>
                    )}
                  </div>

                  {/* Date + Favorite Heart + Checkbox */}
                  <div className="flex items-center gap-3 shrink-0 ml-auto md:ml-0">
                    <span className="text-xs text-[#9e9c98] w-24 text-right whitespace-nowrap">
                      {formatArchiveDate(g.created_at)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(g)}
                      aria-label="Toggle favorite"
                      className={`p-1 transition-colors ${
                        g.is_favorite ? "text-red-400" : "text-[#8b8985] hover:text-white"
                      }`}
                    >
                      <Heart className="w-4 h-4" fill={g.is_favorite ? "currentColor" : "none"} />
                    </button>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(g.id)}
                      aria-label={`Select game ${g.id}`}
                      className="w-3.5 h-3.5 rounded border border-white/25 bg-transparent accent-[#81b64c] cursor-pointer"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

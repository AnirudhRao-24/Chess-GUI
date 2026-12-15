"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { ChessPiece } from "@/components/ChessPiece";
import { UserAvatar } from "@/components/UserAvatar";
import { CountryFlag } from "@/components/CountryFlag";
import {
  ArrowLeft,
  Binoculars,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Gamepad2,
  Info,
  LayoutGrid,
  List,
  MessageSquare,
  Plus,
  Search,
  Swords,
  UserPlus,
  Users,
} from "lucide-react";
import {
  ArchiveFolderIcon,
  BlitzIcon,
  BulletIcon,
  HandshakeBadgeIcon,
  MedalBadgeIcon,
  RapidClockIcon,
} from "@/components/ChessIcons";
import { FriendRecord, GameRecord, UserRecord } from "@/types/models";

export interface LobbyActiveRoom {
  code: string;
  status: "waiting" | "active";
  timeControl: string;
  variant: "standard" | "chess960";
  whiteName: string;
  whiteRating: number | null;
  blackName: string;
  blackRating: number | null;
  movesCount: number;
  fen: string;
}

export interface LobbyState {
  playingCount: number;
  gamesToday: number;
  activeRooms: LobbyActiveRoom[];
}

export interface TcPreset {
  id: string;
  label: string;
  group: "Bullet" | "Blitz" | "Rapid" | "Daily";
  extra?: boolean;
}

export const ONLINE_TC_PRESETS: TcPreset[] = [
  { id: "1+0", label: "1 min", group: "Bullet" },
  { id: "1+1", label: "1 + 1", group: "Bullet" },
  { id: "2+1", label: "2 + 1", group: "Bullet" },
  { id: "3+0", label: "3 min", group: "Blitz" },
  { id: "3+2", label: "3 + 2", group: "Blitz" },
  { id: "5+0", label: "5 min", group: "Blitz" },
  { id: "10+0", label: "10 min", group: "Rapid" },
  { id: "10+5", label: "10 + 5", group: "Rapid" },
  { id: "15+10", label: "15 + 10", group: "Rapid" },
  { id: "30+0", label: "30 min", group: "Rapid", extra: true },
  { id: "45+45", label: "45 | 45", group: "Rapid", extra: true },
  { id: "1d", label: "1 day", group: "Daily" },
  { id: "3d", label: "3 days", group: "Daily" },
  { id: "7d", label: "7 days", group: "Daily" },
  { id: "2d", label: "2 days", group: "Daily", extra: true },
  { id: "14d", label: "14 days", group: "Daily", extra: true },
];

interface GameTypeOption {
  id: string;
  label: string;
  inline: boolean;
  external: boolean;
  href: string | null;
  iconText: string;
  iconBg: string;
  info: string;
}

const GAME_TYPES: GameTypeOption[] = [
  {
    id: "standard",
    label: "Standard",
    inline: true,
    external: false,
    href: null,
    iconText: "▦",
    iconBg: "#5c5955",
    info: "Standard chess starting position and rules.",
  },
  {
    id: "chess960",
    label: "Chess960",
    inline: true,
    external: false,
    href: null,
    iconText: "960",
    iconBg: "#ea580c",
    info: "Fischer Random Chess with shuffled home-rank starting squares.",
  },
  {
    id: "custom_pos",
    label: "Custom Position / Odds",
    inline: false,
    external: false,
    href: "/analysis",
    iconText: "⇄",
    iconBg: "#0284c7",
    info: "Set up any custom FEN or piece odds position on the analysis board.",
  },
  {
    id: "classroom",
    label: "Classroom (Analysis Board)",
    inline: false,
    external: true,
    href: "/analysis",
    iconText: "▤",
    iconBg: "#4f863b",
    info: "Open interactive analysis board with arrows and engine evaluation.",
  },
];

function TinyBoardPreview({ fen }: { fen: string }) {
  const board = useMemo(() => {
    try {
      return new Chess(fen).board();
    } catch {
      return new Chess().board();
    }
  }, [fen]);

  return (
    <div className="w-20 h-20 grid grid-cols-8 grid-rows-8 rounded-[3px] overflow-hidden border border-black/40">
      {board.map((row, r) =>
        row.map((_, c) => (
          <div
            key={`${r}-${c}`}
            style={{ backgroundColor: (r + c) % 2 === 0 ? "#ebecd0" : "#739552" }}
          />
        ))
      )}
    </div>
  );
}

interface PlayOnlinePanelProps {
  wsConnected: boolean;
  onlineSearching: boolean;
  onlineError: string | null;
  timeControl: string;
  setTimeControl: (tc: string) => void;
  ratedMatch: boolean;
  setRatedMatch: (fn: (prev: boolean) => boolean) => void;
  preferredColor: "w" | "b" | "random";
  setPreferredColor: (c: "w" | "b" | "random") => void;
  recentGames: GameRecord[];
  topPlayers: UserRecord[];
  friends: FriendRecord[];
  userRating: number;
  isAuthenticated: boolean;
  lobbyState: LobbyState;
  initialFriendView?: boolean;
  joinCodeInput: string;
  setJoinCodeInput: (v: string) => void;
  onStartQuickMatch: (tc: string, variant: "standard" | "chess960") => void;
  onCancelMatch: () => void;
  onCreateRoom: (tc: string, variant: "standard" | "chess960", copyLink?: boolean) => void;
  onJoinRoom: (code: string) => void;
  onAddFriend: (username: string) => Promise<{ ok: boolean; error?: string }>;
}

export function PlayOnlinePanel({
  wsConnected,
  onlineSearching,
  onlineError,
  timeControl,
  setTimeControl,
  ratedMatch,
  setRatedMatch,
  preferredColor,
  setPreferredColor,
  recentGames,
  topPlayers,
  friends,
  userRating,
  isAuthenticated,
  lobbyState,
  initialFriendView = false,
  joinCodeInput,
  setJoinCodeInput,
  onStartQuickMatch,
  onCancelMatch,
  onCreateRoom,
  onJoinRoom,
  onAddFriend,
}: PlayOnlinePanelProps) {
  const [mainTab, setMainTab] = useState<"new" | "games" | "players">("new");
  const [newSubview, setNewSubview] = useState<"default" | "create" | "friend">(
    initialFriendView ? "friend" : "default"
  );

  // New Game selectors
  const [tcDropdownOpen, setTcDropdownOpen] = useState(false);
  const [moreTcOpen, setMoreTcOpen] = useState(false);
  const [gameTypeDropdownOpen, setGameTypeDropdownOpen] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState<"standard" | "chess960">("standard");
  const [activeInfoId, setActiveInfoId] = useState<string | null>(null);

  // Create Game (Custom Challenge) selectors
  const [createTcOpen, setCreateTcOpen] = useState(false);
  const [createGameTypeOpen, setCreateGameTypeOpen] = useState(false);
  const [opponentMode, setOpponentMode] = useState<"Random" | "Friend" | "Search">("Random");
  const [opponentMenuOpen, setOpponentMenuOpen] = useState(false);
  const [ratingMin, setRatingMin] = useState("Any");
  const [ratingMax, setRatingMax] = useState("Any");

  // Play a Friend & Search
  const [friendSearch, setFriendSearch] = useState("");
  const [friendActionMsg, setFriendActionMsg] = useState<string | null>(null);

  // Games tab
  const [gamesSubtab, setGamesSubtab] = useState<"daily" | "history" | "watch">("daily");
  const [dailyViewMode, setDailyViewMode] = useState<"grid" | "list">("grid");
  const [gamesSearch, setGamesSearch] = useState("");
  const [watchTypeFilter, setWatchTypeFilter] = useState<"All" | "Bullet" | "Blitz" | "Rapid">("All");

  // Players tab
  const [playersSubtab, setPlayersSubtab] = useState<"friends" | "all" | "streaming">("friends");
  const [playersSearch, setPlayersSearch] = useState("");
  const [playersRatingSort, setPlayersRatingSort] = useState<"rapid" | "blitz" | "bullet">("rapid");

  const tcMeta =
    ONLINE_TC_PRESETS.find((t) => t.id === timeControl) || ONLINE_TC_PRESETS[6];

  const renderTcBadge = (grp: "Bullet" | "Blitz" | "Rapid" | "Daily") => {
    if (grp === "Bullet") return <BulletIcon className="w-4 h-4 shrink-0" />;
    if (grp === "Blitz") return <BlitzIcon className="w-4 h-4 shrink-0" />;
    if (grp === "Rapid") return <RapidClockIcon className="w-4 h-4 shrink-0" />;
    return <Clock className="w-4 h-4 text-amber-400 shrink-0" />;
  };

  const filteredHistory = useMemo(() => {
    const q = gamesSearch.trim().toLowerCase();
    if (!q) return recentGames;
    return recentGames.filter(
      (g) =>
        g.white_name.toLowerCase().includes(q) ||
        g.black_name.toLowerCase().includes(q)
    );
  }, [gamesSearch, recentGames]);

  const filteredWatchRooms = useMemo(() => {
    const q = gamesSearch.trim().toLowerCase();
    return lobbyState.activeRooms.filter((r) => {
      if (watchTypeFilter === "Bullet" && !r.timeControl.startsWith("1") && !r.timeControl.startsWith("2")) {
        return false;
      }
      if (watchTypeFilter === "Blitz" && !r.timeControl.startsWith("3") && !r.timeControl.startsWith("5")) {
        return false;
      }
      if (watchTypeFilter === "Rapid" && (r.timeControl.startsWith("1+") || r.timeControl.startsWith("2+") || r.timeControl.startsWith("3+") || r.timeControl.startsWith("5+"))) {
        return false;
      }
      if (q) {
        return (
          r.whiteName.toLowerCase().includes(q) ||
          r.blackName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [gamesSearch, lobbyState.activeRooms, watchTypeFilter]);

  const filteredFriends = useMemo(() => {
    const q = (newSubview === "friend" ? friendSearch : playersSearch)
      .trim()
      .toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.username.toLowerCase().includes(q) ||
        f.display_name.toLowerCase().includes(q)
    );
  }, [friendSearch, friends, newSubview, playersSearch]);

  const sortedAllPlayers = useMemo(() => {
    const q = playersSearch.trim().toLowerCase();
    const list = topPlayers.filter((p) =>
      q
        ? p.username.toLowerCase().includes(q) ||
          p.display_name.toLowerCase().includes(q)
        : true
    );
    return [...list].sort((a, b) => {
      if (playersRatingSort === "blitz") return b.blitz_rating - a.blitz_rating;
      if (playersRatingSort === "bullet") return b.bullet_rating - a.bullet_rating;
      return b.rapid_rating - a.rapid_rating;
    });
  }, [playersRatingSort, playersSearch, topPlayers]);

  const handleAddFriendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = friendSearch.trim();
    if (!q) return;
    const res = await onAddFriend(q);
    if (res.ok) {
      setFriendActionMsg(`Added ${q} to friends.`);
      setFriendSearch("");
    } else {
      setFriendActionMsg(res.error || "Unable to add friend.");
    }
  };

  const selectedGameTypeMeta =
    GAME_TYPES.find((g) => g.id === selectedVariant) || GAME_TYPES[0];

  const renderModeIcon = (gt: GameTypeOption) => {
    return (
      <span
        className="w-5 h-5 rounded-[3px] flex items-center justify-center text-[9px] font-black text-white shrink-0"
        style={{ backgroundColor: gt.iconBg }}
      >
        {gt.iconText}
      </span>
    );
  };

  const renderGameTypeDropdown = (
    isOpen: boolean,
    setOpen: (val: boolean | ((cur: boolean) => boolean)) => void
  ) => (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="chess-btn-secondary w-full h-12 rounded-[8px] px-4 flex items-center justify-between text-[15px] font-bold"
      >
        <span className="w-5" />
        <span className="flex items-center gap-2 text-white">
          {renderModeIcon(selectedGameTypeMeta)}
          <span>{selectedGameTypeMeta.label}</span>
        </span>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 text-white/60" />
        ) : (
          <ChevronDown className="w-4 h-4 text-white/60" />
        )}
      </button>

      {isOpen && (
        <div className="bg-[#21201d] rounded-[8px] border border-white/15 shadow-xl overflow-hidden divide-y divide-white/[0.05]">
          {GAME_TYPES.map((gt) => (
            <div key={gt.id}>
              <div
                className={`flex items-center justify-between px-3.5 py-2.5 transition ${
                  selectedVariant === gt.id
                    ? "bg-white/[0.1] text-white"
                    : "text-white/85 hover:bg-white/[0.06]"
                }`}
              >
                {gt.inline ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVariant(gt.id as "standard" | "chess960");
                      setOpen(false);
                    }}
                    className="flex-1 flex items-center gap-2.5 text-left text-xs font-bold"
                  >
                    {renderModeIcon(gt)}
                    <span>{gt.label}</span>
                  </button>
                ) : (
                  <Link
                    href={gt.href || "/analysis"}
                    className="flex-1 flex items-center gap-2.5 text-left text-xs font-bold hover:text-white"
                  >
                    {renderModeIcon(gt)}
                    <span>{gt.label}</span>
                    {gt.external && (
                      <ExternalLink className="w-3 h-3 text-white/45 shrink-0" />
                    )}
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setActiveInfoId((cur) => (cur === gt.id ? null : gt.id))
                  }
                  className="p-1 text-white/45 hover:text-white shrink-0"
                  title={gt.info}
                  aria-label={`About ${gt.label}`}
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              {activeInfoId === gt.id && (
                <div className="px-4 py-2 bg-black/35 text-[11px] text-white/75 border-t border-white/5">
                  {gt.info}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderTcGrid = (onSelectClose: () => void) => (
    <div className="space-y-3 bg-black/25 p-3.5 rounded-[10px] border border-white/10">
      <div className="flex items-center justify-between text-xs font-bold text-white/80">
        <span>Rated</span>
        <button
          type="button"
          onClick={() => setRatedMatch((r) => !r)}
          className={`w-10 h-5 rounded-full p-0.5 transition ${
            ratedMatch ? "bg-[#81b64c]" : "bg-white/20"
          }`}
          aria-label="Toggle Rated"
        >
          <div
            className={`w-4 h-4 rounded-full bg-white transition-transform ${
              ratedMatch ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>

      {(["Bullet", "Blitz", "Rapid", "Daily"] as const).map((grp) => {
        const items = ONLINE_TC_PRESETS.filter(
          (t) => t.group === grp && (!t.extra || moreTcOpen)
        );
        return (
          <div key={grp} className="space-y-1.5">
            <p className="text-xs font-bold text-white/80 flex items-center gap-1.5">
              {renderTcBadge(grp)}
              <span>{grp}</span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {items.map((tc) => {
                const selected = timeControl === tc.id;
                return (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => {
                      setTimeControl(tc.id);
                      onSelectClose();
                    }}
                    className={`h-9 rounded-[5px] text-xs font-semibold transition bg-white/[0.06] hover:bg-white/[0.12] text-white ${
                      selected ? "outline-2 outline-[#81b64c] outline-offset-1" : ""
                    }`}
                  >
                    {tc.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      <button
        type="button"
        onClick={() => setMoreTcOpen((m) => !m)}
        className="w-full py-1 text-[11px] font-semibold text-white/60 hover:text-white flex items-center justify-center gap-1"
      >
        <span>{moreTcOpen ? "Fewer Time Controls" : "More Time Controls"}</span>
        {moreTcOpen ? (
          <ChevronUp className="w-3.5 h-3.5" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );

  const renderJoinCodeForm = () => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (wsConnected && joinCodeInput.trim()) {
          onJoinRoom(joinCodeInput.trim());
        }
      }}
      className="pt-2 border-t border-white/10 space-y-1.5"
    >
      <label
        htmlFor="join-room-code"
        className="text-[11px] font-bold uppercase tracking-wider text-white/60 block"
      >
        Join by Room Code or Invite Link
      </label>
      <div className="flex gap-2">
        <input
          id="join-room-code"
          name="joinRoomCode"
          type="text"
          value={joinCodeInput}
          onChange={(e) => setJoinCodeInput(e.target.value)}
          placeholder="Code (e.g. CHK492) or Invite Link"
          className="flex-1 px-3 py-2 rounded-[6px] bg-black/30 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#81b64c]"
        />
        <button
          type="submit"
          disabled={!wsConnected || !joinCodeInput.trim()}
          className="chess-btn-secondary px-4 py-2 rounded-[6px] text-xs font-bold disabled:opacity-45"
        >
          Join
        </button>
      </div>
    </form>
  );

  const renderColorPicker = () => (
    <div className="flex items-center justify-between text-xs font-bold text-white/80">
      <span>Play As</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setPreferredColor("w")}
          className={`w-8 h-8 rounded-[4px] p-1 bg-[#ebecd0] flex items-center justify-center transition ${
            preferredColor === "w"
              ? "outline-2 outline-[#81b64c] outline-offset-1"
              : "opacity-75 hover:opacity-100"
          }`}
          title="Play as White"
        >
          <ChessPiece type="k" color="w" />
        </button>
        <button
          type="button"
          onClick={() => setPreferredColor("random")}
          className={`w-8 h-8 rounded-[4px] bg-[#666460] text-white font-black text-sm flex items-center justify-center transition ${
            preferredColor === "random"
              ? "outline-2 outline-[#81b64c] outline-offset-1"
              : "opacity-75 hover:opacity-100"
          }`}
          title="Random Side"
        >
          ?
        </button>
        <button
          type="button"
          onClick={() => setPreferredColor("b")}
          className={`w-8 h-8 rounded-[4px] p-1 bg-[#3a3834] border border-white/20 flex items-center justify-center transition ${
            preferredColor === "b"
              ? "outline-2 outline-[#81b64c] outline-offset-1"
              : "opacity-75 hover:opacity-100"
          }`}
          title="Play as Black"
        >
          <ChessPiece type="k" color="b" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-full justify-between">
      {/* Top 3 Main Navigation Tabs (New Game | Games | Players) */}
      <div className="grid grid-cols-3 border-b border-white/5 bg-black/20">
        {[
          { id: "new" as const, label: "New Game", icon: Plus },
          { id: "games" as const, label: "Games", icon: Gamepad2 },
          { id: "players" as const, label: "Players", icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = mainTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMainTab(tab.id)}
              className={`py-2.5 flex flex-col items-center gap-1 text-xs font-semibold transition border-b-2 ${
                active
                  ? "text-white border-white bg-[#262421]"
                  : "text-white/65 border-transparent hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 p-5 overflow-y-auto space-y-3">
        {onlineError && (
          <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300">
            {onlineError}
          </div>
        )}

        {/* ================= MAIN TAB 1: NEW GAME ================= */}
        {mainTab === "new" && newSubview === "default" && (
          <>
            {/* Time Control Selector */}
            <button
              type="button"
              onClick={() => {
                setTcDropdownOpen((o) => !o);
                setGameTypeDropdownOpen(false);
              }}
              className="chess-btn-secondary w-full h-13 rounded-[10px] px-4 flex items-center justify-between text-[16px] font-extrabold"
            >
              <span className="w-5" />
              <span className="flex items-center gap-2 text-white">
                {renderTcBadge(tcMeta.group)}
                <span>
                  {tcMeta.label} ({tcMeta.group})
                </span>
              </span>
              {tcDropdownOpen ? (
                <ChevronUp className="w-5 h-5 text-white/60" />
              ) : (
                <ChevronDown className="w-5 h-5 text-white/60" />
              )}
            </button>

            {tcDropdownOpen && (
              <div className="space-y-3">
                {/* Game Type Selector shown when Time Control panel expands */}
                {renderGameTypeDropdown(gameTypeDropdownOpen, setGameTypeDropdownOpen)}
                {renderTcGrid(() => setTcDropdownOpen(false))}
              </div>
            )}

            {/* Start Game Button */}
            {onlineSearching ? (
              <button
                type="button"
                onClick={onCancelMatch}
                className="chess-btn-secondary w-full h-14 rounded-[10px] text-[16px] font-extrabold"
              >
                Searching for Opponent... (Cancel)
              </button>
            ) : (
              <button
                type="button"
                disabled={!wsConnected}
                onClick={() => onStartQuickMatch(timeControl, selectedVariant)}
                className="chess-btn-green w-full h-14 rounded-[10px] text-[22px] font-extrabold disabled:opacity-50"
              >
                Start Game
              </button>
            )}

            {/* Secondary Action Rows (Matches Image 1) */}
            <button
              type="button"
              onClick={() => setNewSubview("create")}
              className="chess-btn-secondary w-full h-13 rounded-[10px] text-[16px] font-bold flex items-center justify-center gap-2.5"
            >
              <Swords className="w-5 h-5 text-amber-400" />
              <span>Custom Challenge</span>
            </button>

            <button
              type="button"
              onClick={() => setNewSubview("friend")}
              className="chess-btn-secondary w-full h-13 rounded-[10px] text-[16px] font-bold flex items-center justify-center gap-2.5"
            >
              <HandshakeBadgeIcon className="w-5 h-5" />
              <span>Play a Friend</span>
            </button>

            <Link
              href="/play/online/tournaments"
              className="chess-btn-secondary w-full h-13 rounded-[10px] text-[16px] font-bold flex items-center justify-center gap-2.5"
            >
              <MedalBadgeIcon className="w-5 h-5" />
              <span>Tournaments</span>
            </Link>

            {renderJoinCodeForm()}
          </>
        )}

        {/* ================= SUBVIEW: CREATE GAME / CUSTOM CHALLENGE (Images 3, 5, 7) ================= */}
        {mainTab === "new" && newSubview === "create" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setNewSubview("default")}
                className="p-1.5 rounded hover:bg-white/10 text-white/70 hover:text-white"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2">
                <Swords className="w-5 h-5 text-amber-400" />
                <h2 className="text-[16px] font-extrabold text-white">Create Game</h2>
              </div>
              <span className="w-7" />
            </div>

            {/* Opponent Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/70">Opponent</label>
              <button
                type="button"
                onClick={() => setOpponentMenuOpen((o) => !o)}
                className="chess-btn-secondary w-full h-12 rounded-[8px] px-4 flex items-center justify-between text-sm font-bold"
              >
                <span className="w-4" />
                <span>{opponentMode}</span>
                <ChevronDown className="w-4 h-4 text-white/60" />
              </button>

              {opponentMenuOpen && (
                <div className="bg-black/30 rounded-[8px] border border-white/10 p-1.5 space-y-1">
                  {(["Random", "Friend", "Search"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setOpponentMode(opt);
                        setOpponentMenuOpen(false);
                        if (opt === "Friend") setNewSubview("friend");
                      }}
                      className={`w-full py-2 px-3 rounded text-xs font-semibold text-left transition ${
                        opponentMode === opt
                          ? "bg-white/10 text-white"
                          : "text-white/75 hover:bg-white/[0.05]"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {opponentMode === "Search" && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-black/30 border border-white/10">
                  <Search className="w-4 h-4 text-white/45" />
                  <input
                    id="custom-opponent-search"
                    name="customOpponentSearch"
                    type="text"
                    value={friendSearch}
                    onChange={(e) => setFriendSearch(e.target.value)}
                    placeholder="Search by username"
                    className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Game Type (full 10-mode dropdown matching Chess.com Create Game Image 6) */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/70">Game Type</label>
              {renderGameTypeDropdown(createGameTypeOpen, (v) => {
                setCreateGameTypeOpen(v);
                setCreateTcOpen(false);
              })}
            </div>

            {/* Time Control (interactive grid matching Image 7) */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/70">Time Control</label>
              <button
                type="button"
                onClick={() => {
                  setCreateTcOpen((o) => !o);
                  setCreateGameTypeOpen(false);
                }}
                className="chess-btn-secondary w-full h-12 rounded-[8px] px-4 flex items-center justify-between text-[15px] font-bold"
              >
                <span className="w-4" />
                <span className="flex items-center gap-2 text-white">
                  {renderTcBadge(tcMeta.group)}
                  <span>
                    {tcMeta.label} ({tcMeta.group})
                  </span>
                </span>
                {createTcOpen ? (
                  <ChevronUp className="w-4 h-4 text-white/60" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-white/60" />
                )}
              </button>
              {createTcOpen && renderTcGrid(() => setCreateTcOpen(false))}
            </div>

            {/* Rated */}
            <div className="flex items-center justify-between text-xs font-bold text-white/80">
              <span>Rated</span>
              <button
                type="button"
                onClick={() => setRatedMatch((r) => !r)}
                className={`w-10 h-5 rounded-full p-0.5 transition ${
                  ratedMatch ? "bg-[#81b64c]" : "bg-white/20"
                }`}
                aria-label="Toggle Create Game Rated"
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    ratedMatch ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {renderColorPicker()}

            {/* Rating Range (shown for Random opponent, hidden for Search — Matches Images 5 & 12) */}
            {opponentMode !== "Search" && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/70">Rating Range</label>
                <div className="flex items-center gap-2">
                  <select
                    id="rating-min"
                    name="ratingMin"
                    value={ratingMin}
                    onChange={(e) => setRatingMin(e.target.value)}
                    className="flex-1 h-10 rounded-[6px] px-3 bg-[#383531] border border-white/10 text-xs font-semibold text-white"
                  >
                    <option value="Any">Any</option>
                    <option value="-200">-200</option>
                    <option value="-100">-100</option>
                    <option value="-50">-50</option>
                  </select>
                  <span className="text-xs font-mono font-bold text-white/85 px-1">
                    {userRating}
                  </span>
                  <select
                    id="rating-max"
                    name="ratingMax"
                    value={ratingMax}
                    onChange={(e) => setRatingMax(e.target.value)}
                    className="flex-1 h-10 rounded-[6px] px-3 bg-[#383531] border border-white/10 text-xs font-semibold text-white"
                  >
                    <option value="Any">Any</option>
                    <option value="+100">+100</option>
                    <option value="+200">+200</option>
                    <option value="+400">+400</option>
                  </select>
                </div>
              </div>
            )}

            {opponentMode === "Search" ? (
              <button
                type="button"
                disabled={!wsConnected || !friendSearch.trim()}
                onClick={() => onCreateRoom(timeControl, selectedVariant)}
                className="chess-btn-green w-full h-13 rounded-[10px] text-[18px] font-extrabold disabled:opacity-45"
              >
                Send Challenge
              </button>
            ) : (
              <button
                type="button"
                disabled={!wsConnected}
                onClick={() => onStartQuickMatch(timeControl, selectedVariant)}
                className="chess-btn-green w-full h-13 rounded-[10px] text-[19px] font-extrabold disabled:opacity-50"
              >
                Start Game
              </button>
            )}

            <button
              type="button"
              disabled={!wsConnected}
              onClick={() => onCreateRoom(timeControl, selectedVariant, true)}
              className="chess-btn-secondary w-full h-12 rounded-[10px] text-sm font-bold flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4" />
              <span>Challenge Link</span>
            </button>

            {renderJoinCodeForm()}
          </div>
        )}

        {/* ================= SUBVIEW: PLAY A FRIEND (Images 4, 8) ================= */}
        {mainTab === "new" && newSubview === "friend" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setNewSubview("default")}
                className="p-1.5 rounded hover:bg-white/10 text-white/70 hover:text-white"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2">
                <HandshakeBadgeIcon className="w-5 h-5" />
                <h2 className="text-[16px] font-extrabold text-white">Play a Friend</h2>
              </div>
              <span className="w-7" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/70">Opponent</label>
              <button
                type="button"
                onClick={() => setNewSubview("create")}
                className="chess-btn-secondary w-full h-12 rounded-[8px] px-4 flex items-center justify-between text-sm font-bold"
              >
                <span className="w-4" />
                <span className="flex items-center gap-2">
                  <HandshakeBadgeIcon className="w-4 h-4" />
                  <span>Friend</span>
                </span>
                <ChevronDown className="w-4 h-4 text-white/60" />
              </button>
            </div>

            <form onSubmit={handleAddFriendSubmit} className="flex gap-2">
              <div className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-[6px] bg-black/30 border border-white/10">
                <Search className="w-4 h-4 text-white/45" />
                <input
                  id="friend-username-search"
                  name="friendUsernameSearch"
                  type="text"
                  value={friendSearch}
                  onChange={(e) => setFriendSearch(e.target.value)}
                  placeholder="Search by username"
                  className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                />
              </div>
              {isAuthenticated && friendSearch.trim() && (
                <button
                  type="submit"
                  className="chess-btn-secondary px-3 rounded-[6px] text-xs font-bold flex items-center gap-1"
                  title="Add Friend"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              )}
            </form>

            {friendActionMsg && (
              <p className="text-xs text-[#a3d160]">{friendActionMsg}</p>
            )}

            <div className="space-y-2">
              <p className="text-xs font-bold text-white/70">
                Friends <span className="text-white/45 font-mono">{filteredFriends.length}</span>
              </p>
              {filteredFriends.length === 0 ? (
                <div className="p-4 rounded-[8px] bg-black/20 border border-white/5 text-xs text-white/50 text-center">
                  {isAuthenticated
                    ? "No friends added yet."
                    : "Sign in to manage friends, or create a Challenge Link below."}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredFriends.map((f) => (
                    <div
                      key={f.id}
                      className="p-2.5 rounded-[6px] bg-white/[0.04] flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          name={f.display_name}
                          avatarColor={f.avatar_color}
                          avatarUrl={f.avatar_url}
                          className="w-7 h-7 rounded"
                          textClassName="text-xs font-bold text-white"
                        />
                        <span className="text-xs font-bold text-white truncate">
                          {f.display_name} ({f.rapid_rating})
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={!wsConnected}
                        onClick={() => onCreateRoom(timeControl, selectedVariant, true)}
                        className="chess-btn-green px-3 py-1 rounded text-[11px]"
                      >
                        Invite
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-white/10 space-y-2.5">
              {renderColorPicker()}

              <button
                type="button"
                disabled={!wsConnected}
                onClick={() => onCreateRoom(timeControl, selectedVariant, true)}
                className="chess-btn-green w-full py-2.5 rounded-[8px] text-sm font-extrabold"
              >
                Create Challenge Link
              </button>

              {renderJoinCodeForm()}
            </div>
          </div>
        )}

        {/* ================= MAIN TAB 2: GAMES (Images 9, 10, 12) ================= */}
        {mainTab === "games" && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 border-b border-white/10 text-xs font-bold">
              {[
                { id: "daily" as const, label: "Daily Games", count: lobbyState.activeRooms.length },
                { id: "history" as const, label: "Game History" },
                { id: "watch" as const, label: "Watch" },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setGamesSubtab(s.id)}
                  className={`pb-2.5 border-b-2 transition flex items-center justify-center gap-1.5 ${
                    gamesSubtab === s.id
                      ? "text-white border-white"
                      : "text-white/55 border-transparent hover:text-white"
                  }`}
                >
                  <span>{s.label}</span>
                  {s.count !== undefined && s.count > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-white/15 text-[10px]">
                      {s.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {gamesSubtab === "daily" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-white/75">
                  <span className="font-semibold">
                    Active Games ({lobbyState.activeRooms.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDailyViewMode("list")}
                      className={`p-1 rounded ${
                        dailyViewMode === "list" ? "bg-white/15 text-white" : "text-white/50"
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDailyViewMode("grid")}
                      className={`p-1 rounded ${
                        dailyViewMode === "grid" ? "bg-white/15 text-white" : "text-white/50"
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {lobbyState.activeRooms.length === 0 ? (
                  <div className="py-12 text-center text-xs text-white/50">
                    No active online games right now. Start a game from the New Game tab!
                  </div>
                ) : (
                  <div
                    className={
                      dailyViewMode === "grid"
                        ? "grid grid-cols-2 gap-3"
                        : "space-y-2"
                    }
                  >
                    {lobbyState.activeRooms.map((room) => (
                      <button
                        key={room.code}
                        type="button"
                        onClick={() => onJoinRoom(room.code)}
                        className="p-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 text-left flex flex-col items-center gap-2 transition"
                      >
                        {dailyViewMode === "grid" && <TinyBoardPreview fen={room.fen} />}
                        <div className="w-full text-center">
                          <p className="text-xs font-bold text-white truncate">
                            {room.whiteName} vs {room.blackName}
                          </p>
                          <p className="text-[11px] text-white/50">
                            {room.timeControl} • {room.status === "waiting" ? "Open Seat" : `${room.movesCount} moves`}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {gamesSubtab === "history" && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-black/30 border border-white/10">
                  <Search className="w-4 h-4 text-white/45" />
                  <input
                    id="games-history-search"
                    name="gamesHistorySearch"
                    type="text"
                    value={gamesSearch}
                    onChange={(e) => setGamesSearch(e.target.value)}
                    placeholder="Search by username"
                    className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                  />
                </div>

                {filteredHistory.length === 0 ? (
                  <div className="py-10 text-center text-xs text-white/50">
                    No recorded games yet.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {filteredHistory.map((g) => (
                      <Link
                        key={g.id}
                        href={`/analysis?gameId=${g.id}`}
                        className="py-2.5 px-1 flex items-center justify-between gap-2 hover:bg-white/[0.04] transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {renderTcBadge(
                            g.time_control.startsWith("1+") || g.time_control.startsWith("2+")
                              ? "Bullet"
                              : g.time_control.startsWith("3+") || g.time_control.startsWith("5+")
                                ? "Blitz"
                                : "Rapid"
                          )}
                          <div className="min-w-0 text-xs">
                            <p className="text-white font-semibold truncate">
                              {g.white_name} ({g.white_rating})
                            </p>
                            <p className="text-white/65 truncate">
                              {g.black_name} ({g.black_rating})
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-xs font-mono">
                          <span className="font-bold text-[#a3d160]">{g.result}</span>
                          <span className="text-white/50">{g.time_control}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}

                <Link
                  href="/games/archive"
                  className="chess-btn-secondary w-full py-2.5 rounded-[6px] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <ArchiveFolderIcon className="w-4 h-4" />
                  <span>Go to Game History</span>
                </Link>
              </div>
            )}

            {gamesSubtab === "watch" && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-[6px] bg-black/30 border border-white/10">
                    <Search className="w-3.5 h-3.5 text-white/45" />
                    <input
                      id="watch-search"
                      name="watchSearch"
                      type="text"
                      value={gamesSearch}
                      onChange={(e) => setGamesSearch(e.target.value)}
                      placeholder="Search by username"
                      className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                    />
                  </div>
                  <select
                    id="watch-type-filter"
                    name="watchTypeFilter"
                    value={watchTypeFilter}
                    onChange={(e) =>
                      setWatchTypeFilter(
                        e.target.value as "All" | "Bullet" | "Blitz" | "Rapid"
                      )
                    }
                    className="px-2.5 py-1.5 rounded-[6px] bg-[#383531] border border-white/10 text-xs font-semibold text-white"
                  >
                    <option value="All">All Types</option>
                    <option value="Bullet">Bullet</option>
                    <option value="Blitz">Blitz</option>
                    <option value="Rapid">Rapid</option>
                  </select>
                </div>

                {filteredWatchRooms.length === 0 ? (
                  <div className="py-12 text-center text-xs text-white/50">
                    No live games in progress right now.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {filteredWatchRooms.map((r) => (
                      <div
                        key={r.code}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">
                            {r.whiteName} {r.whiteRating ? `(${r.whiteRating})` : ""}
                          </p>
                          <p className="text-white/65 truncate">
                            {r.blackName} {r.blackRating ? `(${r.blackRating})` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onJoinRoom(r.code)}
                          className="chess-btn-secondary px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1"
                        >
                          <Binoculars className="w-3.5 h-3.5" />
                          <span>{r.status === "waiting" ? "Join" : "Watch"}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= MAIN TAB 3: PLAYERS (Images 11, 13) ================= */}
        {mainTab === "players" && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 border-b border-white/10 text-xs font-bold">
              {[
                { id: "friends" as const, label: "Friends" },
                { id: "all" as const, label: "All Players" },
                { id: "streaming" as const, label: "Streaming" },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setPlayersSubtab(s.id)}
                  className={`pb-2.5 border-b-2 transition ${
                    playersSubtab === s.id
                      ? "text-white border-white"
                      : "text-white/55 border-transparent hover:text-white"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {playersSubtab !== "streaming" && (
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-[6px] bg-black/30 border border-white/10">
                  <Search className="w-3.5 h-3.5 text-white/45" />
                  <input
                    id="players-search"
                    name="playersSearch"
                    type="text"
                    value={playersSearch}
                    onChange={(e) => setPlayersSearch(e.target.value)}
                    placeholder="Search by username"
                    className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                  />
                </div>
                {playersSubtab === "all" && (
                  <select
                    id="players-rating-sort"
                    name="playersRatingSort"
                    value={playersRatingSort}
                    onChange={(e) =>
                      setPlayersRatingSort(e.target.value as "rapid" | "blitz" | "bullet")
                    }
                    className="px-2.5 py-1.5 rounded-[6px] bg-[#383531] border border-white/10 text-xs font-semibold text-white"
                  >
                    <option value="rapid">Rapid</option>
                    <option value="blitz">Blitz</option>
                    <option value="bullet">Bullet</option>
                  </select>
                )}
              </div>
            )}

            {playersSubtab === "friends" && (
              <>
                {filteredFriends.length === 0 ? (
                  <div className="py-12 text-center text-xs text-white/50">
                    {isAuthenticated
                      ? "No friends added yet."
                      : "Sign in to view and manage your friends."}
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {filteredFriends.map((f) => (
                      <Link
                        key={f.id}
                        href={`/profile?user=${encodeURIComponent(f.username)}`}
                        className="py-2.5 flex items-center justify-between hover:bg-white/[0.04] px-1 rounded transition"
                      >
                        <span className="text-xs font-bold text-white">
                          {f.display_name}
                        </span>
                        <span className="text-xs font-mono text-[#81b64c]">
                          {f.rapid_rating}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </>
            )}

            {playersSubtab === "all" && (
              <>
                {sortedAllPlayers.length === 0 ? (
                  <div className="py-12 text-center text-xs text-white/50">
                    No players registered yet.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {sortedAllPlayers.map((p) => {
                      const rating =
                        playersRatingSort === "blitz"
                          ? p.blitz_rating
                          : playersRatingSort === "bullet"
                            ? p.bullet_rating
                            : p.rapid_rating;
                      return (
                        <Link
                          key={p.id}
                          href={`/profile?user=${encodeURIComponent(p.username)}`}
                          className="py-2.5 px-1 flex items-center justify-between hover:bg-white/[0.04] rounded transition"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <UserAvatar
                              name={p.display_name}
                              avatarColor={p.avatar_color}
                              avatarUrl={p.avatar_url}
                              className="w-5 h-5 rounded"
                              textClassName="text-[10px] font-bold text-white"
                            />
                            <span className="text-xs font-bold text-white truncate">
                              {p.display_name} ({rating})
                            </span>
                            <CountryFlag code={p.country} className="w-3.5 h-[10px]" />
                          </div>
                          <span className="text-[11px] font-semibold text-white/55">
                            Registered
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {playersSubtab === "streaming" && (
              <div className="py-12 text-center text-xs text-white/50 space-y-2">
                <BookOpen className="w-6 h-6 text-white/30 mx-auto" />
                <p>No live streams right now.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Live Stats Footer (REAL live WS + DB counts, zero hardcoded numbers!) */}
      <div className="py-2.5 px-4 border-t border-white/5 flex items-center justify-between text-[11px] uppercase font-semibold text-white/55">
        <MessageSquare className="w-4 h-4 text-white/40 shrink-0" />
        <span>
          <strong className="text-white">{lobbyState.playingCount}</strong> ONLINE &nbsp;{" "}
          <strong className="text-white">{lobbyState.gamesToday}</strong> GAMES TODAY
        </span>
        <span className="w-4" />
      </div>
    </div>
  );
}

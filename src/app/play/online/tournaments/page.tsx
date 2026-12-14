"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BlitzIcon,
  BulletIcon,
  MedalBadgeIcon,
  RapidClockIcon,
} from "@/components/ChessIcons";

type TournamentFormat = "Bullet" | "Blitz" | "Rapid";
type TournamentKind = "Arena" | "Swiss" | "Daily Knockout";
type TabKey = "current" | "schedule" | "watch" | "create";

interface TournamentRow {
  id: number;
  title: string;
  description: string;
  tc: string;
  format: TournamentFormat;
  type: TournamentKind;
  game_type: string;
  game_time: string;
  duration: string;
  rated: number;
  pairing_logic: string;
  rounds: number;
  days_per_move: number;
  min_rating: number | null;
  max_rating: number | null;
  group_size: number;
  max_players: number | null;
  setup_type: string;
  start_at: string | null;
  status: string;
  created_by_name: string;
  players_count: number;
  joined: boolean;
  created_at: string;
}

const TIME_CONTROL_OPTIONS = [
  "1 min",
  "1 | 1",
  "2 | 1",
  "3 min",
  "3 | 2",
  "5 min",
  "5 | 5",
  "10 min",
  "10 | 5",
  "15 | 10",
  "30 min",
];

const ARENA_DURATIONS = [
  "15 min",
  "30 min",
  "45 min",
  "1 hr",
  "1.5 hrs",
  "2 hrs",
  "3 hrs",
  "4 hrs",
];

const GAME_TYPES = [
  "Standard",
  "Chess960",
];

function inferFormatFromTcAndGameType(tc: string): TournamentFormat {
  const baseMin = parseInt(tc.split(/[|+/\s]/)[0] || "10", 10);
  if (!Number.isFinite(baseMin)) return "Rapid";
  if (baseMin < 3) return "Bullet";
  if (baseMin < 10) return "Blitz";
  return "Rapid";
}

function formatDurationMinutes(duration: string): number {
  const lower = duration.toLowerCase();
  const num = parseFloat(lower.replace(/[^0-9.]/g, "")) || 60;
  if (lower.includes("hr")) return Math.round(num * 60);
  if (lower.includes("round")) return Math.max(45, Math.round(num * 20));
  if (lower.includes("day")) return 180;
  return Math.max(15, Math.round(num));
}

function formatHeaderClock(date: Date): string {
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const mon = months[date.getMonth()];
  const day = date.getDate();
  let hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const absMin = Math.abs(offsetMin);
  const offH = Math.floor(absMin / 60);
  const offM = absMin % 60;
  const gmt = `GMT${sign}${offH}${offM ? `:${String(offM).padStart(2, "0")}` : ""}`;
  return `${mon} ${day}  ${hours}:${mins} ${ampm}  ${gmt}`;
}

function formatTimezoneLabel(date: Date): string {
  try {
    const tzName =
      Intl.DateTimeFormat(undefined, { timeZoneName: "long" })
        .formatToParts(date)
        .find((p) => p.type === "timeZoneName")?.value ?? "Local Time";
    const offsetMin = -date.getTimezoneOffset();
    const sign = offsetMin >= 0 ? "+" : "-";
    const absMin = Math.abs(offsetMin);
    const offH = Math.floor(absMin / 60);
    const offM = absMin % 60;
    const gmt = `GMT${sign}${offH}${offM ? `:${String(offM).padStart(2, "0")}` : ""}`;
    return `${tzName} (${gmt})`;
  } catch {
    return "Local Time";
  }
}

function formatStartHourLabel(startAt: string | null, createdAt: string): string {
  const dt = new Date(startAt || createdAt);
  if (Number.isNaN(dt.getTime())) return "Now";
  let h = dt.getHours();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h} ${ampm}`;
}

function formatStatusLabel(row: TournamentRow, nowMs: number | null): string {
  if (row.type === "Daily Knockout") {
    return `${row.days_per_move}d/move · Group ${row.group_size}`;
  }
  if (!row.start_at || nowMs === null) return row.status || "Open";
  const start = new Date(row.start_at).getTime();
  if (Number.isNaN(start)) return row.status || "Open";
  const diffMin = Math.round((start - nowMs) / 60000);
  if (diffMin > 60) return `Starts in ${Math.round(diffMin / 60)} hrs`;
  if (diffMin > 0) return `Starts in ${diffMin} mins`;
  const durMin = formatDurationMinutes(row.duration);
  const endMin = diffMin + durMin;
  if (endMin > 0) return `${endMin} mins left`;
  return row.status === "Live" ? "In Progress" : row.status;
}

function getParticipantKey(): string {
  if (typeof window === "undefined") return "guest:ssr";
  const key = "chessclone_guest_participant";
  let stored = window.localStorage.getItem(key);
  if (!stored) {
    stored = `guest:${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, stored);
  }
  return stored;
}

/* ---------- Custom SVG Icons matching Chess.com screenshots ---------- */

function SunKnockoutIcon({ className = "w-7 h-7" }: { className?: string }) {
  const uid = useId();
  const raysId = `${uid}-rays`;
  const coreId = `${uid}-core`;
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={raysId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <radialGradient id={coreId} cx="0.38" cy="0.35" r="0.65">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="70%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#ca8a04" />
        </radialGradient>
      </defs>
      <path
        d="M18 2.5l3.2 4.6 5.4-1.5.5 5.6 5.2 2-2.6 4.9 2.6 4.9-5.2 2-.5 5.6-5.4-1.5L18 33.5l-3.2-4.6-5.4 1.5-.5-5.6-5.2-2 2.6-4.9-2.6-4.9 5.2-2 .5-5.6 5.4 1.5L18 2.5z"
        fill={`url(#${raysId})`}
      />
      <circle cx="18" cy="18" r="8.4" fill="#b45309" />
      <circle cx="18" cy="18" r="6.8" fill={`url(#${coreId})`} />
    </svg>
  );
}

function ArenaHelmetIcon({ className = "w-7 h-7" }: { className?: string }) {
  const uid = useId();
  const crestId = `${uid}-crest`;
  const goldId = `${uid}-gold`;
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={crestId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id={goldId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path d="M18 3c-2.6 0-4.4 2.2-4.8 5.2h9.6C22.4 5.2 20.6 3 18 3z" fill={`url(#${crestId})`} />
      <path
        d="M9 17.5C9 11.7 13 7.5 18 7.5s9 4.2 9 10V29l-5.2-2.8V20h-7.6v6.2L9 29V17.5z"
        fill="#92400e"
      />
      <path
        d="M10.4 17.5C10.4 12.6 13.8 8.8 18 8.8s7.6 3.8 7.6 8.7v9.2l-3.2-1.7V18.2H13.6V25l-3.2 1.7v-9.2z"
        fill={`url(#${goldId})`}
      />
      <rect x="16.3" y="13.5" width="3.4" height="10.2" rx="1.1" fill="#451a03" />
    </svg>
  );
}

function FormatSmallIcon({ format, kind }: { format: TournamentFormat; kind: TournamentKind }) {
  if (kind === "Daily Knockout") return <SunKnockoutIcon className="w-5 h-5 shrink-0" />;
  if (format === "Bullet") return <BulletIcon className="w-5 h-5 shrink-0" />;
  if (format === "Blitz") return <BlitzIcon className="w-5 h-5 shrink-0" />;
  return <RapidClockIcon className="w-5 h-5 shrink-0" />;
}

function CurrentTabIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <circle cx="12" cy="14" r="6" />
      <path d="M8.5 3h7l-1.5 5h-4L8.5 3z" opacity="0.8" />
    </svg>
  );
}

function ScheduleTabIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </svg>
  );
}

function WatchTabIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M5 12a3.5 3.5 0 107 0 3.5 3.5 0 00-7 0zm7.5 0a3.5 3.5 0 107 0 3.5 3.5 0 00-7 0z" />
      <path d="M7.5 6h3l1 3h-5l1-3zm6 0h3l1 3h-5l1-3z" opacity="0.75" />
    </svg>
  );
}

function PlusIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className={className}>
      <path d="M12 5v14M5 12h14" strokeLinecap="round" />
    </svg>
  );
}

export default function TournamentsPage() {
  const [activeTab, setActiveTab] = useState<TabKey>("current");
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Live client clock timestamp deferred off prerender (Next.js 16 Cache Components safe)
  const [nowMs, setNowMs] = useState<number | null>(null);
  const clockLabel = useMemo(
    () => (nowMs !== null ? formatHeaderClock(new Date(nowMs)) : ""),
    [nowMs]
  );
  const timezoneLabel = useMemo(
    () => (nowMs !== null ? formatTimezoneLabel(new Date(nowMs)) : "Local Time"),
    [nowMs]
  );

  // Filters matching Screenshot 1 & 2
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"All" | TournamentFormat>("All");
  const [formatFilter, setFormatFilter] = useState<"All" | TournamentKind>("All");
  const [openDropdown, setOpenDropdown] = useState<"types" | "formats" | null>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);

  // Selected tournament detail modal
  const [selectedTournament, setSelectedTournament] = useState<TournamentRow | null>(null);

  // + Create workflow state
  const [createKind, setCreateKind] = useState<TournamentKind | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Shared / Arena / Swiss / Daily Knockout form fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [gameType, setGameType] = useState("Standard");
  const [setupType, setSetupType] = useState("Standard");
  const [rated, setRated] = useState(true);
  const [pairingLogic, setPairingLogic] = useState("Rating-based");
  const [timeControl, setTimeControl] = useState("10 min");
  const [duration, setDuration] = useState("30 min");
  const [rounds, setRounds] = useState(5);
  const [daysPerMove, setDaysPerMove] = useState(3);
  const [groupSize, setGroupSize] = useState(5);
  const [minRating, setMinRating] = useState("");
  const [maxRating, setMaxRating] = useState("");
  const [maxPlayers, setMaxPlayers] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [startDate, setStartDate] = useState("");
  const [startHour, setStartHour] = useState("12");
  const [startMinute, setStartMinute] = useState("00");

  useEffect(() => {
    let active = true;
    const raf = window.requestAnimationFrame(() => {
      if (!active) return;
      const now = new Date();
      setNowMs(now.getTime());
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, "0");
      const d = String(now.getDate()).padStart(2, "0");
      setStartDate((prev) => prev || `${y}-${m}-${d}`);
      const plus30 = new Date(now.getTime() + 30 * 60000);
      setStartHour((prev) => (prev === "12" ? String(plus30.getHours()).padStart(2, "0") : prev));
    });

    const pk = encodeURIComponent(getParticipantKey());
    fetch(`/api/tournaments?participantKey=${pk}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load tournaments");
        return (await res.json()) as { tournaments: TournamentRow[] };
      })
      .then((data) => {
        if (!active) return;
        setTournaments(Array.isArray(data.tournaments) ? data.tournaments : []);
        setErrorMsg(null);
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg("Could not load tournaments right now.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    const clockTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => {
      active = false;
      window.cancelAnimationFrame(raf);
      window.clearInterval(clockTimer);
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (filterBarRef.current && !filterBarRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filteredTournaments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (typeFilter !== "All" && t.format !== typeFilter) return false;
      if (formatFilter !== "All" && t.type !== formatFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.tc} ${t.format} ${t.type} ${t.game_type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tournaments, typeFilter, formatFilter, searchQuery]);

  // Schedule horizontal timeline hours (4-hour window starting 1 hour before now)
  const scheduleTimeline = useMemo(() => {
    if (nowMs === null) {
      return { hours: ["--", "--", "--", "--"], nowOffsetPct: 35, bars: [] };
    }
    const now = new Date(nowMs);
    const baseHour = new Date(now);
    baseHour.setMinutes(0, 0, 0);
    baseHour.setHours(baseHour.getHours() - 1);
    const windowStartMs = baseHour.getTime();
    const windowTotalMin = 240; // 4 hours
    const nowOffsetPct = Math.min(98, Math.max(2, ((nowMs - windowStartMs) / (windowTotalMin * 60000)) * 100));

    const hours = [0, 1, 2, 3].map((idx) => {
      const d = new Date(windowStartMs + idx * 3600000);
      let h = d.getHours();
      const ampm = h >= 12 ? "PM" : "AM";
      h = h % 12 || 12;
      return `${h} ${ampm}`;
    });

    const bars = filteredTournaments.map((t) => {
      const startMs = new Date(t.start_at || t.created_at).getTime();
      const durMin = formatDurationMinutes(t.duration);
      const safeStartMs = Number.isNaN(startMs) ? nowMs : startMs;
      const startDiffMin = (safeStartMs - windowStartMs) / 60000;
      const clampedStartMin = Math.max(0, Math.min(windowTotalMin - 35, startDiffMin));
      const leftPct = (clampedStartMin / windowTotalMin) * 100;
      const widthPct = Math.max(22, Math.min(100 - leftPct, (durMin / windowTotalMin) * 100));
      return {
        tournament: t,
        leftPct,
        widthPct,
      };
    });

    return { hours, nowOffsetPct, bars };
  }, [filteredTournaments, nowMs]);

  const handleToggleJoin = async (row: TournamentRow) => {
    const action = row.joined ? "leave" : "join";
    try {
      const res = await fetch("/api/tournaments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tournamentId: row.id,
          action,
          participantKey: getParticipantKey(),
        }),
      });
      if (!res.ok) throw new Error("Failed to update registration");
      const data = (await res.json()) as { tournament: TournamentRow };
      setTournaments((prev) => prev.map((t) => (t.id === row.id ? data.tournament : t)));
      if (selectedTournament?.id === row.id) {
        setSelectedTournament(data.tournament);
      }
      setStatusNotice(
        action === "join"
          ? `Registered for "${data.tournament.title}".`
          : `Withdrew from "${data.tournament.title}".`
      );
    } catch {
      setErrorMsg("Could not update tournament registration.");
    }
  };

  const resetCreateForm = (kind: TournamentKind) => {
    setCreateKind(kind);
    setTitle("");
    setDescription("");
    setGameType("Standard");
    setSetupType("Standard");
    setRated(true);
    setPairingLogic("Rating-based");
    setTimeControl(kind === "Arena" ? "3 min" : kind === "Swiss" ? "10 min" : "3 days/move");
    setDuration(kind === "Arena" ? "30 min" : kind === "Swiss" ? "5 Rounds" : "Knockout");
    setRounds(5);
    setDaysPerMove(3);
    setGroupSize(5);
    setMinRating("");
    setMaxRating("");
    setMaxPlayers("");
    setShowAdvanced(false);
    setErrorMsg(null);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createKind) return;
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) {
      setErrorMsg("Please enter a tournament title (at least 3 characters).");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    const effectiveTc = createKind === "Daily Knockout" ? `${daysPerMove} days/move` : timeControl;
    const effectiveFormat = inferFormatFromTcAndGameType(
      createKind === "Daily Knockout" ? "10 min" : timeControl
    );
    const effectiveDuration =
      createKind === "Arena"
        ? duration
        : createKind === "Swiss"
          ? `${rounds} Rounds`
          : `Group ${groupSize}`;

    const startDateTime = new Date(`${startDate}T${startHour}:${startMinute}:00`);
    const isoStart = Number.isNaN(startDateTime.getTime())
      ? new Date().toISOString()
      : startDateTime.toISOString();

    try {
      const res = await fetch("/api/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cleanTitle,
          description: description.trim(),
          tc: effectiveTc,
          format: effectiveFormat,
          type: createKind,
          gameType,
          gameTime: effectiveTc,
          duration: effectiveDuration,
          rated: createKind === "Daily Knockout" ? true : rated,
          pairingLogic: createKind === "Arena" ? pairingLogic : "Swiss-system",
          rounds: createKind === "Swiss" ? rounds : 1,
          daysPerMove: createKind === "Daily Knockout" ? daysPerMove : 0,
          groupSize: createKind === "Daily Knockout" ? groupSize : 0,
          minRating: minRating ? Number(minRating) : null,
          maxRating: maxRating ? Number(maxRating) : null,
          maxPlayers: maxPlayers ? Number(maxPlayers) : null,
          setupType,
          startAt: isoStart,
          participantKey: getParticipantKey(),
        }),
      });
      const payload = (await res.json()) as { tournament?: TournamentRow; error?: string };
      if (!res.ok || !payload.tournament) {
        throw new Error(payload.error || "Failed to create tournament");
      }

      setTournaments((prev) => [payload.tournament!, ...prev]);
      setCreateKind(null);
      setActiveTab("current");
      setFormatFilter("All");
      setTypeFilter("All");
      setStatusNotice(`Created "${payload.tournament.title}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create tournament.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#302e2b] text-white p-3 sm:p-5 lg:p-6">
      <div className="max-w-[1160px] mx-auto bg-[#262421] rounded-md border border-white/10 shadow-2xl overflow-visible">
        {/* Top Bar matching Chess.com Tournaments header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="flex items-center gap-3 flex-wrap">
            <MedalBadgeIcon className="w-7 h-7 shrink-0" />
            <h1 className="text-[22px] font-extrabold tracking-tight text-white">Tournaments</h1>
            <span
              suppressHydrationWarning
              className="text-xs font-medium text-[#9e9c98] tracking-wide uppercase pl-1"
            >
              {clockLabel}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/play/online"
              title="Back to Play Online"
              className="w-8 h-8 rounded flex items-center justify-center text-[#9e9c98] hover:text-white hover:bg-white/10 transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="w-4 h-4">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </Link>
          </div>
        </div>

        {/* Navigation Tabs + Right Utility Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 border-b border-white/10">
          <div className="flex items-center gap-1 sm:gap-2">
            {[
              { id: "current" as const, label: "Current", icon: <CurrentTabIcon className="w-4 h-4" /> },
              { id: "schedule" as const, label: "Schedule", icon: <ScheduleTabIcon className="w-4 h-4" /> },
              { id: "watch" as const, label: "Watch", icon: <WatchTabIcon className="w-4 h-4" /> },
              { id: "create" as const, label: "Create", icon: <PlusIcon className="w-4 h-4" /> },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id !== "create") setCreateKind(null);
                    setErrorMsg(null);
                  }}
                  className={`relative flex items-center gap-2 px-4 py-3 text-[13px] font-bold transition-colors ${
                    isActive ? "text-white" : "text-[#9e9c98] hover:text-white"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {isActive && (
                    <span className="absolute left-0 right-0 bottom-0 h-[3px] bg-white rounded-t" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pb-2 sm:pb-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab("current");
                setFormatFilter((prev) => (prev === "Daily Knockout" ? "All" : "Daily Knockout"));
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                formatFilter === "Daily Knockout"
                  ? "bg-[#81b64c] text-white"
                  : "bg-[#312e2b] text-[#dad8d4] hover:bg-[#3d3935]"
              }`}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-3.5 h-3.5 text-[#f6c844]">
                <circle cx="12" cy="12" r="5" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" strokeWidth="2" />
              </svg>
              <span>Daily Tournaments</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("current");
                setFormatFilter("All");
                setTypeFilter("All");
                setSearchQuery("");
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#312e2b] text-[#dad8d4] hover:bg-[#3d3935] text-xs font-semibold transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" strokeLinecap="round" />
              </svg>
              <span>Tournament Directory</span>
            </button>
          </div>
        </div>

        {/* Status / Error Banner */}
        {(statusNotice || errorMsg) && (
          <div className="px-5 pt-3">
            <div
              className={`flex items-center justify-between px-3.5 py-2 rounded text-xs font-medium ${
                errorMsg
                  ? "bg-red-500/15 border border-red-500/30 text-red-200"
                  : "bg-[#81b64c]/15 border border-[#81b64c]/30 text-[#c9e8a8]"
              }`}
            >
              <span>{errorMsg || statusNotice}</span>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setStatusNotice(null);
                }}
                className="opacity-70 hover:opacity-100 ml-4"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Filter Bar (Search + All Types + All Formats) for Current, Schedule & Watch */}
        {activeTab !== "create" && (
          <div ref={filterBarRef} className="px-5 py-4 flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-[210px]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="w-4 h-4 text-[#9e9c98] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search"
                className="w-full bg-[#312e2b] border border-white/10 rounded pl-9 pr-3 py-1.5 text-sm text-white placeholder-[#8b8985] focus:outline-none focus:border-[#81b64c]"
              />
            </div>

            {/* All Types Custom Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDropdown((prev) => (prev === "types" ? null : "types"))}
                className="min-w-[140px] flex items-center justify-between gap-3 px-3.5 py-1.5 rounded bg-[#312e2b] border border-white/10 text-sm font-semibold text-[#e6e4e0] hover:bg-[#3a3733] transition-colors"
              >
                <span className="flex items-center gap-2">
                  {typeFilter !== "All" && (
                    <FormatSmallIcon format={typeFilter} kind="Arena" />
                  )}
                  <span>{typeFilter === "All" ? "All Types" : typeFilter}</span>
                </span>
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-[#9e9c98]">
                  <path
                    fillRule="evenodd"
                    d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>

              {openDropdown === "types" && (
                <div className="absolute left-0 mt-1.5 w-[160px] bg-[#312e2b] border border-white/15 rounded shadow-xl z-30 py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter("All");
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs font-semibold hover:bg-[#3d3935] transition-colors ${
                      typeFilter === "All" ? "text-white bg-[#3d3935]" : "text-[#dad8d4]"
                    }`}
                  >
                    All Types
                  </button>
                  {(["Bullet", "Blitz", "Rapid"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => {
                        setTypeFilter(fmt);
                        setOpenDropdown(null);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold hover:bg-[#3d3935] transition-colors ${
                        typeFilter === fmt ? "text-white bg-[#3d3935]" : "text-[#dad8d4]"
                      }`}
                    >
                      <FormatSmallIcon format={fmt} kind="Arena" />
                      <span>{fmt}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* All Formats Custom Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDropdown((prev) => (prev === "formats" ? null : "formats"))}
                className="min-w-[155px] flex items-center justify-between gap-3 px-3.5 py-1.5 rounded bg-[#312e2b] border border-white/10 text-sm font-semibold text-[#e6e4e0] hover:bg-[#3a3733] transition-colors"
              >
                <span>{formatFilter === "All" ? "All Formats" : formatFilter}</span>
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-[#9e9c98]">
                  <path
                    fillRule="evenodd"
                    d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>

              {openDropdown === "formats" && (
                <div className="absolute left-0 mt-1.5 w-[175px] bg-[#312e2b] border border-white/15 rounded shadow-xl z-30 py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFormatFilter("All");
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs font-semibold hover:bg-[#3d3935] transition-colors ${
                      formatFilter === "All" ? "text-white bg-[#3d3935]" : "text-[#dad8d4]"
                    }`}
                  >
                    All Formats
                  </button>
                  {(["Arena", "Swiss", "Daily Knockout"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        setFormatFilter(kind);
                        setOpenDropdown(null);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold hover:bg-[#3d3935] transition-colors ${
                        formatFilter === kind ? "text-white bg-[#3d3935]" : "text-[#dad8d4]"
                      }`}
                    >
                      {kind === "Arena" && <ArenaHelmetIcon className="w-4 h-4 shrink-0" />}
                      {kind === "Swiss" && <MedalBadgeIcon className="w-4 h-4 shrink-0" />}
                      {kind === "Daily Knockout" && <SunKnockoutIcon className="w-4 h-4 shrink-0" />}
                      <span>{kind}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1 & TAB 3: CURRENT & WATCH TABLE */}
        {(activeTab === "current" || activeTab === "watch") && (
          <div className="px-5 pb-6 overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-bold tracking-wider uppercase text-[#8b8985]">
                  <th className="py-2.5 px-2 text-left w-[72px]">TIME</th>
                  <th className="py-2.5 px-2 text-left">TYPE</th>
                  <th className="py-2.5 px-2 text-left w-[120px]">GAME TIME</th>
                  <th className="py-2.5 px-2 text-left w-[110px]">DURATION</th>
                  <th className="py-2.5 px-2 text-left w-[150px]">STATUS</th>
                  <th className="py-2.5 px-2 text-left w-[100px]">PLAYERS</th>
                  <th className="py-2.5 px-2 text-right w-[110px]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-14 text-center text-sm text-[#9e9c98]">
                      Loading tournaments...
                    </td>
                  </tr>
                ) : filteredTournaments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-16 text-center">
                      <div className="max-w-md mx-auto flex flex-col items-center gap-3">
                        <MedalBadgeIcon className="w-10 h-10 opacity-75" />
                        <div className="text-base font-bold text-white">
                          No tournaments available right now
                        </div>
                        <p className="text-xs text-[#9e9c98] leading-relaxed">
                          Tournaments created by players will appear here with real player counts and start times.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab("create");
                            setCreateKind(null);
                          }}
                          className="mt-1 px-5 py-2 rounded bg-[#81b64c] hover:bg-[#93c75a] text-white text-xs font-bold transition-colors"
                        >
                          + Create Tournament
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredTournaments.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedTournament(row)}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-2 text-xs font-semibold text-[#8b8985]">
                        {formatStartHourLabel(row.start_at, row.created_at)}
                      </td>
                      <td className="py-3.5 px-2">
                        <div className="flex items-center gap-2.5">
                          <FormatSmallIcon format={row.format} kind={row.type} />
                          <div>
                            <div className="text-sm font-bold text-white leading-tight">{row.title}</div>
                            <div className="text-[11px] text-[#8b8985]">
                              {row.type}
                              {row.game_type && row.game_type !== "Standard" ? ` · ${row.game_type}` : ""}
                              {row.rated ? "" : " · Unrated"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-2 text-xs font-medium text-[#dad8d4]">{row.game_time}</td>
                      <td className="py-3.5 px-2 text-xs font-medium text-[#dad8d4]">{row.duration}</td>
                      <td className="py-3.5 px-2 text-xs font-medium text-[#b8b5b0]">
                        <span className="inline-flex items-center gap-1.5">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-[#8b8985]">
                            <circle cx="12" cy="12" r="9" />
                            <path d="M12 7v5l3 2" strokeLinecap="round" />
                          </svg>
                          {formatStatusLabel(row, nowMs)}
                        </span>
                      </td>
                      <td className="py-3.5 px-2 text-xs font-semibold text-[#dad8d4]">
                        <span className="inline-flex items-center gap-1.5">
                          <svg viewBox="0 0 24 24" fill="currentColor" className="w-3.5 h-3.5 text-[#8b8985]">
                            <path d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 8a7 7 0 0114 0H5z" />
                          </svg>
                          {row.players_count}
                          {row.max_players ? `/${row.max_players}` : ""}
                        </span>
                      </td>
                      <td
                        className="py-3.5 px-2 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {activeTab === "watch" ? (
                          <button
                            type="button"
                            onClick={() => setSelectedTournament(row)}
                            className="px-4 py-1.5 rounded bg-[#3b3834] hover:bg-[#4b4742] text-white text-xs font-bold transition-colors"
                          >
                            Watch
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleToggleJoin(row)}
                            className={`px-4 py-1.5 rounded text-xs font-bold transition-colors ${
                              row.joined
                                ? "bg-[#81b64c]/20 border border-[#81b64c] text-[#9de05c] hover:bg-[#81b64c]/30"
                                : "bg-[#3b3834] hover:bg-[#4b4742] text-white"
                            }`}
                          >
                            {row.joined ? "Joined ✓" : "Join"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: SCHEDULE GANTT TIMELINE */}
        {activeTab === "schedule" && (
          <div className="px-5 pb-6">
            <div className="relative bg-[#1f1e1b] border border-white/10 rounded overflow-hidden">
              {/* Hour header row */}
              <div className="grid grid-cols-4 border-b border-white/10 bg-[#262421]">
                {scheduleTimeline.hours.map((label, idx) => (
                  <div
                    key={idx}
                    className="py-2 px-3 text-xs font-semibold text-[#8b8985] border-r border-white/[0.06] last:border-r-0"
                  >
                    {label}
                  </div>
                ))}
              </div>

              {/* Timeline canvas */}
              <div className="relative min-h-[280px] p-3 space-y-2.5">
                {/* Hour vertical background guides */}
                <div className="absolute inset-0 grid grid-cols-4 pointer-events-none">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="border-r border-white/[0.05] last:border-r-0" />
                  ))}
                </div>

                {/* Bright green vertical Now indicator line matching Screenshot 2 */}
                <div
                  style={{ left: `${scheduleTimeline.nowOffsetPct}%` }}
                  className="absolute top-0 bottom-0 w-[2px] bg-[#81b64c] z-10 pointer-events-none"
                >
                  <span className="absolute -top-0.5 -translate-x-1/2 px-1.5 py-0.5 rounded-b bg-[#81b64c] text-[10px] font-bold text-white">
                    Now
                  </span>
                </div>

                {scheduleTimeline.bars.length === 0 ? (
                  <div className="relative z-10 h-[240px] flex flex-col items-center justify-center text-center gap-2 px-4">
                    <div className="text-sm font-bold text-[#dad8d4]">No tournaments scheduled</div>
                    <p className="text-xs text-[#8b8985] max-w-sm">
                      Once players create Arena, Swiss, or Daily Knockout tournaments, they will appear along this live schedule.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("create");
                        setCreateKind(null);
                      }}
                      className="mt-1 px-4 py-1.5 rounded bg-[#81b64c] hover:bg-[#93c75a] text-white text-xs font-bold"
                    >
                      + Create Tournament
                    </button>
                  </div>
                ) : (
                  scheduleTimeline.bars.map(({ tournament, leftPct, widthPct }) => {
                    const barColor =
                      tournament.format === "Rapid"
                        ? "bg-[#3b4728]/95 hover:bg-[#495832] border-[#617840]"
                        : "bg-[#4f4123]/95 hover:bg-[#604f2b] border-[#816a3a]";
                    return (
                      <div key={tournament.id} className="relative h-12 w-full">
                        <button
                          type="button"
                          onClick={() => setSelectedTournament(tournament)}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          className={`absolute top-0 bottom-0 rounded border px-3 flex items-center gap-2.5 text-left transition-colors z-10 overflow-hidden ${barColor}`}
                        >
                          <FormatSmallIcon format={tournament.format} kind={tournament.type} />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{tournament.title}</div>
                            <div className="text-[11px] text-[#d5d2cc] truncate">
                              {tournament.players_count} · {tournament.type} · {tournament.game_time}
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: + CREATE */}
        {activeTab === "create" && (
          <div className="px-5 py-7">
            {createKind === null ? (
              <div className="max-w-[520px] mx-auto">
                <h2 className="text-center text-sm font-semibold text-[#e6e4e0] mb-6">
                  Please select the kind of tournament you&apos;d like to create:
                </h2>

                <div className="text-[11px] font-bold tracking-wider uppercase text-[#8b8985] mb-2.5">
                  OPEN TOURNAMENTS
                </div>

                <div className="space-y-3">
                  {/* Daily Knockout Card */}
                  <button
                    type="button"
                    onClick={() => resetCreateForm("Daily Knockout")}
                    className="w-full text-left bg-[#312e2b] hover:bg-[#3b3834] border border-white/10 rounded-md px-5 py-4 flex items-center gap-4 transition-colors group"
                  >
                    <SunKnockoutIcon className="w-9 h-9 shrink-0" />
                    <div className="flex-1">
                      <div className="text-[15px] font-bold text-white">Daily Knockout</div>
                      <div className="text-xs text-[#9e9c98] mt-0.5 leading-snug">
                        Compete in groups of daily games. The top finishers in each group advance to the next round.
                      </div>
                    </div>
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-[#9e9c98] group-hover:text-white shrink-0">
                      <path
                        fillRule="evenodd"
                        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </button>

                  {/* Arena Card */}
                  <button
                    type="button"
                    onClick={() => resetCreateForm("Arena")}
                    className="w-full text-left bg-[#312e2b] hover:bg-[#3b3834] border border-white/10 rounded-md px-5 py-4 flex items-center gap-4 transition-colors group"
                  >
                    <ArenaHelmetIcon className="w-9 h-9 shrink-0" />
                    <div className="flex-1">
                      <div className="text-[15px] font-bold text-white">Arena</div>
                      <div className="text-xs text-[#9e9c98] mt-0.5 leading-snug">
                        Invite friends to an arena and see who can win the most games in the allotted time. Share the link with 4+ players.
                      </div>
                    </div>
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-[#9e9c98] group-hover:text-white shrink-0">
                      <path
                        fillRule="evenodd"
                        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </button>

                  {/* Swiss Tournament Card */}
                  <button
                    type="button"
                    onClick={() => resetCreateForm("Swiss")}
                    className="w-full text-left bg-[#312e2b] hover:bg-[#3b3834] border border-white/10 rounded-md px-5 py-4 flex items-center gap-4 transition-colors group"
                  >
                    <MedalBadgeIcon className="w-9 h-9 shrink-0" />
                    <div className="flex-1">
                      <div className="text-[15px] font-bold text-white">Swiss Tournament</div>
                      <div className="text-xs text-[#9e9c98] mt-0.5 leading-snug">
                        Invite friends to a swiss tournament. Share the tournament link with 4-2000 players.
                      </div>
                    </div>
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-[#9e9c98] group-hover:text-white shrink-0">
                      <path
                        fillRule="evenodd"
                        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateSubmit} className="max-w-[440px] mx-auto space-y-4">
                {/* Form Header */}
                <div className="flex items-center gap-2.5 pb-1">
                  {createKind === "Daily Knockout" && <SunKnockoutIcon className="w-6 h-6" />}
                  {createKind === "Arena" && <ArenaHelmetIcon className="w-6 h-6" />}
                  {createKind === "Swiss" && <MedalBadgeIcon className="w-6 h-6" />}
                  <h2 className="text-lg font-extrabold text-white">
                    {createKind === "Daily Knockout"
                      ? "New Daily Knockout"
                      : createKind === "Arena"
                        ? "New Shareable Arena"
                        : "New Shareable Swiss Tournament"}
                  </h2>
                </div>

                {/* Title */}
                <div>
                  <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                    {createKind === "Daily Knockout"
                      ? "Tournament Title"
                      : createKind === "Arena"
                        ? "Arena Name"
                        : "Tournament Name"}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Title"
                    required
                    className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white placeholder-[#8b8985] focus:outline-none focus:border-[#81b64c]"
                  />
                </div>

                {/* Description (Daily Knockout) */}
                {createKind === "Daily Knockout" && (
                  <div>
                    <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                      Description
                    </label>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                    />
                  </div>
                )}

                <hr className="border-white/10" />

                <div className="text-sm font-bold text-white">Game</div>

                {/* Rated Toggle (Arena & Swiss) */}
                {createKind !== "Daily Knockout" && (
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs font-semibold text-[#dad8d4]">Rated</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rated}
                      onClick={() => setRated((prev) => !prev)}
                      className={`relative w-11 h-6 rounded-full transition-colors ${
                        rated ? "bg-[#81b64c]" : "bg-[#4d4a46]"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          rated ? "left-[22px]" : "left-0.5"
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* Pairing Logic (Arena) */}
                {createKind === "Arena" && (
                  <div>
                    <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                      Pairing Logic
                    </label>
                    <select
                      value={pairingLogic}
                      onChange={(e) => setPairingLogic(e.target.value)}
                      className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                    >
                      <option value="Rating-based">Rating-based</option>
                      <option value="Random">Random</option>
                      <option value="Score-based">Score-based</option>
                    </select>
                  </div>
                )}

                {/* Game Type */}
                <div>
                  <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                    Game Type
                  </label>
                  <select
                    value={gameType}
                    onChange={(e) => setGameType(e.target.value)}
                    className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                  >
                    {GAME_TYPES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Daily Knockout specific fields */}
                {createKind === "Daily Knockout" && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">Setup</label>
                      <select
                        value={setupType}
                        onChange={(e) => setSetupType(e.target.value)}
                        className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                      >
                        <option value="Standard">Standard</option>
                        <option value="Custom FEN">Custom FEN</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                        Days Per Move
                      </label>
                      <select
                        value={daysPerMove}
                        onChange={(e) => setDaysPerMove(Number(e.target.value))}
                        className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                      >
                        {[1, 2, 3, 5, 7, 14].map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                        Group Size
                      </label>
                      <select
                        value={groupSize}
                        onChange={(e) => setGroupSize(Number(e.target.value))}
                        className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                      >
                        {[4, 5, 6, 8, 10, 12].map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">Rating</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={minRating}
                          onChange={(e) => setMinRating(e.target.value)}
                          placeholder="Min"
                          className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white placeholder-[#8b8985] focus:outline-none focus:border-[#81b64c]"
                        />
                        <span className="text-[#8b8985]">-</span>
                        <input
                          type="number"
                          value={maxRating}
                          onChange={(e) => setMaxRating(e.target.value)}
                          placeholder="Max"
                          className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white placeholder-[#8b8985] focus:outline-none focus:border-[#81b64c]"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAdvanced((prev) => !prev)}
                      className="w-full flex items-center justify-between py-2 text-sm font-bold text-[#e6e4e0] hover:text-white"
                    >
                      <span>Show Advanced Options</span>
                      <svg
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        className={`w-4 h-4 transition-transform ${showAdvanced ? "rotate-180" : ""}`}
                      >
                        <path
                          fillRule="evenodd"
                          d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </button>

                    {showAdvanced && (
                      <div className="bg-[#312e2b] border border-white/10 rounded p-3 space-y-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#c7c5c0] mb-1">
                            Max Players (optional)
                          </label>
                          <input
                            type="number"
                            value={maxPlayers}
                            onChange={(e) => setMaxPlayers(e.target.value)}
                            placeholder="Unlimited"
                            className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-1.5 text-sm text-white placeholder-[#8b8985]"
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Arena & Swiss specific fields */}
                {createKind !== "Daily Knockout" && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                          Time Control
                        </label>
                        <select
                          value={timeControl}
                          onChange={(e) => setTimeControl(e.target.value)}
                          className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                        >
                          {TIME_CONTROL_OPTIONS.map((tc) => (
                            <option key={tc} value={tc}>
                              {tc}
                            </option>
                          ))}
                        </select>
                      </div>

                      {createKind === "Arena" ? (
                        <div>
                          <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                            Duration
                          </label>
                          <select
                            value={duration}
                            onChange={(e) => setDuration(e.target.value)}
                            className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                          >
                            {ARENA_DURATIONS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                            Rounds
                          </label>
                          <select
                            value={rounds}
                            onChange={(e) => setRounds(Number(e.target.value))}
                            className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                          >
                            {[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                          Setup
                        </label>
                        <select
                          value={setupType}
                          onChange={(e) => setSetupType(e.target.value)}
                          className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                        >
                          <option value="Standard">Standard</option>
                          <option value="Custom FEN">Custom FEN</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                          Start Date
                        </label>
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-[#c7c5c0]">Start Time</div>
                      <div className="text-[11px] text-[#8b8985] mb-2">
                        Timezone: {timezoneLabel}
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                            Hour
                          </label>
                          <select
                            value={startHour}
                            onChange={(e) => setStartHour(e.target.value)}
                            className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                          >
                            {Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0")).map((hh) => (
                              <option key={hh} value={hh}>
                                {hh}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                            Minute
                          </label>
                          <select
                            value={startMinute}
                            onChange={(e) => setStartMinute(e.target.value)}
                            className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                          >
                            {["00", "15", "30", "45"].map((mm) => (
                              <option key={mm} value={mm}>
                                {mm}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#c7c5c0] mb-1.5">
                        Max Players
                      </label>
                      <input
                        type="number"
                        min={4}
                        max={2000}
                        value={maxPlayers}
                        onChange={(e) => setMaxPlayers(e.target.value)}
                        className="w-full bg-[#3a3734] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#81b64c]"
                      />
                    </div>
                  </>
                )}

                {/* Submit & Cancel buttons matching Screenshot 6, 8, 10 */}
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="py-2.5 rounded bg-[#4f6d31] hover:bg-[#62883c] disabled:opacity-60 text-white text-sm font-bold transition-colors"
                  >
                    {submitting ? "Creating..." : "Create"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateKind(null)}
                    className="py-2.5 rounded bg-[#3a3734] hover:bg-[#494642] text-white text-sm font-bold transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Tournament Details & Join Modal */}
      {selectedTournament && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setSelectedTournament(null)}
        >
          <div
            className="w-full max-w-md bg-[#262421] border border-white/15 rounded-lg p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <FormatSmallIcon
                  format={selectedTournament.format}
                  kind={selectedTournament.type}
                />
                <div>
                  <h3 className="text-base font-extrabold text-white">{selectedTournament.title}</h3>
                  <div className="text-xs text-[#9e9c98]">
                    {selectedTournament.type} · {selectedTournament.game_type} ·{" "}
                    {selectedTournament.rated ? "Rated" : "Unrated"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTournament(null)}
                className="text-[#9e9c98] hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            {selectedTournament.description && (
              <p className="text-xs text-[#dad8d4] bg-[#312e2b] rounded p-2.5">
                {selectedTournament.description}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="bg-[#312e2b] rounded p-2.5">
                <div className="text-[#8b8985]">Time Control</div>
                <div className="font-bold text-white mt-0.5">{selectedTournament.game_time}</div>
              </div>
              <div className="bg-[#312e2b] rounded p-2.5">
                <div className="text-[#8b8985]">Duration / Format</div>
                <div className="font-bold text-white mt-0.5">{selectedTournament.duration}</div>
              </div>
              <div className="bg-[#312e2b] rounded p-2.5">
                <div className="text-[#8b8985]">Registered Players</div>
                <div className="font-bold text-white mt-0.5">
                  {selectedTournament.players_count}
                  {selectedTournament.max_players ? ` / ${selectedTournament.max_players}` : ""}
                </div>
              </div>
              <div className="bg-[#312e2b] rounded p-2.5">
                <div className="text-[#8b8985]">Created By</div>
                <div className="font-bold text-white mt-0.5">{selectedTournament.created_by_name}</div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleToggleJoin(selectedTournament)}
                className={`flex-1 py-2 rounded text-sm font-bold transition-colors ${
                  selectedTournament.joined
                    ? "bg-[#3a3734] hover:bg-[#494642] text-white"
                    : "bg-[#81b64c] hover:bg-[#93c75a] text-white"
                }`}
              >
                {selectedTournament.joined ? "Withdraw" : "Join Tournament"}
              </button>
              <button
                type="button"
                onClick={() => setSelectedTournament(null)}
                className="px-4 py-2 rounded bg-[#312e2b] hover:bg-[#3d3935] text-sm font-semibold text-[#dad8d4]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

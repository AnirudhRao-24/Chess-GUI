"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Flag,
  LayoutGrid,
  Swords,
  Target,
  Trophy,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { CountryFlag } from "@/components/CountryFlag";
import { ChessPiece } from "@/components/ChessPiece";
import {
  BlitzIcon,
  BrilliantBadgeIcon,
  BulletIcon,
  MedalBadgeIcon,
  RapidClockIcon,
  StatsChartIcon,
} from "@/components/ChessIcons";
import type {
  FullUserStatsResponse,
  ModeStatsPayload,
  StatsModeKey,
} from "@/app/api/stats/route";

type FilterMode = "all" | Exclude<StatsModeKey, "puzzles">;
type DaysOption = "7" | "30" | "90" | "365" | "all";
type DetailSubTab =
  | "overview"
  | "openings"
  | "tactics"
  | "strategy"
  | "endgames"
  | "brilliant-moves";

const MODE_OPTIONS: Array<{ id: FilterMode; label: string }> = [
  { id: "all", label: "All Stats" },
  { id: "rapid", label: "Rapid" },
  { id: "blitz", label: "Blitz" },
  { id: "bullet", label: "Bullet" },
  { id: "tournaments", label: "Tournaments" },
];

const DAYS_OPTIONS: Array<{ id: DaysOption; label: string }> = [
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "365", label: "1 year" },
  { id: "all", label: "All time" },
];

function ModeIcon({ mode, className = "w-5 h-5" }: { mode: FilterMode; className?: string }) {
  switch (mode) {
    case "rapid":
      return <RapidClockIcon className={className} />;
    case "blitz":
      return <BlitzIcon className={className} />;
    case "bullet":
      return <BulletIcon className={className} />;
    case "tournaments":
      return <MedalBadgeIcon className={className} />;
    default:
      return <StatsChartIcon className={className} />;
  }
}

function TrendAreaChart({
  series,
  unit = "",
  emptyLabel = "Play games to generate trend data",
}: {
  series: Array<{ label: string; value: number }>;
  unit?: string;
  emptyLabel?: string;
}) {
  if (series.length === 0) {
    return (
      <div className="h-44 rounded bg-[#1f1d1a] border border-white/5 flex flex-col items-center justify-center gap-2 text-xs text-white/45">
        <BarChart3 className="w-6 h-6 text-white/25" />
        <span>{emptyLabel}</span>
      </div>
    );
  }

  const pts =
    series.length === 1
      ? [series[0], { ...series[0], label: "Latest" }]
      : series;
  const values = pts.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const pad = Math.max(10, Math.round((maxVal - minVal) * 0.18) || 15);
  const yMin = Math.max(0, minVal - pad);
  const yMax = maxVal + pad;
  const span = Math.max(1, yMax - yMin);

  const w = 640;
  const h = 175;
  const coords = pts.map((p, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * w;
    const y = h - 18 - ((p.value - yMin) / span) * (h - 32);
    return { x, y, ...p };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L ${w} ${h} L 0 ${h} Z`;

  return (
    <div className="relative h-44 rounded bg-[#1d1c19] border border-white/5 overflow-hidden px-2 pt-2">
      <div className="flex justify-between text-[10px] font-mono text-white/40 px-1 mb-0.5">
        <span>
          Peak: {maxVal}
          {unit}
        </span>
        <span>
          {series[0].label} — {series[series.length - 1].label}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[142px]" preserveAspectRatio="none">
        <defs>
          <linearGradient id="statsAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#65b8e8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#65b8e8" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1="0" y1={h * 0.3} x2={w} y2={h * 0.3} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        <line x1="0" y1={h * 0.6} x2={w} y2={h * 0.6} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        <path d={areaPath} fill="url(#statsAreaGrad)" />
        <path d={linePath} fill="none" stroke="#7dc8f0" strokeWidth="2.8" />
        {coords.map((c, idx) => (
          <circle
            key={`${c.label}-${idx}`}
            cx={c.x}
            cy={c.y}
            r="3.2"
            fill="#93d7fb"
            stroke="#1d1c19"
            strokeWidth="1"
          />
        ))}
      </svg>
    </div>
  );
}

export default function PlayStatsPage() {
  const { user, loadingUser } = useApp();
  const [selectedMode, setSelectedMode] = useState<FilterMode>("all");
  const [subTab, setSubTab] = useState<DetailSubTab>("overview");
  const [daysFilter, setDaysFilter] = useState<DaysOption>("90");
  const [modeDropdownOpen, setModeDropdownOpen] = useState(false);
  const [daysDropdownOpen, setDaysDropdownOpen] = useState(false);
  const [showMoreAllStats, setShowMoreAllStats] = useState(false);

  const [colorSplitTab, setColorSplitTab] = useState<"all" | "white" | "black">("all");
  const [showDetailedOverview, setShowDetailedOverview] = useState(false);
  const [openingColorFilter, setOpeningColorFilter] = useState<"all" | "w" | "b">("all");
  const [tacticsTab, setTacticsTab] = useState<"found" | "allowed">("found");

  const [stats, setStats] = useState<FullUserStatsResponse | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const currentFetchKey = user ? `${user.id}:${daysFilter}` : null;
  const loadingStats = Boolean(currentFetchKey && loadedKey !== currentFetchKey);
  const activeStats = user ? stats : null;

  useEffect(() => {
    if (!user || !currentFetchKey) return;
    let active = true;
    fetch(`/api/stats?days=${encodeURIComponent(daysFilter)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: FullUserStatsResponse | null) => {
        if (active && data?.authenticated) {
          setStats(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadedKey(currentFetchKey);
      });
    return () => {
      active = false;
    };
  }, [currentFetchKey, daysFilter, user]);

  // Require login / sign-up so personal stats belong strictly to each user's account
  if (!loadingUser && !user) {
    return (
      <div className="max-w-3xl mx-auto py-12">
        <div className="bg-[#262421] rounded-xl border border-white/10 p-8 text-center space-y-5 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-[#81b64c]/15 border border-[#81b64c]/30 mx-auto flex items-center justify-center">
            <StatsChartIcon className="w-9 h-9" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold text-white">
              Your Chess Stats — 100% Free
            </h1>
            <p className="text-sm text-white/70 max-w-md mx-auto">
              Sign up or log in with your account to track your personal Rapid, Blitz, Bullet,
              Openings, Tactics, Strategy, Endgames, and Brilliant Moves at no cost.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/auth?mode=register"
              className="chess-btn-green px-6 py-2.5 rounded-[6px] text-sm font-bold"
            >
              Sign Up Free
            </Link>
            <Link
              href="/auth?mode=login"
              className="chess-btn-secondary px-6 py-2.5 rounded-[6px] text-sm font-bold"
            >
              Log In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadingUser || !user) {
    return (
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="h-44 rounded-lg bg-[#262421] animate-pulse" />
        <div className="h-80 rounded-lg bg-[#262421] animate-pulse" />
      </div>
    );
  }

  const initial = user.display_name.slice(0, 1).toUpperCase();
  const rapid = activeStats?.modes?.rapid;
  const blitz = activeStats?.modes?.blitz;
  const bullet = activeStats?.modes?.bullet;
  const tournaments = activeStats?.modes?.tournaments;

  const activeModeData: ModeStatsPayload | null =
    selectedMode === "rapid"
      ? rapid ?? null
      : selectedMode === "blitz"
        ? blitz ?? null
        : selectedMode === "bullet"
          ? bullet ?? null
          : selectedMode === "tournaments"
            ? tournaments ?? null
            : null;

  const selectModeAndResetTab = (mode: FilterMode, targetTab: DetailSubTab = "overview") => {
    setSelectedMode(mode);
    setSubTab(targetTab);
    setModeDropdownOpen(false);
    setShowDetailedOverview(false);
    setColorSplitTab("all");
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* PROFILE HEADER BANNER */}
      <div className="bg-[#262421] rounded-lg border border-white/10 p-6 pb-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className="w-20 h-20 rounded-lg flex items-center justify-center text-3xl font-black text-white shadow-lg shrink-0 overflow-hidden"
              style={{ backgroundColor: user.avatar_color || "#81b64c" }}
            >
              {user.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatar_url}
                  alt={user.display_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                initial
              )}
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl font-extrabold text-white">{user.display_name}</h1>
                <CountryFlag code={user.country} className="w-5 h-3.5" />
              </div>
              <p className="text-xs text-white/55 mt-1">
                Joined {user.created_at.slice(0, 10)} •{" "}
                {stats?.totals ? `${stats.totals.friendsCount} Friends` : ""} • Online now
              </p>
            </div>
          </div>

          <Link
            href="/profile"
            className="chess-btn-secondary px-4 py-2 rounded-[6px] text-xs font-bold"
          >
            Edit Profile
          </Link>
        </div>

        {/* Profile Sub-tabs */}
        <div className="flex items-center gap-6 border-t border-white/5 pt-3 text-sm font-semibold overflow-x-auto">
          <Link href="/profile" className="pb-2.5 text-white/60 hover:text-white transition whitespace-nowrap">
            Overview
          </Link>
          <Link href="/games/archive" className="pb-2.5 text-white/60 hover:text-white transition whitespace-nowrap">
            Games
          </Link>
          <span className="pb-2.5 text-white border-b-2 border-[#81b64c] whitespace-nowrap">
            Stats
          </span>
          <Link href="/social" className="pb-2.5 text-white/60 hover:text-white transition whitespace-nowrap">
            Friends
          </Link>
          <Link href="/leaderboard" className="pb-2.5 text-white/60 hover:text-white transition whitespace-nowrap">
            Awards
          </Link>
        </div>
      </div>

      {/* FILTER BAR: MODE SELECTOR + TIME WINDOW */}
      <div className="bg-[#262421] rounded-lg border border-white/10 p-3 flex flex-wrap items-center gap-3">
        {/* Mode Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setModeDropdownOpen((o) => !o);
              setDaysDropdownOpen(false);
            }}
            className="w-52 px-3.5 py-2 rounded-[6px] bg-[#1e1c19] border border-white/10 flex items-center justify-between text-sm font-bold text-white hover:bg-black/40 transition"
          >
            <span className="flex items-center gap-2.5">
              <ModeIcon mode={selectedMode} className="w-5 h-5" />
              <span>
                {MODE_OPTIONS.find((m) => m.id === selectedMode)?.label || "All Stats"}
              </span>
            </span>
            <ChevronDown className="w-4 h-4 text-white/60" />
          </button>

          {modeDropdownOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-52 bg-[#262421] border border-white/15 rounded-[6px] shadow-2xl py-1 z-40">
              {MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectModeAndResetTab(opt.id)}
                  className={`w-full px-3.5 py-2 flex items-center justify-between text-sm font-semibold transition ${
                    selectedMode === opt.id
                      ? "bg-white/[0.08] text-white"
                      : "text-white/80 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <ModeIcon mode={opt.id} className="w-4 h-4" />
                    <span>{opt.label}</span>
                  </span>
                  {selectedMode === opt.id && <Check className="w-4 h-4 text-[#81b64c]" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Date Window Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setDaysDropdownOpen((o) => !o);
              setModeDropdownOpen(false);
            }}
            className="w-44 px-3.5 py-2 rounded-[6px] bg-[#1e1c19] border border-white/10 flex items-center justify-between text-sm font-bold text-white hover:bg-black/40 transition"
          >
            <span className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-white/70" />
              <span>{DAYS_OPTIONS.find((d) => d.id === daysFilter)?.label}</span>
            </span>
            <ChevronDown className="w-4 h-4 text-white/60" />
          </button>

          {daysDropdownOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-44 bg-[#262421] border border-white/15 rounded-[6px] shadow-2xl py-1 z-40">
              {DAYS_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDaysFilter(opt.id);
                    setDaysDropdownOpen(false);
                  }}
                  className={`w-full px-3.5 py-2 flex items-center justify-between text-sm font-semibold transition ${
                    daysFilter === opt.id
                      ? "bg-white/[0.08] text-white"
                      : "text-white/80 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <span>{opt.label}</span>
                  {daysFilter === opt.id && <Check className="w-4 h-4 text-[#81b64c]" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* BODY CONTENT */}
      {loadingStats && !activeStats ? (
        <div className="h-72 rounded-lg bg-[#262421] animate-pulse" />
      ) : selectedMode === "all" ? (
        /* ================= ALL STATS OVERVIEW TABLE ================= */
        <div className="bg-[#262421] rounded-lg border border-white/10 overflow-hidden">
          <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-white">Your Stats</h2>
            <span className="text-xs font-semibold text-white/55">
              {stats?.totals?.gamesPlayed ?? 0} game(s) in range
            </span>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[700px]">
              <div className="grid grid-cols-[1.6fr_100px_1fr_1fr_1fr_1fr_32px] gap-3 px-6 py-3 text-xs font-bold text-white/50 border-b border-white/5">
                <span>Type</span>
                <span className="text-right">Rating</span>
                <span className="text-right">Openings</span>
                <span className="text-right">Tactics</span>
                <span className="text-right">Strategy</span>
                <span className="text-right">Endgames</span>
                <span />
              </div>

              {(
                [
                  {
                    key: "rapid" as const,
                    label: "Rapid",
                    rating: rapid?.rating !== null && rapid?.rating !== undefined ? rapid.rating : "?",
                    delta: rapid?.ratingDelta ?? null,
                    openings: rapid?.openings.avgAccuracy ?? null,
                    tactics: rapid?.tactics.avgScore ?? null,
                    strategy: rapid?.strategy.avgAccuracy ?? null,
                    endgames: rapid?.endgames.avgAccuracy ?? null,
                    onClick: () => selectModeAndResetTab("rapid", "overview"),
                  },
                  {
                    key: "bullet" as const,
                    label: "Bullet",
                    rating: bullet?.rating !== null && bullet?.rating !== undefined ? bullet.rating : "?",
                    delta: bullet?.ratingDelta ?? null,
                    openings: bullet?.openings.avgAccuracy ?? null,
                    tactics: bullet?.tactics.avgScore ?? null,
                    strategy: bullet?.strategy.avgAccuracy ?? null,
                    endgames: bullet?.endgames.avgAccuracy ?? null,
                    onClick: () => selectModeAndResetTab("bullet", "overview"),
                  },
                  {
                    key: "blitz" as const,
                    label: "Blitz",
                    rating: blitz?.rating !== null && blitz?.rating !== undefined ? blitz.rating : "?",
                    delta: blitz?.ratingDelta ?? null,
                    openings: blitz?.openings.avgAccuracy ?? null,
                    tactics: blitz?.tactics.avgScore ?? null,
                    strategy: blitz?.strategy.avgAccuracy ?? null,
                    endgames: blitz?.endgames.avgAccuracy ?? null,
                    onClick: () => selectModeAndResetTab("blitz", "overview"),
                  },
                  {
                    key: "tournaments" as const,
                    label: "Tournaments",
                    rating: stats?.totals?.tournamentsJoined ?? 0,
                    delta: null,
                    openings: null,
                    tactics: null,
                    strategy: null,
                    endgames: null,
                    onClick: () => selectModeAndResetTab("tournaments", "overview"),
                  },
                ] as const
              ).map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={row.onClick}
                  className="w-full text-left grid grid-cols-[1.6fr_100px_1fr_1fr_1fr_1fr_32px] gap-3 items-center px-6 py-4 border-b border-white/[0.04] hover:bg-white/[0.04] transition"
                >
                  <div className="flex items-center gap-3">
                    <ModeIcon mode={row.key} className="w-6 h-6 shrink-0" />
                    <span className="text-[15px] font-bold text-white">{row.label}</span>
                  </div>

                  <div className="text-right font-mono">
                    <p className="text-sm font-extrabold text-white">{row.rating}</p>
                    {row.delta !== null && row.delta !== 0 && (
                      <p
                        className={`text-xs font-bold ${
                          row.delta > 0 ? "text-[#81b64c]" : "text-red-400"
                        }`}
                      >
                        {row.delta > 0 ? `▲ ${row.delta}` : `▼ ${Math.abs(row.delta)}`}
                      </p>
                    )}
                  </div>

                  {[row.openings, row.tactics, row.strategy, row.endgames].map((val, i) => (
                    <div key={i} className="text-right font-mono">
                      {val !== null ? (
                        <span className="text-xs font-bold text-white">{val}%</span>
                      ) : (
                        <span className="text-white/35">-</span>
                      )}
                    </div>
                  ))}

                  <ChevronRight className="w-4 h-4 text-white/45 justify-self-end" />
                </button>
              ))}

              {/* Brilliant Moves Row */}
              <button
                type="button"
                onClick={() => selectModeAndResetTab("rapid", "brilliant-moves")}
                className="w-full text-left grid grid-cols-[1.6fr_100px_1fr_1fr_1fr_1fr_32px] gap-3 items-center px-6 py-4 border-b border-white/[0.04] hover:bg-white/[0.04] transition"
              >
                <div className="flex items-center gap-3">
                  <BrilliantBadgeIcon className="w-6 h-6 shrink-0" />
                  <span className="text-[15px] font-bold text-white">Brilliant Moves</span>
                </div>
                <div className="text-right font-mono text-sm font-extrabold text-teal-300">
                  {stats?.totals?.brilliantTotal ?? 0}
                </div>
                <span className="text-right text-white/35">-</span>
                <span className="text-right text-white/35">-</span>
                <span className="text-right text-white/35">-</span>
                <span className="text-right text-white/35">-</span>
                <ChevronRight className="w-4 h-4 text-white/45 justify-self-end" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMoreAllStats((s) => !s)}
            className="w-full py-3 text-xs font-bold text-white/65 hover:text-white flex items-center justify-center gap-1.5 border-t border-white/5 hover:bg-white/[0.02] transition"
          >
            <span>{showMoreAllStats ? "Show Less Stats" : "Show More Stats"}</span>
            {showMoreAllStats ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {showMoreAllStats && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 px-6 py-4 bg-black/20 border-t border-white/5 text-center">
              <div className="p-2.5 rounded bg-white/[0.03]">
                <span className="text-[11px] text-white/50 block">Total Games</span>
                <span className="font-mono text-base font-black text-white">
                  {stats?.totals?.gamesPlayed ?? 0}
                </span>
              </div>
              <div className="p-2.5 rounded bg-white/[0.03]">
                <span className="text-[11px] text-white/50 block">Great Moves (!)</span>
                <span className="font-mono text-base font-black text-sky-300">
                  {stats?.totals?.greatTotal ?? 0}
                </span>
              </div>
              <div className="p-2.5 rounded bg-white/[0.03]">
                <span className="text-[11px] text-white/50 block">Tournaments Joined</span>
                <span className="font-mono text-base font-black text-[#81b64c]">
                  {stats?.totals?.tournamentsJoined ?? 0}
                </span>
              </div>
            </div>
          )}
        </div>
      ) : activeModeData ? (
        /* ================= GAME MODE DETAIL (RAPID / BLITZ / BULLET / TOURNAMENTS) ================= */
        <div className="bg-[#262421] rounded-lg border border-white/10 overflow-hidden grid grid-cols-1 md:grid-cols-[210px_1fr]">
          {/* Left Mode Sub-Nav */}
          <div className="bg-[#21201d] border-b md:border-b-0 md:border-r border-white/5 p-3 space-y-1">
            {(activeModeData.key === "tournaments"
              ? [{ id: "overview" as const, label: "Overview", icon: LayoutGrid }]
              : [
                  { id: "overview" as const, label: "Overview", icon: LayoutGrid },
                  { id: "openings" as const, label: "Openings", icon: BookOpen },
                  { id: "tactics" as const, label: "Tactics", icon: Target },
                  { id: "strategy" as const, label: "Strategy", icon: Swords },
                  { id: "endgames" as const, label: "Endgames", icon: Flag },
                  { id: "brilliant-moves" as const, label: "Brilliant Moves", icon: Crosshair },
                ]
            ).map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`w-full px-3 py-2.5 rounded-[6px] flex items-center gap-2.5 text-sm font-bold transition ${
                    active
                      ? "bg-white/[0.08] text-white"
                      : "text-white/65 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  {item.id === "brilliant-moves" ? (
                    <BrilliantBadgeIcon className="w-4 h-4 shrink-0" />
                  ) : (
                    <Icon className="w-4 h-4 shrink-0" />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Right Mode Body */}
          <div className="p-6 space-y-5">
            {subTab === "overview" && (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <ModeIcon mode={activeModeData.key} className="w-7 h-7" />
                    <h2 className="text-xl font-extrabold text-white">{activeModeData.label}</h2>
                  </div>
                  {activeModeData.rating !== null && (
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-2xl font-black text-white">
                        {activeModeData.rating}
                      </span>
                      {activeModeData.ratingDelta !== null &&
                        activeModeData.ratingDelta !== 0 && (
                          <span
                            className={`text-sm font-bold ${
                              activeModeData.ratingDelta > 0
                                ? "text-[#81b64c]"
                                : "text-red-400"
                            }`}
                          >
                            {activeModeData.ratingDelta > 0
                              ? `↑ ${activeModeData.ratingDelta}`
                              : `↓ ${Math.abs(activeModeData.ratingDelta)}`}
                          </span>
                        )}
                    </div>
                  )}
                </div>

                {activeModeData.gamesPlayed === 0 ? (
                  <div className="py-14 px-4 text-center space-y-3 bg-black/20 rounded-lg border border-white/5">
                    <BarChart3 className="w-8 h-8 text-white/30 mx-auto" />
                    <p className="text-sm font-semibold text-white/75">
                      {activeModeData.key === "tournaments"
                        ? stats?.totals?.tournamentsJoined
                          ? `Joined ${stats.totals.tournamentsJoined} tournament(s) — play tournament games to track rating`
                          : "Play 5 more games to get your rating"
                        : `Play ${activeModeData.gamesNeededForRating || 5} more games to get your rating`}
                    </p>
                    <Link
                      href={
                        activeModeData.key === "tournaments"
                          ? "/play/online/tournaments"
                          : "/play/online"
                      }
                      className="chess-btn-green inline-block px-5 py-2 rounded-[6px] text-xs font-bold"
                    >
                      Play a Game
                    </Link>
                  </div>
                ) : (
                  <>
                    <TrendAreaChart series={activeModeData.ratingSeries} />

                    <div className="grid grid-cols-3 gap-4 text-center py-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase text-white/50">
                          Highest Rating
                        </p>
                        <p className="font-mono text-xl font-black text-white mt-0.5">
                          {activeModeData.highestRating ?? "-"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase text-white/50">
                          Friends Rank
                        </p>
                        <p className="font-mono text-xl font-black text-white mt-0.5">
                          {activeModeData.friendsRank
                            ? `#${activeModeData.friendsRank.rank} / ${activeModeData.friendsRank.total}`
                            : "-"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase text-white/50">
                          Percentile
                        </p>
                        <p className="font-mono text-xl font-black text-white mt-0.5">
                          {activeModeData.percentile !== null
                            ? `${activeModeData.percentile}%`
                            : "-"}
                        </p>
                      </div>
                    </div>

                    {/* All Games | White | Black Toggle */}
                    <div className="flex justify-center">
                      <div className="inline-flex rounded-[6px] bg-black/35 p-1 border border-white/10 text-xs font-bold">
                        {(
                          [
                            { id: "all" as const, label: "All Games" },
                            { id: "white" as const, label: "White" },
                            { id: "black" as const, label: "Black" },
                          ] as const
                        ).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setColorSplitTab(c.id)}
                            className={`px-3.5 py-1.5 rounded transition ${
                              colorSplitTab === c.id
                                ? "bg-white/[0.12] text-white"
                                : "text-white/55 hover:text-white"
                            }`}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {(() => {
                      const split = activeModeData.colorSplits[colorSplitTab];
                      return (
                        <>
                          <div className="grid grid-cols-4 gap-3 text-center pt-1">
                            <div>
                              <p className="text-[11px] font-bold uppercase text-white/50">
                                Games
                              </p>
                              <p className="font-mono text-2xl font-black text-white mt-0.5">
                                {split.games}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-bold uppercase text-white/50">
                                Wins{" "}
                                <span className="text-[#81b64c]">{split.winPct}%</span>
                              </p>
                              <p className="font-mono text-2xl font-black text-[#81b64c] mt-0.5">
                                {split.wins}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-bold uppercase text-white/50">
                                Draws{" "}
                                <span className="text-white/65">{split.drawPct}%</span>
                              </p>
                              <p className="font-mono text-2xl font-black text-white/75 mt-0.5">
                                {split.draws}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-bold uppercase text-white/50">
                                Losses{" "}
                                <span className="text-red-400">{split.lossPct}%</span>
                              </p>
                              <p className="font-mono text-2xl font-black text-red-400 mt-0.5">
                                {split.losses}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setShowDetailedOverview((s) => !s)}
                            className="w-full py-2 text-xs font-bold text-white/60 hover:text-white flex items-center justify-center gap-1 border-t border-white/5 pt-3"
                          >
                            <span>
                              {showDetailedOverview
                                ? "Hide Detailed Stats"
                                : "Show Detailed Stats"}
                            </span>
                            {showDetailedOverview ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {showDetailedOverview && (
                            <div className="bg-black/25 rounded-lg p-4 space-y-3 text-xs">
                              <div className="grid grid-cols-3 gap-3 text-center">
                                <div>
                                  <span className="text-white/50 block">Avg Accuracy</span>
                                  <span className="font-mono font-bold text-white text-sm">
                                    {split.avgAccuracy !== null
                                      ? `${split.avgAccuracy}%`
                                      : "-"}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-white/50 block">Avg Moves / Game</span>
                                  <span className="font-mono font-bold text-white text-sm">
                                    {split.avgMoves !== null
                                      ? Math.round(split.avgMoves / 2)
                                      : "-"}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-white/50 block">Best Win</span>
                                  {split.bestWin ? (
                                    <Link
                                      href={`/analysis?gameId=${split.bestWin.gameId}`}
                                      className="font-bold text-[#81b64c] hover:underline truncate block"
                                    >
                                      {split.bestWin.opponent} ({split.bestWin.rating})
                                    </Link>
                                  ) : (
                                    <span className="font-mono text-white/40">-</span>
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/5 text-center">
                                <div>
                                  <span className="text-[10px] text-white/45 block">
                                    Checkmates
                                  </span>
                                  <span className="font-mono font-bold text-white">
                                    {split.terminations.checkmate}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-white/45 block">
                                    Resignations
                                  </span>
                                  <span className="font-mono font-bold text-white">
                                    {split.terminations.resignation}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-white/45 block">
                                    Timeouts
                                  </span>
                                  <span className="font-mono font-bold text-white">
                                    {split.terminations.timeout}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-white/45 block">
                                    Draws
                                  </span>
                                  <span className="font-mono font-bold text-white">
                                    {split.terminations.draw}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </>
                )}
              </>
            )}

            {subTab === "openings" && (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <BookOpen className="w-6 h-6 text-amber-400" />
                    <h2 className="text-xl font-extrabold text-white">Openings</h2>
                  </div>
                  <span className="font-mono text-2xl font-black text-white">
                    {activeModeData.openings.avgAccuracy !== null
                      ? `${activeModeData.openings.avgAccuracy}%`
                      : "-"}
                  </span>
                </div>

                <TrendAreaChart
                  series={activeModeData.openings.series}
                  unit="%"
                  emptyLabel="Play and review games to view your real opening accuracy trend"
                />

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-white">
                      Performance by Opening
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-white/55 font-semibold">You Played as:</span>
                      <button
                        type="button"
                        onClick={() =>
                          setOpeningColorFilter((c) => (c === "all" ? "w" : "all"))
                        }
                        className={`px-2 py-1 rounded text-[11px] font-bold ${
                          openingColorFilter === "all"
                            ? "bg-[#81b64c] text-white"
                            : "bg-white/10 text-white/70"
                        }`}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpeningColorFilter("w")}
                        className={`w-7 h-7 rounded p-0.5 bg-[#ebecd0] ${
                          openingColorFilter === "w"
                            ? "outline-2 outline-[#81b64c]"
                            : "opacity-70"
                        }`}
                        title="Played as White"
                      >
                        <ChessPiece type="k" color="w" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpeningColorFilter("b")}
                        className={`w-7 h-7 rounded p-0.5 bg-[#363430] border border-white/15 ${
                          openingColorFilter === "b"
                            ? "outline-2 outline-[#81b64c]"
                            : "opacity-70"
                        }`}
                        title="Played as Black"
                      >
                        <ChessPiece type="k" color="b" />
                      </button>
                    </div>
                  </div>

                  {activeModeData.openings.byOpening[openingColorFilter].length === 0 ? (
                    <div className="py-8 text-center text-xs text-white/50 bg-black/20 rounded-lg">
                      No openings recorded yet for this filter.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.05] bg-black/20 rounded-lg border border-white/5">
                      {activeModeData.openings.byOpening[openingColorFilter].map((op) => (
                        <div
                          key={op.name}
                          className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{op.name}</p>
                            <p className="text-[11px] text-white/50">
                              {op.games} game{op.games === 1 ? "" : "s"} • {op.wins}W / {op.draws}D /{" "}
                              {op.losses}L
                            </p>
                          </div>
                          <div className="text-right font-mono shrink-0">
                            <p className="font-bold text-[#81b64c]">{op.winPct}% Win</p>
                            {op.avgAcc !== null && (
                              <p className="text-[11px] text-white/60">{op.avgAcc}% Acc</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {subTab === "tactics" && (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Target className="w-6 h-6 text-rose-400" />
                    <h2 className="text-xl font-extrabold text-white">Tactics</h2>
                  </div>
                  <span className="font-mono text-2xl font-black text-white">
                    {activeModeData.tactics.avgScore !== null
                      ? `${activeModeData.tactics.avgScore}%`
                      : "-"}
                  </span>
                </div>

                <TrendAreaChart
                  series={activeModeData.tactics.series}
                  unit="%"
                  emptyLabel="Play and review games to see your tactical precision over time"
                />

                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-sm font-extrabold text-white">Tactics Stats</span>
                  <div className="inline-flex rounded bg-black/30 p-0.5 text-xs font-bold">
                    {(["found", "allowed"] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setTacticsTab(tab)}
                        className={`px-3 py-1 rounded capitalize ${
                          tacticsTab === tab
                            ? "bg-white/15 text-white"
                            : "text-white/55 hover:text-white"
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>

                {tacticsTab === "found" ? (
                  <div className="divide-y divide-white/[0.05] bg-black/20 rounded-lg border border-white/5 text-xs">
                    {[
                      { label: "Brilliant Sacrifices (!!)", val: activeModeData.tactics.brilliantMoves },
                      { label: "Great Moves (!)", val: activeModeData.tactics.greatMoves },
                      { label: "Best Moves (★)", val: activeModeData.tactics.bestMoves },
                      { label: "Checkmates Delivered", val: activeModeData.tactics.checkmates },
                    ].map((row) => (
                      <div key={row.label} className="px-4 py-3 flex justify-between font-semibold">
                        <span className="text-white/85">{row.label}</span>
                        <span className="font-mono font-bold text-[#81b64c]">{row.val}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05] bg-black/20 rounded-lg border border-white/5 text-xs">
                    {[
                      { label: "Blunders (??)", val: activeModeData.tactics.blunders },
                      { label: "Mistakes (?)", val: activeModeData.tactics.mistakes },
                      { label: "Missed Wins (✕)", val: activeModeData.tactics.misses },
                    ].map((row) => (
                      <div key={row.label} className="px-4 py-3 flex justify-between font-semibold">
                        <span className="text-white/85">{row.label}</span>
                        <span className="font-mono font-bold text-red-400">{row.val}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {subTab === "strategy" && (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Swords className="w-6 h-6 text-white/85" />
                    <h2 className="text-xl font-extrabold text-white">Strategy</h2>
                  </div>
                  <span className="font-mono text-2xl font-black text-white">
                    {activeModeData.strategy.avgAccuracy !== null
                      ? `${activeModeData.strategy.avgAccuracy}%`
                      : "-"}
                  </span>
                </div>

                <TrendAreaChart
                  series={activeModeData.strategy.series}
                  unit="%"
                  emptyLabel="Play and review games reaching the middlegame to view Strategy stats"
                />

                <div className="divide-y divide-white/[0.05] bg-black/20 rounded-lg border border-white/5 text-xs">
                  <div className="px-4 py-3 flex justify-between font-semibold">
                    <span className="text-white/85">Middlegame Accuracy</span>
                    <span className="font-mono font-bold text-white">
                      {activeModeData.strategy.avgAccuracy !== null
                        ? `${activeModeData.strategy.avgAccuracy}%`
                        : "-"}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex justify-between font-semibold">
                    <span className="text-white/85">Positional Inaccuracies (?!)</span>
                    <span className="font-mono font-bold text-yellow-300">
                      {activeModeData.strategy.inaccuracies}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex justify-between font-semibold">
                    <span className="text-white/85">Average Game Length</span>
                    <span className="font-mono font-bold text-white">
                      {activeModeData.strategy.avgMoves !== null
                        ? `${Math.round(activeModeData.strategy.avgMoves / 2)} moves`
                        : "-"}
                    </span>
                  </div>
                </div>
              </>
            )}

            {subTab === "endgames" && (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Flag className="w-6 h-6 text-emerald-400" />
                    <h2 className="text-xl font-extrabold text-white">Endgames</h2>
                  </div>
                  <span className="font-mono text-2xl font-black text-white">
                    {activeModeData.endgames.avgAccuracy !== null
                      ? `${activeModeData.endgames.avgAccuracy}%`
                      : "-"}
                  </span>
                </div>

                <TrendAreaChart
                  series={activeModeData.endgames.series}
                  unit="%"
                  emptyLabel="Play and review games reaching the endgame to track endgame accuracy"
                />

                <div className="divide-y divide-white/[0.05] bg-black/20 rounded-lg border border-white/5 text-xs">
                  <div className="px-4 py-3 flex justify-between font-semibold">
                    <span className="text-white/85">Endgames Reached</span>
                    <span className="font-mono font-bold text-white">
                      {activeModeData.endgames.endgameGames}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex justify-between font-semibold">
                    <span className="text-white/85">Endgame Conversion Score</span>
                    <span className="font-mono font-bold text-[#81b64c]">
                      {activeModeData.endgames.conversionPct !== null
                        ? `${activeModeData.endgames.conversionPct}%`
                        : "-"}
                    </span>
                  </div>
                </div>
              </>
            )}

            {subTab === "brilliant-moves" && (
              <>
                <div className="flex items-center gap-2.5">
                  <BrilliantBadgeIcon className="w-7 h-7" />
                  <h2 className="text-xl font-extrabold text-white">Brilliant Moves</h2>
                </div>

                {activeModeData.brilliantMovesList.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2 bg-black/20 rounded-lg border border-white/5">
                    <Trophy className="w-7 h-7 text-teal-400/50 mx-auto" />
                    <p className="text-sm font-bold text-white/80">
                      No Brilliant or Great moves recorded yet
                    </p>
                    <p className="text-xs text-white/50 max-w-sm mx-auto">
                      Every completed game is reviewed automatically — play creative sacrifices and
                      sharp tactics to collect highlights here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05] bg-black/20 rounded-lg border border-white/5">
                    {activeModeData.brilliantMovesList.map((item, idx) => (
                      <Link
                        key={`${item.gameId}-${item.moveNumber}-${idx}`}
                        href={`/analysis?gameId=${item.gameId}`}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded font-black ${
                              item.quality === "Brilliant"
                                ? "bg-teal-500/25 text-teal-300"
                                : "bg-sky-500/25 text-sky-300"
                            }`}
                          >
                            {item.quality === "Brilliant" ? "!!" : "!"} {item.san}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">
                              Move {item.moveNumber} vs {item.opponent}
                            </p>
                            <p className="text-[11px] text-white/50 truncate">
                              {item.opening} • {item.date}
                            </p>
                          </div>
                        </div>
                        <span className="text-[#81b64c] font-bold shrink-0">Review →</span>
                      </Link>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

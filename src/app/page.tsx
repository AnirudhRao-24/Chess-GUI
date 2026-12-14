"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Flame,
  LineChart,
  Smartphone,
  Trophy,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { BotAvatar } from "@/components/BotAvatar";
import { CountryFlag } from "@/components/CountryFlag";
import { DefaultPawnAvatar } from "@/components/PlayerBar";
import {
  AnalysisNavIcon,
  BlitzIcon,
  BotHeadIcon,
  BulletIcon,
  CoachAvatar,
  HandshakeBadgeIcon,
  PlayNavIcon,
  RapidClockIcon,
} from "@/components/ChessIcons";
import { useApp } from "@/components/AppProvider";
import { getBotById } from "@/lib/bots";
import { GameRecord, UserRecord } from "@/lib/db";

const HERO_FEN =
  "r2qkbnr/1pp2ppp/p2p4/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 6";
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function formatTcIcon(tc: string) {
  if (tc.startsWith("1+") || tc.startsWith("2+")) {
    return <BulletIcon className="w-5 h-5 shrink-0" />;
  }
  if (tc.startsWith("3+") || tc.startsWith("5+")) {
    return <BlitzIcon className="w-5 h-5 shrink-0" />;
  }
  return <RapidClockIcon className="w-5 h-5 shrink-0" />;
}

export default function HomePage() {
  const { user, loadingUser } = useApp();

  const [quickTc, setQuickTc] = useState<"10+0" | "1+0" | "5+0">("10+0");
  const [userGames, setUserGames] = useState<GameRecord[]>([]);
  const [topPlayers, setTopPlayers] = useState<UserRecord[]>([]);

  useEffect(() => {
    fetch("/api/leaderboard?category=rapid", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { players?: UserRecord[] }) => {
        if (data.players) setTopPlayers(data.players.slice(0, 4));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch(`/api/games?userId=${user.id}&limit=8`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { games?: GameRecord[] }) => {
        if (active && Array.isArray(data.games)) setUserGames(data.games);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const activeUserGames = useMemo(() => (user ? userGames : []), [user, userGames]);

  // Compute consecutive active days streak from user's recorded games
  const dayStreak = useMemo(() => {
    if (activeUserGames.length === 0) return 0;
    const uniqueDates = new Set(activeUserGames.map((g) => g.created_at.slice(0, 10)));
    return uniqueDates.size;
  }, [activeUserGames]);

  const lastUserGame = activeUserGames[0] ?? null;

  if (loadingUser) {
    return (
      <div className="max-w-[1084px] mx-auto space-y-6 pb-12">
        <div className="h-10 rounded-lg bg-[#262421] animate-pulse" />
        <div className="h-72 rounded-xl bg-[#262421] animate-pulse" />
      </div>
    );
  }

  /* ==================== SIGNED-IN CHESS.COM HOME DASHBOARD ==================== */
  if (user) {
    const initial = user.display_name.slice(0, 1).toUpperCase();
    const lastOpponentName = lastUserGame
      ? lastUserGame.white_user_id === user.id
        ? lastUserGame.black_name
        : lastUserGame.white_name
      : null;

    return (
      <div className="max-w-[1060px] w-full mx-auto space-y-5 pb-12 overflow-x-hidden">
        {/* Compact Top User Strip (matches chess.com/home header) */}
        <div className="flex items-center justify-between gap-4 py-1">
          <Link href="/profile" className="flex items-center gap-2.5 group min-w-0">
            <div
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-sm font-black text-white overflow-hidden shrink-0"
              style={{ backgroundColor: user.avatar_color }}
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
            <span className="text-[15px] font-bold text-white group-hover:text-[#81b64c] truncate transition">
              {user.display_name}
            </span>
            <CountryFlag code={user.country} className="w-4 h-[11px]" />
          </Link>

          <div className="flex items-center gap-1.5 text-sm font-extrabold text-white shrink-0">
            <Flame className="w-4 h-4 text-amber-400 fill-amber-400" />
            <span>
              {dayStreak} {dayStreak === 1 ? "Day" : "Day"} Streak
            </span>
          </div>
        </div>

        {/* Top 2-Column Quick Action + Game Review Card */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Card 1: Play Online Quick Time Controls + Mode List */}
          <div className="lg:col-span-5 min-w-0 flex flex-col justify-between gap-2.5">
            <div className="bg-[#262421] border border-white/10 rounded-2xl p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-white/70">Play Online</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "10+0" as const, label: "10 min" },
                    { id: "1+0" as const, label: "1 min" },
                    { id: "5+0" as const, label: "5 min" },
                  ] as const
                ).map((tc) => {
                  const selected = quickTc === tc.id;
                  return (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => setQuickTc(tc.id)}
                      className={`py-2 rounded-xl text-xs font-bold border transition ${
                        selected
                          ? "bg-[#302e2b] border-[#81b64c] text-white"
                          : "bg-[#1e1c19] border-white/10 text-white/75 hover:text-white"
                      }`}
                    >
                      {tc.label}
                    </button>
                  );
                })}
              </div>
              <Link
                href={`/play/online?tc=${encodeURIComponent(quickTc)}`}
                className="chess-btn-green w-full h-11 rounded-xl flex items-center justify-center text-base font-extrabold"
              >
                Start Game
              </Link>
            </div>

            <div className="space-y-2">
              {[
                {
                  label: "Play Online",
                  href: "/play/online",
                  icon: <PlayNavIcon className="w-5 h-5 shrink-0" />,
                },
                {
                  label: "Play Bots",
                  href: "/play/computer",
                  icon: <BotHeadIcon className="w-5 h-5 shrink-0" />,
                },
                {
                  label: "Play Coach",
                  href: "/play/coach",
                  icon: <CoachAvatar className="w-5 h-5 rounded-sm shrink-0" />,
                },
                {
                  label: "Play a Friend",
                  href: "/play/online?friend=1",
                  icon: <HandshakeBadgeIcon className="w-5 h-5 shrink-0" />,
                },
              ].map((btn) => (
                <Link
                  key={btn.label}
                  href={btn.href}
                  className="w-full h-11 px-4 rounded-xl bg-[#262421] hover:bg-[#312e2a] border border-white/10 flex items-center gap-3 text-sm font-bold text-white transition"
                >
                  {btn.icon}
                  <span>{btn.label}</span>
                </Link>
              ))}
            </div>
          </div>

          {/* Right: Review Last Game & Game Review Hub Cards */}
          <div className="lg:col-span-7 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-[#262421] border border-white/10 rounded-2xl p-3.5 flex flex-col justify-between gap-3 min-w-0">
              <div className="space-y-2.5">
                <Link
                  href={lastUserGame ? `/analysis?gameId=${lastUserGame.id}` : "/analysis"}
                  className="block rounded-lg overflow-hidden max-w-[220px] w-full mx-auto"
                >
                  <ChessBoard
                    fen={lastUserGame ? lastUserGame.final_fen : START_FEN}
                    interactive={false}
                    hideCoords={true}
                  />
                </Link>
                <div className="flex items-center gap-2.5 px-0.5 pt-1">
                  <div className="w-6 h-6 rounded-full overflow-hidden border border-white/15 shrink-0">
                    <DefaultPawnAvatar color="w" />
                  </div>
                  <span className="text-xs font-bold text-white truncate">
                    {lastOpponentName ? `vs ${lastOpponentName}` : "Ready to Analyze"}
                  </span>
                </div>
              </div>
              <Link
                href={lastUserGame ? `/analysis?gameId=${lastUserGame.id}` : "/analysis"}
                className="chess-btn-secondary w-full h-10 rounded-xl flex items-center justify-center text-sm font-bold"
              >
                Review Game
              </Link>
            </div>

            <div className="bg-[#262421] border border-white/10 rounded-2xl p-3.5 flex flex-col justify-between gap-3 min-w-0">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <AnalysisNavIcon className="w-7 h-7 shrink-0" />
                  <div>
                    <p className="text-sm font-extrabold text-white leading-tight">Game Review</p>
                    <p className="text-[11px] text-white/55">High-rated engine analysis</p>
                  </div>
                </div>
                <p className="text-xs text-white/70 leading-relaxed">
                  Load any finished match, FEN, or PGN to inspect move quality, accuracy percentages, and engine lines.
                </p>
              </div>
              <Link
                href="/analysis"
                className="chess-btn-secondary w-full h-10 rounded-xl flex items-center justify-center text-sm font-bold"
              >
                Open Analysis
              </Link>
            </div>
          </div>
        </section>

        {/* Bottom 2-Column Content: Game History + Leaderboard */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Game History */}
          <section className="lg:col-span-8 min-w-0 bg-[#262421] border border-white/10 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-white">Game History</h2>
              <Link
                href="/games/archive"
                className="text-xs font-bold text-white/60 hover:text-white transition"
              >
                See All →
              </Link>
            </div>

            {activeUserGames.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2.5">
                <p className="text-sm font-bold text-white/75">No Played Games Yet</p>
                <p className="text-xs text-white/50">
                  Start an online, bot, or coach game above to see your Game History and accuracy reviews here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[11px] text-white/45 font-bold border-b border-white/5 text-left">
                      <th className="py-2.5 px-4">Players</th>
                      <th className="py-2.5 px-2 text-center">Result</th>
                      <th className="py-2.5 px-2 text-center">Accuracy</th>
                      <th className="py-2.5 px-2 text-center">Moves</th>
                      <th className="py-2.5 px-4 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {activeUserGames.map((g) => {
                      const amWhite = g.white_user_id === user.id;
                      const myAcc = amWhite ? g.accuracy_white : g.accuracy_black;
                      const wScore =
                        g.result === "1-0" ? "1" : g.result === "0-1" ? "0" : "½";
                      const bScore =
                        g.result === "0-1" ? "1" : g.result === "1-0" ? "0" : "½";
                      const outcome =
                        g.result === "1/2-1/2"
                          ? "draw"
                          : (amWhite && g.result === "1-0") ||
                              (!amWhite && g.result === "0-1")
                            ? "win"
                            : "loss";

                      return (
                        <tr key={g.id} className="hover:bg-white/[0.03] transition">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              {formatTcIcon(g.time_control)}
                              <div className="min-w-0 space-y-0.5">
                                <p className="font-bold text-white truncate">
                                  {g.white_name}{" "}
                                  <span className="text-white/50 font-mono">
                                    ({g.white_rating})
                                  </span>
                                </p>
                                <p className="font-bold text-white/80 truncate">
                                  {g.black_name}{" "}
                                  <span className="text-white/50 font-mono">
                                    ({g.black_rating})
                                  </span>
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center font-mono font-bold">
                            <div className="inline-flex items-center gap-1.5">
                              <div className="leading-tight text-white/90">
                                <div>{wScore}</div>
                                <div>{bScore}</div>
                              </div>
                              <span
                                className={`w-4 h-4 rounded-[3px] text-[10px] font-black inline-flex items-center justify-center ${
                                  outcome === "win"
                                    ? "bg-[#81b64c] text-white"
                                    : outcome === "loss"
                                      ? "bg-red-500/80 text-white"
                                      : "bg-white/25 text-white"
                                }`}
                              >
                                {outcome === "win" ? "+" : outcome === "loss" ? "-" : "="}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center">
                            <Link
                              href={`/analysis?gameId=${g.id}`}
                              className="inline-block px-2.5 py-1 rounded bg-white/[0.08] hover:bg-white/[0.15] text-white font-bold transition"
                            >
                              {typeof myAcc === "number" ? `${myAcc}%` : "Review"}
                            </Link>
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-white/75">
                            {Math.max(1, Math.ceil(g.moves_count / 2))}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-white/55 whitespace-nowrap">
                            {g.created_at.slice(0, 10)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Right: Rapid Leaderboard */}
          <div className="lg:col-span-4 min-w-0 space-y-4">
            <div className="bg-[#262421] border border-white/10 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-white/70">
                <span className="flex items-center gap-1.5 text-white">
                  <Trophy className="w-4 h-4 text-amber-400" /> Rapid Leaderboard
                </span>
                <Link href="/leaderboard" className="text-[#81b64c] hover:underline">
                  Full Table →
                </Link>
              </div>
              {topPlayers.map((p, idx) => (
                <Link
                  key={p.id}
                  href={`/profile?user=${encodeURIComponent(p.username)}`}
                  className="flex items-center justify-between py-1.5 px-2 rounded hover:bg-white/5 text-xs"
                >
                  <span className="font-bold text-white truncate">
                    #{idx + 1} {p.display_name}
                  </span>
                  <span className="font-mono font-bold text-[#81b64c]">
                    {p.rapid_rating}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== GUEST LANDING PAGE (LOGGED OUT) ==================== */
  return (
    <div className="max-w-[1060px] w-full mx-auto space-y-20 pb-12 overflow-x-hidden">
      {/* 1. EXACT CHESS.COM 2026 HERO SECTION */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center pt-2">
        {/* Left: Rounded Square Board with Legal's Mate !! Brilliant Move Badge */}
        <div className="lg:col-span-6 min-w-0 max-w-[490px] w-full mx-auto">
          <Link href="/play/online" className="block rounded-[10px] overflow-hidden shadow-2xl">
            <ChessBoard
              fen={HERO_FEN}
              orientation="w"
              interactive={false}
              hideCoords={true}
              lastMove={{ from: "f3", to: "e5" }}
              squareBadge={{
                square: "e5",
                label: "!!",
                bg: "#109888",
                textColor: "#ffffff",
              }}
            />
          </Link>
        </div>

        {/* Right: Centered Headline, Subtitle, Single "Get Started" CTA */}
        <div className="lg:col-span-6 min-w-0 flex flex-col items-center text-center space-y-5">
          <h1 className="text-[34px] sm:text-[42px] font-extrabold text-white leading-[46px] tracking-tight">
            Play Chess Online
            <br />
            on the #1 Site!
          </h1>

          <p className="text-[18px] leading-[28px] font-semibold text-white/[0.85] max-w-[400px]">
            Join 300+ million players in the world&apos;s largest chess community
          </p>

          <Link
            href="/play/online"
            className="chess-btn-green w-full max-w-[360px] h-14 rounded-xl flex items-center justify-center text-[20px] font-extrabold"
          >
            Get Started
          </Link>
        </div>
      </section>

      {/* 2. GAME REVIEW SECTION (Text Left / Graphic Right) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 min-w-0 flex flex-col items-center lg:items-start text-center lg:text-left space-y-4">
          <h2 className="text-[32px] sm:text-[36px] leading-[40px] font-extrabold text-white">
            Master Your Games with Game Review
          </h2>
          <p className="text-[18px] leading-[28px] font-semibold text-white/[0.85] max-w-[440px]">
            Analyze every move, spot blunders, explore openings, and review games move by move.
          </p>
          <Link
            href="/analysis"
            className="chess-btn-secondary w-full max-w-[280px] h-12 rounded-xl flex items-center justify-center text-[16px]"
          >
            Open Game Review
          </Link>
        </div>

        <div className="lg:col-span-6 min-w-0 flex justify-center">
          <Link
            href="/analysis"
            className="w-full max-w-[440px] bg-black/20 border border-white/10 rounded-2xl p-6 flex items-center justify-around gap-4 hover:bg-black/30 transition"
          >
            <div className="w-24 h-24 rounded-2xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0">
              <AnalysisNavIcon className="w-14 h-14" />
            </div>
            <div className="space-y-1.5 text-left">
              <span className="text-xs font-extrabold uppercase tracking-wider text-sky-400">
                Engine Analysis &amp; Review
              </span>
              <p className="text-lg font-extrabold text-white">
                Move Classifications &amp; Best Moves
              </p>
              <p className="text-xs text-white/70">
                Set up positions, search games, explore openings &amp; inspect accuracy
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* 3. BOTS SECTION (Avatar Grid Left / Text Right) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 grid grid-cols-3 gap-3 max-w-[440px] w-full mx-auto order-2 lg:order-1">
          {["martin", "fabian", "emir", "nelson", "wendy", "antonio"]
            .map((id) => getBotById(id))
            .map((bot) => (
            <Link
              key={bot.id}
              href={`/play?mode=bot&bot=${bot.id}`}
              className="bg-black/25 hover:bg-black/40 border border-white/10 rounded-xl p-3 text-center transition"
            >
              <BotAvatar botId={bot.id} className="w-12 h-12 rounded-xl mx-auto mb-1.5" />
              <p className="text-xs font-bold text-white truncate">{bot.name}</p>
              <p className="text-[11px] font-mono text-white/60">{bot.rating}</p>
            </Link>
          ))}
        </div>

        <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left space-y-4 order-1 lg:order-2">
          <h2 className="text-[32px] sm:text-[36px] leading-[40px] font-extrabold text-white">
            Play Chess Bots
          </h2>
          <p className="text-[18px] leading-[28px] font-semibold text-white/[0.85] max-w-[440px]">
            Play against unique chess personalities ranging in skill and playstyle.
          </p>
          <Link
            href="/play/computer"
            className="chess-btn-secondary w-full max-w-[300px] h-12 rounded-[10px] flex items-center justify-center text-[17px]"
          >
            Challenge a Bot
          </Link>
        </div>
      </section>

      {/* 5. FEATURED EVENT */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center bg-black/20 border border-white/10 rounded-2xl p-6 sm:p-8">
        <div className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-left space-y-3">
          <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
            Featured Event
          </span>
          <h2 className="text-[30px] sm:text-[36px] leading-[40px] font-extrabold text-white">
            FIDE World Chess Championship 2026
          </h2>
          <p className="text-[18px] leading-[28px] font-semibold text-white/[0.85]">
            Follow the Top Players
          </p>
          <Link
            href="/leaderboard"
            className="chess-btn-secondary w-full max-w-[280px] h-12 rounded-xl flex items-center justify-center text-[16px] mt-1"
          >
            View Standings
          </Link>
        </div>

        <div className="lg:col-span-5 bg-[#262421] rounded-xl p-4 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold text-white/60">
            <span className="flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-400" /> Rapid Leaderboard
            </span>
            <Link href="/leaderboard" className="text-[#81b64c] hover:underline">
              Full Table →
            </Link>
          </div>
          {topPlayers.map((p, idx) => (
            <Link
              key={p.id}
              href={`/profile?user=${encodeURIComponent(p.username)}`}
              className="flex items-center justify-between py-1.5 px-2 rounded hover:bg-white/5 text-xs"
            >
              <span className="font-bold text-white">
                #{idx + 1} {p.display_name}
              </span>
              <span className="font-mono font-bold text-[#81b64c]">
                {p.rapid_rating}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 6. PLAY ANYWHERE APP BANNER */}
      <section className="bg-black/25 border border-white/10 rounded-2xl p-6 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="space-y-4 text-center md:text-left">
          <h3 className="text-[28px] sm:text-[36px] leading-[40px] font-extrabold text-white">
            Play Anywhere with the Chess.com App
          </h3>
          <div className="flex flex-wrap gap-3 justify-center md:justify-start">
            <Link
              href="/play"
              className="chess-btn-secondary h-12 px-5 rounded-[10px] inline-flex items-center gap-2 text-sm"
            >
              <Smartphone className="w-4 h-4" />
              <span>Play Web App</span>
            </Link>
            <Link
              href="/analysis"
              className="chess-btn-secondary h-12 px-5 rounded-[10px] inline-flex items-center gap-2 text-sm"
            >
              <LineChart className="w-4 h-4 text-[#81b64c]" />
              <span>Game Review</span>
            </Link>
          </div>
        </div>
        <div className="w-36 h-36 rounded-2xl bg-[#81b64c]/15 border border-[#81b64c]/40 flex items-center justify-center shrink-0">
          <Smartphone className="w-16 h-16 text-[#81b64c]" />
        </div>
      </section>

      {/* 9. BOTTOM CTA */}
      <section className="flex flex-col items-center text-center space-y-5 pt-2">
        <h2 className="text-[34px] sm:text-[42px] leading-[48px] font-extrabold text-white">
          Learn, Play, and Have Fun!
        </h2>
        <Link
          href="/play?mode=online"
          className="chess-btn-green w-full max-w-[360px] h-14 rounded-xl flex items-center justify-center text-[20px] font-extrabold"
        >
          Get Started
        </Link>
      </section>

      {/* 10. FOOTER */}
      <footer className="pt-6 border-t border-white/5 text-center space-y-2 text-[12px] font-semibold text-white/50">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          {[
            { label: "Play Online", href: "/play/online" },
            { label: "Openings", href: "/analysis?view=explore" },
            { label: "Community", href: "/social" },
            { label: "Leaderboards", href: "/leaderboard" },
            { label: "Game Review", href: "/analysis" },
          ].map((f) => (
            <Link key={f.label} href={f.href} className="hover:text-white transition">
              {f.label}
            </Link>
          ))}
        </div>
        <p>ChessClone Local Edition • Inspired by Chess.com © 2026</p>
      </footer>
    </div>
  );
}

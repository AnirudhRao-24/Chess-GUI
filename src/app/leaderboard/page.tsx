"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { UserRecord } from "@/lib/db";
import { UserAvatar } from "@/components/UserAvatar";
import { CountryFlag } from "@/components/CountryFlag";
import {
  BulletIcon,
  LeaderboardPodiumIcon,
  LightningBoltIcon,
  RapidClockIcon,
} from "@/components/ChessIcons";

type Category = "rapid" | "blitz" | "bullet";

const CATEGORIES: Array<{
  id: Category;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  field: keyof UserRecord;
}> = [
  { id: "rapid", label: "Rapid", icon: RapidClockIcon, field: "rapid_rating" },
  { id: "blitz", label: "Blitz", icon: LightningBoltIcon, field: "blitz_rating" },
  { id: "bullet", label: "Bullet", icon: BulletIcon, field: "bullet_rating" },
];

export default function LeaderboardPage() {
  const [category, setCategory] = useState<Category>("rapid");
  const [players, setPlayers] = useState<UserRecord[]>([]);
  const [loadedCategory, setLoadedCategory] = useState<Category | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/leaderboard?category=${category}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { players?: UserRecord[] }) => {
        if (active && data.players) setPlayers(data.players);
      })
      .finally(() => {
        if (active) setLoadedCategory(category);
      });
    return () => {
      active = false;
    };
  }, [category]);

  const loading = loadedCategory !== category;

  const activeMeta = CATEGORIES.find((c) => c.id === category)!;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#262421] border border-white/10 rounded-xl p-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-black/25 border border-white/10 flex items-center justify-center">
            <LeaderboardPodiumIcon className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-white">Global Leaderboards</h1>
            <p className="text-sm text-[#bababa]">
              Top rated players across Rapid, Blitz, Bullet, and Tactics
            </p>
          </div>
        </div>

        <Link
          href="/play"
          className="chess-btn-green px-5 py-2.5 rounded-lg text-sm text-center"
        >
          Play Rated Game
        </Link>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const selected = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition border ${
                selected
                  ? "bg-[#81b64c] text-white border-[#81b64c]"
                  : "bg-[#262421] text-[#bababa] border-white/10 hover:bg-[#312e2b] hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Leaderboard Table */}
      <div className="bg-[#262421] border border-white/10 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#21201d] text-xs font-bold uppercase tracking-wider text-[#8b8987] border-b border-white/10">
                <th className="py-3.5 px-4 w-16">Rank</th>
                <th className="py-3.5 px-4">Player</th>
                <th className="py-3.5 px-4 text-right">{activeMeta.label}</th>
                <th className="py-3.5 px-4 text-right hidden sm:table-cell">Games</th>
                <th className="py-3.5 px-4 text-right hidden md:table-cell">W / D / L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#8b8987]">
                    Loading standings...
                  </td>
                </tr>
              ) : (
                players.map((p, idx) => {
                  const rank = idx + 1;
                  const val = p[activeMeta.field];
                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-white/[0.03] transition"
                    >
                      <td className="py-3.5 px-4 font-extrabold text-sm">
                        {rank === 1 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-mono">
                            #1
                          </span>
                        ) : rank === 2 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-300/20 text-slate-200 font-mono">
                            #2
                          </span>
                        ) : rank === 3 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-700/30 text-amber-500 font-mono">
                            #3
                          </span>
                        ) : (
                          <span className="text-[#8b8987]">#{rank}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <Link
                          href={`/profile?user=${encodeURIComponent(p.username)}`}
                          className="flex items-center gap-3 group"
                        >
                          <UserAvatar
                            name={p.display_name}
                            avatarColor={p.avatar_color}
                            avatarUrl={p.avatar_url}
                            className="w-9 h-9 rounded-md"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white group-hover:text-[#81b64c]">
                                {p.display_name}
                              </span>
                              <CountryFlag code={p.country} className="w-4 h-[11px]" />
                            </div>
                            <span className="text-xs text-[#8b8987]">@{p.username}</span>
                          </div>
                        </Link>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-extrabold text-lg text-[#81b64c]">
                        {String(val)}
                      </td>
                      <td className="py-3.5 px-4 text-right text-sm text-[#bababa] hidden sm:table-cell">
                        {p.games_played}
                      </td>
                      <td className="py-3.5 px-4 text-right text-xs font-mono hidden md:table-cell">
                        <span className="text-[#81b64c]">{p.wins}W</span>{" "}
                        <span className="text-[#bababa]">/ {p.draws}D / </span>
                        <span className="text-red-400">{p.losses}L</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

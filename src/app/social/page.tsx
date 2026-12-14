"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { UserRecord } from "@/lib/db";
import { UserAvatar } from "@/components/UserAvatar";
import { CountryFlag } from "@/components/CountryFlag";
import {
  CommunityNavIcon,
  LeaderboardPodiumIcon,
} from "@/components/ChessIcons";

export default function SocialPage() {
  const [players, setPlayers] = useState<UserRecord[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetch("/api/leaderboard?category=rapid", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { players?: UserRecord[] }) => {
        if (data.players) setPlayers(data.players);
      })
      .catch(() => {});
  }, []);

  const filtered = players.filter(
    (p) =>
      p.username.toLowerCase().includes(query.toLowerCase()) ||
      p.display_name.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="max-w-[1100px] mx-auto space-y-6">
      <div className="bg-[#262421] border border-white/10 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-black/25 border border-white/10 flex items-center justify-center">
            <CommunityNavIcon className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-white">Community</h1>
            <p className="text-sm text-[#bababa]">
              Discover players and inspect member profiles
            </p>
          </div>
        </div>

        <Link
          href="/leaderboard"
          className="chess-btn-green px-4 py-2.5 rounded-lg text-xs flex items-center gap-1.5 self-start sm:self-center"
        >
          <LeaderboardPodiumIcon className="w-4 h-4" />
          <span>Full Leaderboards</span>
        </Link>
      </div>

      {/* Player Directory */}
      <div className="bg-[#262421] border border-white/10 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-extrabold text-base text-white">Player Directory</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#8b8987] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search players..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#21201d] border border-white/10 text-xs text-white focus:outline-none focus:border-[#81b64c]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
          {filtered.map((p) => (
            <Link
              key={p.id}
              href={`/profile?user=${encodeURIComponent(p.username)}`}
              className="p-3.5 rounded-xl bg-[#21201d] hover:bg-[#2c2a27] border border-white/5 flex items-center justify-between gap-3 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  name={p.display_name}
                  avatarColor={p.avatar_color}
                  avatarUrl={p.avatar_url}
                  className="w-10 h-10 rounded-lg"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                    <span>{p.display_name}</span>
                    <CountryFlag code={p.country} className="w-3.5 h-[10px]" />
                  </p>
                  <p className="text-[11px] text-[#8b8987] truncate">
                    @{p.username}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono font-extrabold text-sm text-[#81b64c]">
                  {p.rapid_rating}
                </p>
                <p className="text-[10px] text-[#8b8987]">Rapid</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

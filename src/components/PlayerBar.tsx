"use client";

import React from "react";
import { Color, PieceSymbol } from "chess.js";
import { Settings } from "lucide-react";
import { ChessPiece } from "./ChessPiece";
import { CountryFlag } from "./CountryFlag";
import { useApp } from "./AppProvider";

export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSeconds = Math.ceil(safe / 1000);
  if (safe < 10_000 && safe > 0) {
    const tenths = Math.floor((safe % 1000) / 100);
    return `0:0${Math.floor(safe / 1000)}.${tenths}`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function DefaultPawnAvatar({ color }: { color: "w" | "b" }) {
  const isWhite = color === "w";
  return (
    <svg
      viewBox="0 0 40 40"
      className="w-full h-full"
      aria-hidden="true"
    >
      <rect
        width="40"
        height="40"
        rx="3"
        fill={isWhite ? "#d6d3cd" : "#22201e"}
      />
      <circle
        cx="20"
        cy="13"
        r="5.5"
        fill={isWhite ? "#f5f5f4" : "#6b6863"}
      />
      <path
        d="M9 36c.6-8.2 5.2-13.5 11-13.5S30.4 27.8 31 36H9z"
        fill={isWhite ? "#f5f5f4" : "#6b6863"}
      />
    </svg>
  );
}

interface PlayerBarProps {
  name: string;
  rating?: number | null;
  country?: string;
  avatarBg?: string;
  avatarUrl?: string | null;
  avatarNode?: React.ReactNode;
  pawnAvatarColor?: "w" | "b";
  isTurn: boolean;
  clockMs?: number | null;
  capturedPieces?: PieceSymbol[];
  capturedColor?: Color;
  materialAdvantage?: number;
  subtitle?: string;
  isBottom?: boolean;
  showSettingsButton?: boolean;
}

export const PlayerBar = React.memo(function PlayerBar({
  name,
  rating,
  country,
  avatarBg = "#4a4744",
  avatarUrl,
  avatarNode,
  pawnAvatarColor,
  isTurn,
  clockMs,
  capturedPieces = [],
  capturedColor = "w",
  materialAdvantage = 0,
  subtitle,
  isBottom = false,
  showSettingsButton = true,
}: PlayerBarProps) {
  const { openSettings } = useApp();
  const isLowTime = typeof clockMs === "number" && clockMs > 0 && clockMs < 20_000;
  const isFlagged = typeof clockMs === "number" && clockMs <= 0;

  return (
    <div className="flex items-center justify-between gap-3 h-[44px] py-1 select-none">
      <div className="flex items-center gap-2.5 min-w-0">
        {avatarNode ? (
          <div className="w-10 h-10 rounded-[3px] overflow-hidden shrink-0">
            {avatarNode}
          </div>
        ) : avatarUrl ? (
          <div
            className="w-10 h-10 rounded-[3px] overflow-hidden shrink-0 border border-white/10"
            style={{ backgroundColor: avatarBg }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={avatarUrl}
              alt={name}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
        ) : pawnAvatarColor ? (
          <div className="w-10 h-10 rounded-[3px] overflow-hidden shrink-0 border border-white/10">
            <DefaultPawnAvatar color={pawnAvatarColor} />
          </div>
        ) : (
          <div
            className="w-10 h-10 rounded-[3px] flex items-center justify-center text-base font-bold text-white shrink-0 border border-white/10"
            style={{ backgroundColor: avatarBg }}
          >
            {name.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex flex-col justify-center">
          <div className="flex items-center gap-1.5 flex-wrap leading-tight">
            <span className="font-bold text-[14px] text-white truncate">
              {name}
            </span>
            {typeof rating === "number" && (
              <span className="text-[13px] font-normal text-white/60">
                ({rating})
              </span>
            )}
            {country && <CountryFlag code={country} className="w-4 h-[11px]" />}
            {subtitle && (
              <span className="text-[11px] text-[#81b64c] font-semibold">
                {subtitle}
              </span>
            )}
          </div>

          {(capturedPieces.length > 0 || materialAdvantage > 0) && (
            <div className="flex items-center gap-1 mt-0.5 leading-none">
              {capturedPieces.length > 0 && (
                <div className="flex items-center -space-x-1">
                  {capturedPieces.map((p, idx) => (
                    <div key={`${p}-${idx}`} className="w-3.5 h-3.5">
                      <ChessPiece type={p} color={capturedColor} />
                    </div>
                  ))}
                </div>
              )}
              {materialAdvantage > 0 && (
                <span className="text-[11px] font-bold text-white/70 ml-0.5">
                  +{materialAdvantage}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {typeof clockMs === "number" && (
          <div
            className={`h-10 min-w-[96px] px-3 rounded-[4px] flex items-center justify-end font-mono font-bold text-[22px] tabular-nums transition-colors ${
              isFlagged
                ? "bg-[#b91c1c] text-white"
                : isTurn
                  ? isLowTime
                    ? "bg-[#991b1b] text-white animate-pulse"
                    : isBottom
                      ? "bg-white text-[#262421]"
                      : "bg-[#262421] text-white border border-white/15"
                  : isBottom
                    ? "bg-[#9e9c9a] text-[#262421]/60"
                    : "bg-[#262421]/80 text-white/50"
            }`}
          >
            {formatClock(clockMs)}
          </div>
        )}
        {!isBottom && showSettingsButton && (
          <button
            type="button"
            onClick={openSettings}
            title="Board & Game Settings"
            aria-label="Board Settings"
            className="p-1.5 rounded hover:bg-white/10 text-white/60 hover:text-white transition"
          >
            <Settings className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
});

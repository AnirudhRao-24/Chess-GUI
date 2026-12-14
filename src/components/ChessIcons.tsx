"use client";

import React, { useId } from "react";

interface IconProps {
  className?: string;
}

/** Crimson Red Staunton Pawn Brand Mark on Dark Grey-Black Tile */
export function ChessComMark({ className = "w-7 h-7" }: IconProps) {
  const uid = useId();
  const leftId = `${uid}-left`;
  const rightId = `${uid}-right`;

  return (
    <svg viewBox="0 0 32 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={leftId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f87171" />
          <stop offset="100%" stopColor="#dc2626" />
        </linearGradient>
        <linearGradient id={rightId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
      </defs>
      {/* Subtle Dark Grey-Black Rounded Tile */}
      <rect x="0.5" y="0.5" width="31" height="35" rx="7" fill="#2c2b28" stroke="#3f3d39" strokeWidth="1" />
      {/* Left Bright Red Facet of Staunton Pawn */}
      <path
        d="M16 4c-2.6 0-4.65 2.05-4.65 4.6 0 1.68.86 3.14 2.18 3.96-1.22.4-2.08 1.08-2.08 1.86 0 .86 1 1.58 2.36 1.9-1.18 3.76-3.54 7.12-6.3 9.6-.4.36-.6.86-.6 1.4v1.45h9.09V4z"
        fill={`url(#${leftId})`}
      />
      {/* Right Shaded Crimson Facet of Staunton Pawn */}
      <path
        d="M16 4v24.77h9.09v-1.45c0-.54-.2-1.04-.6-1.4-2.76-2.48-5.12-5.84-6.3-9.6 1.36-.32 2.36-1.04 2.36-1.9 0-.78-.86-1.46-2.08-1.86 1.32-.82 2.18-2.28 2.18-3.96C20.65 6.05 18.6 4 16 4z"
        fill={`url(#${rightId})`}
      />
      {/* Glossy Top Highlight on Head */}
      <ellipse cx="14.3" cy="7.3" rx="1.45" ry="1.15" fill="#fecaca" opacity="0.7" />
      {/* Double-Stepped Base */}
      <rect x="5.5" y="28.6" width="21" height="3.5" rx="1.5" fill="#7f1d1d" />
      <rect x="6" y="28.6" width="10" height="1.6" rx="0.8" fill="#ef4444" opacity="0.75" />
    </svg>
  );
}

/** Play Section & Play Online: Sleek hand holding tilted cream/marble chess pawn */
export function PlayNavIcon({ className = "w-6 h-6" }: IconProps) {
  const uid = useId();
  const pawnId = `${uid}-pawn`;
  const handId = `${uid}-hand`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={pawnId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#e8e5df" />
          <stop offset="100%" stopColor="#cbc5bc" />
        </linearGradient>
        <linearGradient id={handId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f3c5a2" />
          <stop offset="100%" stopColor="#d4936a" />
        </linearGradient>
      </defs>
      <g transform="rotate(-11 19.5 13)">
        <circle cx="19.5" cy="7.5" r="3.9" fill={`url(#${pawnId})`} />
        <ellipse cx="19.5" cy="11.3" rx="3.4" ry="1.1" fill="#d6d1c8" />
        <path
          d="M16.5 11.7h6c-.7 2-.3 4.2 1.2 6h-8.4c1.5-1.8 1.9-4 1.2-6z"
          fill={`url(#${pawnId})`}
        />
        <rect x="14.2" y="17.5" width="10.6" height="2.6" rx="1.2" fill="#c7c1b7" />
      </g>
      <path
        d="M8.5 21.2c0-1.4 1.1-2.5 2.5-2.5h4.3l2 1.8h8.7c1.4 0 2.5 1.1 2.5 2.4 0 3-3.4 6.1-9.1 6.1H11c-1.4 0-2.5-1.1-2.5-2.5v-5.3z"
        fill={`url(#${handId})`}
      />
      <path
        d="M15.4 22.8h6.4c.7 0 1.2.5 1.2 1.1 0 .6-.5 1.1-1.2 1.1h-5.6"
        fill="none"
        stroke="#b5744c"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <rect x="3" y="20" width="6.2" height="10.2" rx="1.6" fill="#64748b" />
      <rect x="3" y="20" width="6.2" height="3.2" rx="1.2" fill="#94a3b8" />
      <circle cx="6.1" cy="27.2" r="1" fill="#cbd5e1" />
    </svg>
  );
}

/** Opening Explorer / Openings: Rich Emerald Study Book with Gold Bookmark */
export function OpeningExplorerIcon({ className = "w-6 h-6" }: IconProps) {
  const uid = useId();
  const coverId = `${uid}-cover`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={coverId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a3d160" />
          <stop offset="100%" stopColor="#4f852b" />
        </linearGradient>
      </defs>
      <rect x="5" y="6" width="26" height="24" rx="3" fill={`url(#${coverId})`} />
      <path d="M7.5 8.5h9.8c1 0 1.7.7 1.7 1.7v16.3c-2.8-1-6.5-1-11.5-.3V8.5z" fill="#f8fafc" />
      <path d="M28.5 8.5h-9.8c-1 0-1.7.7-1.7 1.7v16.3c2.8-1 6.5-1 11.5-.3V8.5z" fill="#e2e8f0" />
      <line x1="18" y1="9.5" x2="18" y2="26.2" stroke="#94a3b8" strokeWidth="1.2" />
      <path d="M21 8.5h3.2v10.2l-1.6-1.4-1.6 1.4V8.5z" fill="#f59e0b" />
      <line x1="9.8" y1="12.5" x2="15.2" y2="12.5" stroke="#64748b" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="9.8" y1="16" x2="15.2" y2="16" stroke="#64748b" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="9.8" y1="19.5" x2="13.8" y2="19.5" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Train: Diagonal Brushed-Steel 3D Dumbbell */
export function TrainNavIcon({ className = "w-6 h-6" }: IconProps) {
  const uid = useId();
  const steelId = `${uid}-steel`;
  const darkId = `${uid}-dark`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={steelId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="50%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
        <linearGradient id={darkId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
      </defs>
      <g transform="rotate(-38 18 18)">
        <rect x="9.5" y="15.8" width="17" height="4.4" rx="1.2" fill={`url(#${darkId})`} />
        <rect x="6.5" y="10.5" width="4.4" height="15" rx="1.6" fill={`url(#${steelId})`} />
        <rect x="25.1" y="10.5" width="4.4" height="15" rx="1.6" fill={`url(#${steelId})`} />
        <rect x="3.2" y="13" width="3" height="10" rx="1.2" fill={`url(#${darkId})`} />
        <rect x="29.8" y="13" width="3" height="10" rx="1.2" fill={`url(#${darkId})`} />
      </g>
    </svg>
  );
}

/** Community: Layered Warm Amber + Sky-Blue Player Busts */
export function CommunityNavIcon({ className = "w-6 h-6" }: IconProps) {
  const uid = useId();
  const blueId = `${uid}-blue`;
  const orangeId = `${uid}-orange`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={blueId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <linearGradient id={orangeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fdba74" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <circle cx="23.5" cy="12" r="4.4" fill="#7dd3fc" />
      <path d="M16 28c0-4.2 3.3-7 7.5-7s7.5 2.8 7.5 7H16z" fill={`url(#${blueId})`} />
      <circle cx="13" cy="13.5" r="5" fill="#fdba74" stroke="#262421" strokeWidth="1" />
      <path d="M4.5 29.5c0-4.6 3.7-7.6 8.5-7.6s8.5 3 8.5 7.6H4.5z" fill={`url(#${orangeId})`} />
    </svg>
  );
}

/** Leaderboards: 3-Step Championship Podium with Gold Crown */
export function LeaderboardPodiumIcon({ className = "w-6 h-6" }: IconProps) {
  const uid = useId();
  const goldId = `${uid}-gold`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={goldId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <rect x="4" y="21" width="8.5" height="10" rx="1.4" fill="#94a3b8" />
      <rect x="13.8" y="15" width="8.5" height="16" rx="1.4" fill={`url(#${goldId})`} />
      <rect x="23.5" y="23" width="8.5" height="8" rx="1.4" fill="#b45309" />
      <path d="M14.5 12l-1-4.8 2.8 2 1.7-3.4 1.7 3.4 2.8-2-1 4.8h-7z" fill="#fde047" />
    </svg>
  );
}

/** Analysis / Game Review: Glossy Magnifying Lens over 2x2 Green/Cream Chessboard */
export function AnalysisNavIcon({ className = "w-6 h-6" }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect x="4" y="4" width="11" height="11" rx="1.2" fill="#ebecd0" />
      <rect x="15" y="4" width="11" height="11" rx="1.2" fill="#739552" />
      <rect x="4" y="15" width="11" height="11" rx="1.2" fill="#739552" />
      <rect x="15" y="15" width="11" height="11" rx="1.2" fill="#ebecd0" />
      <path d="M24.2 24.2L31 31" stroke="#475569" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M24.2 24.2L30.5 30.5" stroke="#cbd5e1" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="19.5" cy="19.5" r="7.2" fill="#38bdf8" fillOpacity="0.34" stroke="#f8fafc" strokeWidth="2.2" />
      <path d="M16 16.5a4.5 4.5 0 0 1 4.2-1.8" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" fill="none" opacity="0.85" />
    </svg>
  );
}

/** Profile Badge: Emerald & White Player Card Emblem */
export function ProfileBadgeIcon({ className = "w-6 h-6" }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect x="5" y="6" width="26" height="24" rx="4" fill="#334155" />
      <rect x="5" y="6" width="26" height="7" rx="3" fill="#81b64c" />
      <circle cx="18" cy="18.5" r="3.6" fill="#f8fafc" />
      <path d="M11.5 27.5c0-3 2.9-5 6.5-5s6.5 2 6.5 5h-13z" fill="#cbd5e1" />
    </svg>
  );
}

/** Other: Three crisp rounded dots */
export function OtherNavIcon({ className = "w-6 h-6" }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <circle cx="9.5" cy="18" r="2.7" fill="#a8a5a0" />
      <circle cx="18" cy="18" r="2.7" fill="#a8a5a0" />
      <circle cx="26.5" cy="18" r="2.7" fill="#a8a5a0" />
    </svg>
  );
}

/** Machined Steel Settings Gear */
export function SettingsGearIcon({ className = "w-6 h-6" }: IconProps) {
  const uid = useId();
  const metalId = `${uid}-metal`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
      </defs>
      <path
        d="M15.4 4.2h5.2l.8 3.2c1 .3 1.9.7 2.8 1.2l2.8-1.7 3.7 3.7-1.7 2.8c.5.9.9 1.8 1.2 2.8l3.2.8v5.2l-3.2.8c-.3 1-.7 1.9-1.2 2.8l1.7 2.8-3.7 3.7-2.8-1.7c-.9.5-1.8.9-2.8 1.2l-.8 3.2h-5.2l-.8-3.2c-1-.3-1.9-.7-2.8-1.2l-2.8 1.7-3.7-3.7 1.7-2.8c-.5-.9-.9-1.8-1.2-2.8l-3.2-.8v-5.2l3.2-.8c.3-1 .7-1.9 1.2-2.8L5.3 9.4l3.7-3.7 2.8 1.7c.9-.5 1.8-.9 2.8-1.2l.8-3.2z"
        fill={`url(#${metalId})`}
      />
      <circle cx="18" cy="18" r="5.2" fill="#262421" stroke="#cbd5e1" strokeWidth="1.4" />
    </svg>
  );
}

/** Play Online Lightning Bolt (3D Gold-to-Amber Bolt) */
export function LightningBoltIcon({ className = "w-8 h-8" }: IconProps) {
  const uid = useId();
  const goldId = `${uid}-gold`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={goldId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <path
        d="M21.8 3L7.5 19.8h8.4L13.2 33 28.5 16.2h-8.4L21.8 3z"
        fill="#92400e"
        transform="translate(0.9, 1.4)"
      />
      <path
        d="M21.8 3L7.5 19.8h8.4L13.2 33 28.5 16.2h-8.4L21.8 3z"
        fill={`url(#${goldId})`}
      />
      <path d="M20.5 6.2L10.8 18.2h5l3.2-9z" fill="#ffffff" opacity="0.45" />
    </svg>
  );
}

/** Play Bots Detailed Square CRT Robot */
export function BotHeadIcon({ className = "w-8 h-8" }: IconProps) {
  const uid = useId();
  const shellId = `${uid}-shell`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={shellId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
      </defs>
      <rect x="2.2" y="15" width="3.2" height="8" rx="1.6" fill="#64748b" />
      <rect x="30.6" y="15" width="3.2" height="8" rx="1.6" fill="#64748b" />
      <line x1="18" y1="4.5" x2="18" y2="9" stroke="#94a3b8" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="18" cy="4" r="2.4" fill="#38bdf8" />
      <circle cx="17.2" cy="3.2" r="0.8" fill="#e0f2fe" />
      <rect x="5" y="8.5" width="26" height="22" rx="6" fill={`url(#${shellId})`} />
      <rect x="8.2" y="12" width="19.6" height="14.5" rx="3.5" fill="#0f172a" />
      <rect x="9" y="12.8" width="18" height="12.9" rx="2.8" fill="#1e293b" />
      <rect x="12" y="15.8" width="4" height="4" rx="1.2" fill="#38bdf8" />
      <rect x="20" y="15.8" width="4" height="4" rx="1.2" fill="#38bdf8" />
      <circle cx="13.2" cy="17" r="0.8" fill="#e0f2fe" />
      <circle cx="21.2" cy="17" r="0.8" fill="#e0f2fe" />
      <path
        d="M13 21.8c1.5 1.8 8.5 1.8 10 0"
        stroke="#38bdf8"
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/** Play a Friend Handshake */
export function HandshakeBadgeIcon({ className = "w-8 h-8" }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <path d="M3 16l6.5-5.5 7 6-3.8 4-9.7-4.5z" fill="#c68652" />
      <path d="M33 16l-6.5-5.5-8.5 7 4.8 4.8L33 16z" fill="#f0c19d" />
      <path
        d="M9.5 18.5l6.2 6.2c1.4 1.4 3.6 1.4 5 0l5.3-5.3-4.6-4.4-4.7 3.6-3.6-3.1-3.6 3z"
        fill="#d99a6a"
      />
      <path d="M13 21l2.5 2.5M15.5 23l2.2 2.2M18 24.5l2 2" stroke="#9c5f34" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** Tournaments Gold Medal */
export function MedalBadgeIcon({ className = "w-8 h-8" }: IconProps) {
  const uid = useId();
  const faceId = `${uid}-face`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={faceId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <path d="M10.2 3h6.2l2.6 10h-5.2L10.2 3z" fill="#81b64c" />
      <path d="M25.8 3h-6.2L17 13h5.2L25.8 3z" fill="#4f863b" />
      <rect x="13" y="11" width="10" height="2.4" rx="1" fill="#b45309" />
      <circle cx="18" cy="22.2" r="10.2" fill="#b45309" />
      <circle cx="18" cy="22.2" r="8.8" fill={`url(#${faceId})`} />
      <circle cx="18" cy="22.2" r="6.8" fill="#fbbf24" />
      <path
        d="M18 17.2l1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5L18 17.2z"
        fill="#fef9c3"
      />
    </svg>
  );
}

/** Stats Blue Ascending 3D Bar Chart */
export function StatsChartIcon({ className = "w-8 h-8" }: IconProps) {
  const uid = useId();
  const barId = `${uid}-bar`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={barId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <rect x="5" y="18" width="6.8" height="12.5" rx="1.5" fill={`url(#${barId})`} />
      <rect x="14.6" y="7" width="6.8" height="23.5" rx="1.5" fill="#0ea5e9" />
      <rect x="24.2" y="13" width="6.8" height="17.5" rx="1.5" fill={`url(#${barId})`} />
      <rect x="3" y="29.8" width="30" height="2.5" rx="1.2" fill="#64748b" />
    </svg>
  );
}

/** Game History / Archive Chess Folder Icon */
export function ArchiveFolderIcon({ className = "w-8 h-8" }: IconProps) {
  const uid = useId();
  const folderId = `${uid}-folder`;

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={folderId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#eab308" />
        </linearGradient>
      </defs>
      <path d="M4 9.5C4 7.8 5.3 6.5 7 6.5h7.5l2.8 3H29c1.7 0 3 1.3 3 3v15c0 1.7-1.3 3-3 3H7c-1.7 0-3-1.3-3-3v-18z" fill="#b45309" />
      <rect x="4" y="11.5" width="28" height="18" rx="3" fill={`url(#${folderId})`} />
      <rect x="8.5" y="15.5" width="4.6" height="4.6" fill="#fef9c3" />
      <rect x="13.1" y="15.5" width="4.6" height="4.6" fill="#78350f" />
      <rect x="8.5" y="20.1" width="4.6" height="4.6" fill="#78350f" />
      <rect x="13.1" y="20.1" width="4.6" height="4.6" fill="#fef9c3" />
      <rect x="20.5" y="17" width="7.5" height="2.2" rx="1" fill="#92400e" />
      <rect x="20.5" y="21.2" width="5.5" height="2.2" rx="1" fill="#92400e" />
    </svg>
  );
}

/** Speed Icons: Bullet / Blitz / Rapid / Brilliant */
export function BulletIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <g transform="rotate(-30 12 12)">
        <path d="M5 9h9c3.6 0 6 1.4 6 3s-2.4 3-6 3H5V9z" fill="#fde047" />
        <path d="M5 12h15c0 1.6-2.4 3-6 3H5v-3z" fill="#d97706" />
        <rect x="2.2" y="9" width="2.4" height="6" rx="0.6" fill="#f59e0b" />
      </g>
    </svg>
  );
}

export function BlitzIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M13.5 2L5 13.5h5.5L8.5 22 19 10.5h-5.5L13.5 2z" fill="#facc15" />
    </svg>
  );
}

export function RapidClockIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="9.5" y="1.8" width="5" height="2.2" rx="0.7" fill="#81b64c" />
      <rect x="16.5" y="4.2" width="2.8" height="2" rx="0.6" transform="rotate(40 17.5 5)" fill="#81b64c" />
      <circle cx="12" cy="13" r="8.5" fill="#81b64c" />
      <circle cx="12" cy="13" r="6" fill="#262421" />
      <path d="M12 9v4.2l3.2 1.9" stroke="#ebecd0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BrilliantBadgeIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" fill="#1baca6" />
      <rect x="7.8" y="6.2" width="2.7" height="7.6" rx="1.2" fill="#ffffff" />
      <circle cx="9.15" cy="16.5" r="1.4" fill="#ffffff" />
      <rect x="13.5" y="6.2" width="2.7" height="7.6" rx="1.2" fill="#ffffff" />
      <circle cx="14.85" cy="16.5" r="1.4" fill="#ffffff" />
    </svg>
  );
}

/** Illustrated Coach Portrait */
export function CoachAvatar({ className = "w-12 h-12" }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d="M7 46c0-7.8 7.4-12.5 17-12.5S41 38.2 41 46H7z" fill="#2f567a" />
      <path d="M19 33.8l5 5.6 5-5.6h-10z" fill="#e2e8f0" />
      <rect x="20.5" y="28" width="7" height="7" rx="2" fill="#e2ad84" />
      <circle cx="13.5" cy="21" r="2.6" fill="#e2ad84" />
      <circle cx="34.5" cy="21" r="2.6" fill="#e2ad84" />
      <rect x="14" y="10" width="20" height="22" rx="9.5" fill="#f3c5a2" />
      <path d="M13.5 19c0-6.8 4.4-11.2 10.5-11.2S34.5 12.2 34.5 19c-2-3-5.6-4.5-10.5-4.5S15.5 16 13.5 19z" fill="#5e3a20" />
      <path d="M14.2 22c0 6.2 4.3 10.5 9.8 10.5s9.8-4.3 9.8-10.5c-2.6 2.2-5.8 3.2-9.8 3.2s-7.2-1-9.8-3.2z" fill="#5e3a20" />
      <path d="M20.5 26.8c2 1.6 5 1.6 7 0" stroke="#f8fafc" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <circle cx="19.5" cy="19.5" r="1.4" fill="#1e293b" />
      <circle cx="28.5" cy="19.5" r="1.4" fill="#1e293b" />
      <rect x="15.8" y="17.2" width="7.2" height="5" rx="1.4" fill="none" stroke="#1e293b" strokeWidth="1.4" />
      <rect x="25" y="17.2" width="7.2" height="5" rx="1.4" fill="none" stroke="#1e293b" strokeWidth="1.4" />
      <line x1="23" y1="19.5" x2="25" y2="19.5" stroke="#1e293b" strokeWidth="1.4" />
    </svg>
  );
}

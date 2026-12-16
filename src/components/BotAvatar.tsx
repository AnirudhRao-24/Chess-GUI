"use client";

import React, { useId } from "react";
import { BotAppearance, getBotById } from "@/lib/bots";

interface BotAvatarProps {
  botId: string;
  className?: string;
}

function renderHairBack(app: BotAppearance) {
  const h = app.hair;
  switch (app.hairStyle) {
    case "longWavy":
      return (
        <path
          d="M17 34c-2 10-4 22-3 32h52c1-10-1-22-3-32 0-12-10-20-23-20S17 22 17 34z"
          fill={h}
        />
      );
    case "bob":
      return (
        <path
          d="M18 33c-2 8-2 16 1 22h42c3-6 3-14 1-22-1-11-10-19-22-19s-21 8-22 19z"
          fill={h}
        />
      );
    case "afro":
      return <circle cx="40" cy="30" r="23" fill={h} />;
    case "bun":
      return (
        <>
          <circle cx="40" cy="12" r="8.5" fill={h} />
          <path d="M21 32c0-11 8.5-18 19-18s19 7 19 18v12H21V32z" fill={h} />
        </>
      );
    case "ponytail":
      return (
        <>
          <path d="M54 26c6 2 9 10 7 24-3-2-6-6-6-12l-1-12z" fill={h} />
          <path d="M21 32c0-11 8.5-18 19-18s19 7 19 18H21z" fill={h} />
        </>
      );
    case "hijab":
      return (
        <path
          d="M17 33c0-13 10-22 23-22s23 9 23 22c0 14-2 27-5 35H22c-3-8-5-21-5-35z"
          fill={app.shirtColor}
        />
      );
    default:
      return null;
  }
}

function renderHairFront(app: BotAppearance) {
  const h = app.hair;
  switch (app.hairStyle) {
    case "bald":
      return (
        <ellipse
          cx="34"
          cy="22"
          rx="4.5"
          ry="1.8"
          transform="rotate(-20 34 22)"
          fill="#ffffff"
          opacity="0.28"
        />
      );
    case "buzz":
      return (
        <path
          d="M23 31c0-10 7-16 17-16s17 6 17 16c-3-4-9-6-17-6s-14 2-17 6z"
          fill={h}
          opacity="0.88"
        />
      );
    case "quiff":
      return (
        <>
          <path
            d="M22 33c-1-12 6-20 18-21 10-1 18 4 19 13 0 3-1 6-2 8-3-6-10-8-18-7-7 1-13 3-17 7z"
            fill={h}
          />
          <path
            d="M28 19c5-3 13-4 19-2"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.22"
            fill="none"
          />
        </>
      );
    case "shortPart":
      return (
        <path
          d="M22 33c0-11 7.5-18.5 18-18.5s18 7.5 18 18.5c-4-5-11-7-20-6.5-6 .4-11 2.5-16 6.5z"
          fill={h}
        />
      );
    case "curly":
      return (
        <path
          d="M21 31c-2-5 1-11 6-12 2-5 9-7 14-5 5-2 11 1 13 6 4 1 6 7 4 12-4-5-11-7-18-7s-14 2-19 6z"
          fill={h}
        />
      );
    case "bob":
    case "longWavy":
      return (
        <path
          d="M22 33c1-11 8-17 18-17s17 6 18 17c-5-4-11-9-16-10-4 3-12 7-20 10z"
          fill={h}
        />
      );
    case "bun":
    case "ponytail":
      return (
        <path
          d="M22 32c1-10 8-16 18-16s17 6 18 16c-5-5-11-7-18-7s-13 2-18 7z"
          fill={h}
        />
      );
    case "mohawk":
      return (
        <path
          d="M35 8h10l3 16c-5-2-11-2-16 0L35 8z"
          fill={h}
        />
      );
    case "hijab":
      return (
        <path
          d="M20 34c2-11 10-17 20-17s18 6 20 17c-4-7-11-11-20-11s-16 4-20 11z"
          fill={app.shirtColor}
        />
      );
    case "afro":
      return (
        <path
          d="M21 29c4-6 11-9 19-9s15 3 19 9c-5-3-12-4-19-4s-14 1-19 4z"
          fill={h}
        />
      );
  }
}

function renderOutfit(app: BotAppearance) {
  const c = app.shirtColor;
  switch (app.outfit) {
    case "suit":
      return (
        <>
          <path d="M12 80c0-15 11-24 28-24s28 9 28 24H12z" fill={c} />
          <polygon points="31,56 40,74 49,56" fill="#f8fafc" />
          <polygon points="38,60 42,60 43,75 40,79 37,75" fill={app.accentColor || "#dc2626"} />
          <polygon points="31,56 35,56 38,71 28,67" fill="#111827" opacity="0.25" />
          <polygon points="49,56 45,56 42,71 52,67" fill="#111827" opacity="0.25" />
        </>
      );
    case "hoodie":
      return (
        <>
          <path d="M11 80c0-15 12-24 29-24s29 9 29 24H11z" fill={c} />
          <path d="M27 57c4 8 22 8 26 0" stroke="#000000" strokeOpacity="0.25" strokeWidth="3" fill="none" />
          <line x1="34" y1="63" x2="34" y2="76" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
          <line x1="46" y1="63" x2="46" y2="76" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
        </>
      );
    case "jersey":
      return (
        <>
          <path d="M12 80c0-14 12-23 28-23s28 9 28 23H12z" fill={c} />
          <path d="M30 57l10 11 10-11" fill="none" stroke={app.accentColor || "#ffffff"} strokeWidth="3" strokeLinejoin="round" />
        </>
      );
    case "turtleneck":
      return (
        <>
          <path d="M12 80c0-14 12-23 28-23s28 9 28 23H12z" fill={c} />
          <rect x="31" y="51" width="18" height="9" rx="3" fill={c} stroke="#000000" strokeOpacity="0.15" />
        </>
      );
    default:
      return (
        <>
          <path d="M12 80c0-14 12-23 28-23s28 9 28 23H12z" fill={c} />
          <path d="M32 56l8 9 8-9h-16z" fill="#f1f5f9" />
        </>
      );
  }
}

function renderHumanPortrait(app: BotAppearance) {
  return (
    <>
      {renderOutfit(app)}
      {/* Neck & Chin Shadow */}
      <rect x="33.5" y="47" width="13" height="12" rx="4" fill={app.skin} />
      <path d="M33.5 50c3.5 2.5 9.5 2.5 13 0v4c-4 1.5-9 1.5-13 0v-4z" fill="#000000" opacity="0.14" />

      {/* Back Hair Volume */}
      {renderHairBack(app)}

      {/* Ears */}
      <circle cx="22.5" cy="37" r="4.2" fill={app.skin} />
      <circle cx="57.5" cy="37" r="4.2" fill={app.skin} />
      <circle cx="22.5" cy="37" r="2" fill="#000000" opacity="0.1" />
      <circle cx="57.5" cy="37" r="2" fill="#000000" opacity="0.1" />

      {/* Sculpted Face */}
      <path
        d="M23 32c0-10.5 7.5-17 17-17s17 6.5 17 17v5.5c0 9.5-7.6 16.5-17 16.5s-17-7-17-16.5V32z"
        fill={app.skin}
      />

      {/* Nose bridge shadow */}
      <path d="M40 34v6.5c0 .8-.8 1.5-1.8 1.5" stroke="#000000" strokeOpacity="0.18" strokeWidth="1.6" strokeLinecap="round" fill="none" />

      {/* Eyes with sclera + iris + catchlight */}
      <ellipse cx="33" cy="35" rx="3.4" ry="2.7" fill="#ffffff" />
      <ellipse cx="47" cy="35" rx="3.4" ry="2.7" fill="#ffffff" />
      <circle cx="33.3" cy="35.1" r="1.9" fill="#1e293b" />
      <circle cx="47.3" cy="35.1" r="1.9" fill="#1e293b" />
      <circle cx="33.9" cy="34.4" r="0.65" fill="#ffffff" />
      <circle cx="47.9" cy="34.4" r="0.65" fill="#ffffff" />

      {/* Eyebrows */}
      <path
        d={
          app.expression === "serious"
            ? "M29 30.2l7.5 1.2M51 30.2l-7.5 1.2"
            : "M29 30.8c2-1.4 5.5-1.4 7.5 0M43.5 30.8c2-1.4 5.5-1.4 7.5 0"
        }
        stroke={app.hair === "#c98b32" ? "#78350f" : app.hair}
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Facial Hair */}
      {app.facialHair === "fullBeard" && (
        <path
          d="M23 38c0 9.5 7.5 16.5 17 16.5s17-7 17-16.5c-2.5 2-5.5 3.5-8.5 3.5-2.5 0-4.5-1-8.5-1s-6 1-8.5 1c-3 0-6-1.5-8.5-3.5z"
          fill={app.hair}
        />
      )}
      {app.facialHair === "goatee" && (
        <path
          d="M34 45c0 4.5 2.5 8 6 8s6-3.5 6-8c-2 1-4 1.4-6 1.4s-4-.4-6-1.4z"
          fill={app.hair}
        />
      )}
      {app.facialHair === "mustache" && (
        <path d="M33 43.2c2-1.6 5-1.6 7 0 2-1.6 5-1.6 7 0" stroke={app.hair} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      )}

      {/* Mouth */}
      {app.expression === "grin" ? (
        <path d="M34 44.5c2 3.2 10 3.2 12 0z" fill="#ffffff" stroke="#7c2d12" strokeWidth="0.9" />
      ) : app.expression === "smirk" ? (
        <path d="M35.5 45.5c3 .8 6.5 0 9-1.8" stroke="#7c2d12" strokeWidth="1.9" strokeLinecap="round" fill="none" />
      ) : app.expression === "serious" ? (
        <path d="M35 45.5h10" stroke="#7c2d12" strokeWidth="1.9" strokeLinecap="round" />
      ) : (
        <path d="M34.5 44.5c2.5 2.5 8.5 2.5 11 0" stroke="#7c2d12" strokeWidth="1.9" strokeLinecap="round" fill="none" />
      )}

      {/* Front Hair */}
      {renderHairFront(app)}

      {/* Glasses */}
      {app.glasses === "round" && (
        <g stroke="#1e293b" strokeWidth="1.8" fill="rgba(255,255,255,0.14)">
          <circle cx="33" cy="35" r="5" />
          <circle cx="47" cy="35" r="5" />
          <line x1="38" y1="35" x2="42" y2="35" />
        </g>
      )}
      {app.glasses === "square" && (
        <g stroke="#1e293b" strokeWidth="1.8" fill="rgba(255,255,255,0.12)">
          <rect x="27.5" y="31.5" width="10.5" height="7" rx="1.6" />
          <rect x="42" y="31.5" width="10.5" height="7" rx="1.6" />
          <line x1="38" y1="35" x2="42" y2="35" />
        </g>
      )}
      {app.glasses === "sunglasses" && (
        <g stroke="#0f172a" strokeWidth="1.5" fill="#111827">
          <rect x="27.5" y="31.5" width="10.5" height="7" rx="2" />
          <rect x="42" y="31.5" width="10.5" height="7" rx="2" />
          <line x1="38" y1="34" x2="42" y2="34" />
        </g>
      )}

      {/* Accessories */}
      {app.accessory === "cap" && (
        <>
          <path d="M22 28c1-9 8-14 18-14s17 5 18 14H22z" fill={app.shirtColor} />
          <path d="M21 26.5h39c2.5 0 4 2 1 3H21v-3z" fill="#0f172a" />
        </>
      )}
      {app.accessory === "beanie" && (
        <>
          <path d="M22 28c1-10 8-15 18-15s17 5 18 15H22z" fill="#b45309" />
          <rect x="21" y="24" width="38" height="5.5" rx="2.5" fill="#d97706" />
        </>
      )}
      {app.accessory === "headband" && (
        <rect x="22" y="23.5" width="36" height="4" rx="2" fill={app.accentColor || "#ef4444"} />
      )}
    </>
  );
}

/**
 * Hand-crafted Chess.com-style editorial vector portraits & Engine chip illustrations.
 */
export const BotAvatar = React.memo(function BotAvatar({ botId, className = "w-10 h-10" }: BotAvatarProps) {
  const uid = useId().replace(/:/g, "");
  const bot = getBotById(botId);
  const app = bot.appearance;

  // Anirudh Custom Engine Avatar (Red Pawn on Charcoal Microchip with version badge)
  if (
    app.specialKind === "custom_v1" ||
    app.specialKind === "custom_v2" ||
    app.specialKind === "custom_v3"
  ) {
    const versionCfg =
      app.specialKind === "custom_v3"
        ? { label: "v3", badge: "#9333ea", border: "#a855f7", glow: "#e9d5ff" }
        : app.specialKind === "custom_v2"
          ? { label: "v2", badge: "#ea580c", border: "#f97316", glow: "#fed7aa" }
          : { label: "v1", badge: "#dc2626", border: "#dc2626", glow: "#fecaca" };
    return (
      <svg viewBox="0 0 80 80" className={className} aria-label={bot.name}>
        <rect width="80" height="80" rx="10" fill="#23221f" />
        <rect
          x="6"
          y="6"
          width="68"
          height="68"
          rx="8"
          fill="#2c2b28"
          stroke={versionCfg.border}
          strokeWidth="2"
        />
        <path
          d="M40 16c-5.2 0-9.3 4.1-9.3 9.2 0 3.3 1.7 6.3 4.3 7.9-2.4.8-4.1 2.2-4.1 3.7 0 1.7 2 3.1 4.7 3.8-2.3 7.5-7 14.2-12.5 19.1-.8.7-1.2 1.7-1.2 2.8v2.7H40V16z"
          fill="#ef4444"
        />
        <path
          d="M40 16v49.2h18.1v-2.7c0-1.1-.4-2.1-1.2-2.8-5.5-4.9-10.2-11.6-12.5-19.1 2.7-.7 4.7-2.1 4.7-3.8 0-1.5-1.7-2.9-4.1-3.7 2.6-1.6 4.3-4.6 4.3-7.9C49.3 20.1 45.2 16 40 16z"
          fill="#b91c1c"
        />
        <ellipse cx="36.6" cy="22.6" rx="2.8" ry="2.2" fill={versionCfg.glow} opacity="0.75" />
        <rect x="19" y="63.5" width="42" height="6.5" rx="3" fill="#7f1d1d" />
        <rect x="49" y="8" width="23" height="15" rx="4" fill={versionCfg.badge} />
        <text
          x="60.5"
          y="18.5"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="9.5"
          fontWeight="900"
          fontFamily="system-ui, sans-serif"
        >
          {versionCfg.label}
        </text>
      </svg>
    );
  }

  // Engine CPU Microchip Illustration (Images 4 & 5!)
  if (app.specialKind === "engine") {
    const lvl = app.engineLevel || 16;
    const pinPositions = [22, 30, 38, 46, 54];
    return (
      <svg viewBox="0 0 80 80" className={className} aria-label={bot.name}>
        <rect width="80" height="80" rx="10" fill="#21201d" />
        {/* Symmetric IC pins on all 4 sides */}
        {pinPositions.map((p) => (
          <React.Fragment key={p}>
            <rect x={p} y="6" width="3.5" height="9" rx="1" fill="#d1d5db" />
            <rect x={p} y="65" width="3.5" height="9" rx="1" fill="#d1d5db" />
            <rect x="6" y={p} width="9" height="3.5" rx="1" fill="#d1d5db" />
            <rect x="65" y={p} width="9" height="3.5" rx="1" fill="#d1d5db" />
          </React.Fragment>
        ))}
        {/* Chip outer metal frame */}
        <rect x="14" y="14" width="52" height="52" rx="6" fill="#4b5563" stroke="#9ca3af" strokeWidth="1.5" />
        {/* Inner silicon core */}
        <rect x="20" y="20" width="40" height="40" rx="4" fill="#18181b" />
        {/* Corner solder dots */}
        <circle cx="24" cy="24" r="1.4" fill="#9ca3af" />
        <circle cx="56" cy="24" r="1.4" fill="#9ca3af" />
        <circle cx="24" cy="56" r="1.4" fill="#9ca3af" />
        <circle cx="56" cy="56" r="1.4" fill="#9ca3af" />
        <text
          x="40"
          y="47"
          textAnchor="middle"
          fill="#f8fafc"
          fontSize={lvl >= 10 ? "21" : "23"}
          fontWeight="900"
          fontFamily="system-ui, sans-serif"
        >
          {lvl}
        </text>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 80 80" className={className} aria-label={bot.name}>
      <defs>
        <linearGradient id={`bg-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={app.bgFrom} />
          <stop offset="100%" stopColor={app.bgTo} />
        </linearGradient>
        <radialGradient id={`glow-${uid}`} cx="50%" cy="40%" r="52%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="80" height="80" rx="10" fill={`url(#bg-${uid})`} />
      <rect width="80" height="80" rx="10" fill={`url(#glow-${uid})`} />

      {renderHumanPortrait(app)}
    </svg>
  );
});

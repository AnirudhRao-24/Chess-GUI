import React from "react";

interface FlagSpec {
  type: "h3" | "v3" | "h2" | "cross" | "circle" | "canton";
  colors: string[];
  accent?: string;
}

const FLAG_MAP: Record<string, FlagSpec> = {
  US: { type: "canton", colors: ["#b22234", "#ffffff", "#3c3b6e"] },
  IN: { type: "h3", colors: ["#ff9933", "#ffffff", "#138808"], accent: "#000080" },
  NL: { type: "h3", colors: ["#ae1c28", "#ffffff", "#21468b"] },
  DE: { type: "h3", colors: ["#111111", "#dd0000", "#ffce00"] },
  FR: { type: "v3", colors: ["#0055a4", "#ffffff", "#ef4135"] },
  IT: { type: "v3", colors: ["#009246", "#ffffff", "#ce2b37"] },
  ES: { type: "h3", colors: ["#aa151b", "#f1bf00", "#aa151b"] },
  RO: { type: "v3", colors: ["#002b7f", "#fcd116", "#ce1126"] },
  BE: { type: "v3", colors: ["#111111", "#fdda24", "#ef3340"] },
  IE: { type: "v3", colors: ["#169b62", "#ffffff", "#ff883e"] },
  MX: { type: "v3", colors: ["#006847", "#ffffff", "#ce1126"], accent: "#8c6239" },
  NG: { type: "v3", colors: ["#008751", "#ffffff", "#008751"] },
  AT: { type: "h3", colors: ["#ed2939", "#ffffff", "#ed2939"] },
  HU: { type: "h3", colors: ["#cd2a3e", "#ffffff", "#436f4d"] },
  BG: { type: "h3", colors: ["#ffffff", "#00966e", "#d62612"] },
  HR: { type: "h3", colors: ["#ff0000", "#ffffff", "#171796"] },
  RS: { type: "h3", colors: ["#c6363c", "#0c4076", "#ffffff"] },
  EG: { type: "h3", colors: ["#ce1126", "#ffffff", "#111111"] },
  CO: { type: "h3", colors: ["#fcd116", "#003893", "#ce1126"] },
  AR: { type: "h3", colors: ["#74acdf", "#ffffff", "#74acdf"], accent: "#f6b40e" },
  AZ: { type: "h3", colors: ["#00b5e2", "#ef3340", "#509e2f"] },
  UZ: { type: "h3", colors: ["#0099b5", "#ffffff", "#1eb53a"] },
  GH: { type: "h3", colors: ["#cf0921", "#fcd116", "#006b3f"] },
  KE: { type: "h3", colors: ["#111111", "#bb0000", "#006600"] },
  PL: { type: "h2", colors: ["#ffffff", "#dc143c"] },
  UA: { type: "h2", colors: ["#0057b7", "#ffd700"] },
  SG: { type: "h2", colors: ["#ef3340", "#ffffff"] },
  LI: { type: "h2", colors: ["#002b7f", "#ce1126"] },
  NO: { type: "cross", colors: ["#ba0c2f", "#ffffff", "#00205b"] },
  DK: { type: "cross", colors: ["#c8102e", "#ffffff"] },
  SE: { type: "cross", colors: ["#006aa7", "#fecc00"] },
  IS: { type: "cross", colors: ["#02529c", "#ffffff", "#dc1e35"] },
  GB: { type: "cross", colors: ["#012169", "#ffffff", "#c8102e"] },
  CH: { type: "cross", colors: ["#d52b1e", "#ffffff"] },
  GR: { type: "cross", colors: ["#0d5eaf", "#ffffff"] },
  JP: { type: "circle", colors: ["#ffffff", "#bc002d"] },
  KR: { type: "circle", colors: ["#ffffff", "#cd2e3a"] },
  CN: { type: "circle", colors: ["#de2910", "#ffde00"] },
  TR: { type: "circle", colors: ["#e30a17", "#ffffff"] },
  MA: { type: "circle", colors: ["#c1272d", "#006233"] },
  BR: { type: "circle", colors: ["#009c3b", "#ffdf00"] },
  CA: { type: "v3", colors: ["#ff0000", "#ffffff", "#ff0000"], accent: "#ff0000" },
  AU: { type: "canton", colors: ["#012169", "#ffffff", "#c8102e"] },
  CL: { type: "canton", colors: ["#d52b1e", "#ffffff", "#0039a6"] },
  CZ: { type: "h2", colors: ["#ffffff", "#d7141a"], accent: "#11457e" },
  IL: { type: "h3", colors: ["#ffffff", "#0038b8", "#ffffff"] },
  JM: { type: "h3", colors: ["#009b3a", "#fed100", "#111111"] },
};

export const CountryFlag = React.memo(function CountryFlag({
  code,
  className = "w-4 h-[11px]",
}: {
  code?: string;
  className?: string;
}) {
  const norm = (code || "US").trim().toUpperCase();
  const spec = FLAG_MAP[norm];

  if (!spec) {
    return (
      <span
        className="inline-flex items-center justify-center px-1 rounded-[2px] bg-white/15 text-[9px] font-mono font-bold text-white/90 leading-none py-0.5"
        aria-label={norm}
      >
        {norm}
      </span>
    );
  }

  return (
    <svg
      viewBox="0 0 18 12"
      className={`${className} rounded-[2px] shrink-0 shadow-[0_0_0_1px_rgba(255,255,255,0.18)]`}
      role="img"
      aria-label={norm}
    >
      {spec.type === "h3" && (
        <>
          <rect width="18" height="4" y="0" fill={spec.colors[0]} />
          <rect width="18" height="4" y="4" fill={spec.colors[1]} />
          <rect width="18" height="4" y="8" fill={spec.colors[2]} />
          {spec.accent && <circle cx="9" cy="6" r="1.4" fill={spec.accent} />}
        </>
      )}
      {spec.type === "v3" && (
        <>
          <rect width="6" height="12" x="0" fill={spec.colors[0]} />
          <rect width="6" height="12" x="6" fill={spec.colors[1]} />
          <rect width="6" height="12" x="12" fill={spec.colors[2]} />
          {spec.accent && <circle cx="9" cy="6" r="1.6" fill={spec.accent} />}
        </>
      )}
      {spec.type === "h2" && (
        <>
          <rect width="18" height="6" y="0" fill={spec.colors[0]} />
          <rect width="18" height="6" y="6" fill={spec.colors[1]} />
          {spec.accent && <polygon points="0,0 8,6 0,12" fill={spec.accent} />}
        </>
      )}
      {spec.type === "cross" && (
        <>
          <rect width="18" height="12" fill={spec.colors[0]} />
          <rect width="18" height="3.2" y="4.4" fill={spec.colors[1]} />
          <rect width="3.2" height="12" x="5.4" fill={spec.colors[1]} />
          {spec.colors[2] && (
            <>
              <rect width="18" height="1.6" y="5.2" fill={spec.colors[2]} />
              <rect width="1.6" height="12" x="6.2" fill={spec.colors[2]} />
            </>
          )}
        </>
      )}
      {spec.type === "circle" && (
        <>
          <rect width="18" height="12" fill={spec.colors[0]} />
          <circle cx="9" cy="6" r="3.2" fill={spec.colors[1]} />
        </>
      )}
      {spec.type === "canton" && (
        <>
          <rect width="18" height="12" fill={spec.colors[0]} />
          <rect width="18" height="2" y="2" fill={spec.colors[1]} />
          <rect width="18" height="2" y="6" fill={spec.colors[1]} />
          <rect width="18" height="2" y="10" fill={spec.colors[1]} />
          <rect width="8.5" height="6.5" fill={spec.colors[2]} />
          <circle cx="4.2" cy="3.2" r="1.1" fill={spec.colors[1]} />
        </>
      )}
    </svg>
  );
});

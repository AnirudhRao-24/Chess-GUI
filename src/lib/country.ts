export const COUNTRY_OPTIONS: Array<{ code: string; name: string }> = [
  { code: "IN", name: "India" },
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "CA", name: "Canada" },
  { code: "AU", name: "Australia" },
  { code: "DE", name: "Germany" },
  { code: "FR", name: "France" },
  { code: "NL", name: "Netherlands" },
  { code: "NO", name: "Norway" },
  { code: "SE", name: "Sweden" },
  { code: "DK", name: "Denmark" },
  { code: "ES", name: "Spain" },
  { code: "IT", name: "Italy" },
  { code: "PL", name: "Poland" },
  { code: "UA", name: "Ukraine" },
  { code: "BR", name: "Brazil" },
  { code: "AR", name: "Argentina" },
  { code: "JP", name: "Japan" },
  { code: "KR", name: "South Korea" },
  { code: "CN", name: "China" },
  { code: "SG", name: "Singapore" },
  { code: "UZ", name: "Uzbekistan" },
  { code: "AZ", name: "Azerbaijan" },
  { code: "TR", name: "Turkey" },
  { code: "CH", name: "Switzerland" },
  { code: "AT", name: "Austria" },
  { code: "HU", name: "Hungary" },
  { code: "RO", name: "Romania" },
  { code: "BG", name: "Bulgaria" },
  { code: "GR", name: "Greece" },
  { code: "CZ", name: "Czechia" },
  { code: "MX", name: "Mexico" },
  { code: "CO", name: "Colombia" },
  { code: "CL", name: "Chile" },
  { code: "EG", name: "Egypt" },
  { code: "MA", name: "Morocco" },
  { code: "NG", name: "Nigeria" },
  { code: "KE", name: "Kenya" },
  { code: "GH", name: "Ghana" },
  { code: "IL", name: "Israel" },
  { code: "HR", name: "Croatia" },
  { code: "RS", name: "Serbia" },
  { code: "IS", name: "Iceland" },
  { code: "JM", name: "Jamaica" },
];

const TIMEZONE_COUNTRY_MAP: Record<string, string> = {
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "Europe/London": "GB",
  "Europe/Berlin": "DE",
  "Europe/Paris": "FR",
  "Europe/Amsterdam": "NL",
  "Europe/Oslo": "NO",
  "Europe/Stockholm": "SE",
  "Europe/Copenhagen": "DK",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Warsaw": "PL",
  "Europe/Kiev": "UA",
  "Europe/Kyiv": "UA",
  "Europe/Zurich": "CH",
  "Europe/Vienna": "AT",
  "Europe/Budapest": "HU",
  "Europe/Bucharest": "RO",
  "Europe/Sofia": "BG",
  "Europe/Athens": "GR",
  "Europe/Prague": "CZ",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Shanghai": "CN",
  "Asia/Singapore": "SG",
  "Asia/Tashkent": "UZ",
  "Asia/Baku": "AZ",
  "Europe/Istanbul": "TR",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Australia/Perth": "AU",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Sao_Paulo": "BR",
  "America/Argentina/Buenos_Aires": "AR",
  "America/Mexico_City": "MX",
  "America/Bogota": "CO",
  "America/Santiago": "CL",
  "Africa/Cairo": "EG",
  "Africa/Casablanca": "MA",
  "Africa/Lagos": "NG",
  "Africa/Nairobi": "KE",
  "Asia/Jerusalem": "IL",
};

/**
 * Best-effort client-side ISO-3166-1 alpha-2 country detection from browser timezone and locale.
 */
export function detectBrowserCountry(): string {
  if (typeof window === "undefined") return "US";
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_COUNTRY_MAP[tz]) {
      return TIMEZONE_COUNTRY_MAP[tz];
    }
    if (tz && tz.startsWith("America/")) {
      return "US";
    }
    const langs = navigator.languages?.length
      ? navigator.languages
      : [navigator.language];
    for (const lang of langs) {
      const parts = (lang || "").split(/[-_]/);
      if (parts.length >= 2 && /^[A-Za-z]{2}$/.test(parts[1])) {
        return parts[1].toUpperCase();
      }
    }
  } catch {
    // ignore browser API errors
  }
  return "US";
}

export type BotTier =
  | "Custom Engine"
  | "New to Chess"
  | "Beginner"
  | "Intermediate"
  | "Advanced"
  | "Master"
  | "Adaptive"
  | "Athletes"
  | "Musicians"
  | "Creators"
  | "Top Players"
  | "Personalities"
  | "Visualization"
  | "Engine";

export type HairStyle =
  | "quiff"
  | "shortPart"
  | "curly"
  | "bob"
  | "longWavy"
  | "bun"
  | "bald"
  | "mohawk"
  | "afro"
  | "ponytail"
  | "buzz"
  | "hijab";

export type FacialHair = "none" | "stubble" | "mustache" | "goatee" | "fullBeard";
export type GlassesStyle = "none" | "round" | "square" | "sunglasses" | "visor";
export type OutfitStyle = "collar" | "hoodie" | "suit" | "jersey" | "turtleneck";
export type AccessoryStyle = "none" | "crown" | "cap" | "beanie" | "headband" | "headset";
export type ExpressionStyle = "smile" | "grin" | "smirk" | "serious";

export interface BotAppearance {
  bgFrom: string;
  bgTo: string;
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  facialHair?: FacialHair;
  glasses?: GlassesStyle;
  outfit: OutfitStyle;
  shirtColor: string;
  accentColor?: string;
  accessory?: AccessoryStyle;
  expression?: ExpressionStyle;
  specialKind?: "engine" | "custom_v1" | "custom_v2" | "custom_v3";
  engineLevel?: number;
}

export interface BotProfile {
  id: string;
  name: string;
  rating: number;
  tier: BotTier;
  country: string;
  title: string;
  tagline: string;
  avatarBg: string;
  depth: number;
  blunderRate: number;
  quiescence: boolean;
  appearance: BotAppearance;
  quotes: {
    start: string;
    capture: string;
    check: string;
    win: string;
    lose: string;
  };
}

export const BOT_TIERS: BotTier[] = [
  "Custom Engine",
  "New to Chess",
  "Beginner",
  "Intermediate",
  "Advanced",
  "Master",
  "Adaptive",
  "Athletes",
  "Musicians",
  "Creators",
  "Top Players",
  "Personalities",
  "Visualization",
  "Engine",
];

interface BotSeedInput {
  id: string;
  name: string;
  rating: number;
  tier: BotTier;
  country: string;
  title: string;
  tagline: string;
  depth: number;
  blunderRate: number;
  quiescence: boolean;
  startQuote?: string;
  appearance: BotAppearance;
}

function makeBot(input: BotSeedInput): BotProfile {
  return {
    id: input.id,
    name: input.name,
    rating: input.rating,
    tier: input.tier,
    country: input.country,
    title: input.title,
    tagline: input.tagline,
    avatarBg: input.appearance.bgFrom,
    depth: input.depth,
    blunderRate: input.blunderRate,
    quiescence: input.quiescence,
    appearance: input.appearance,
    quotes: {
      start: input.startQuote || `I am ${input.name}. Ready for a great match!`,
      capture: "Sharp capture! Let's see how you respond.",
      check: "Check! Keep a close eye on your king.",
      win: `Good game! Review the critical turning point to sharpen your play.`,
      lose: `Well played! You outcalculated me cleanly.`,
    },
  };
}

const HAIR_CYCLE: HairStyle[] = [
  "shortPart",
  "bob",
  "quiff",
  "longWavy",
  "curly",
  "bun",
  "ponytail",
  "buzz",
  "afro",
  "bald",
];
const SKINS = ["#fbd6bd", "#f1c29b", "#e0a97d", "#c68757", "#8d5534", "#f6d7c4"];
const HAIR_COLORS = ["#2b1e16", "#4a2e1b", "#8a4b24", "#1b1c20", "#c98b32", "#7c2d12", "#6b7280"];
const SHIRTS = ["#2c4c6e", "#7c2d12", "#3f6212", "#4338ca", "#0f766e", "#6d28d9", "#9f1239", "#374151"];
const BG_PALETTES: Array<[string, string]> = [
  ["#2d4a3e", "#1b2e26"],
  ["#334155", "#1e293b"],
  ["#3b3556", "#231f36"],
  ["#4a3728", "#2d2016"],
  ["#29485c", "#172b38"],
  ["#4b3042", "#2b1925"],
];
const OUTFITS: OutfitStyle[] = ["collar", "hoodie", "suit", "jersey", "turtleneck"];
const EXPRESSIONS: ExpressionStyle[] = ["smile", "grin", "smirk", "serious"];

function presetRosterBots(
  specs: Array<[string, string, number, string, string]>,
  tier: BotTier,
  depth: number,
  blunderRate: number,
  quiescence: boolean,
  offset: number
): BotProfile[] {
  return specs.map(([id, name, rating, country, title], idx) => {
    const k = idx + offset;
    const hairStyle = HAIR_CYCLE[k % HAIR_CYCLE.length];
    const glasses: GlassesStyle =
      k % 5 === 1 ? "round" : k % 7 === 2 ? "square" : "none";
    const facialHair: FacialHair =
      hairStyle === "bob" || hairStyle === "longWavy" || hairStyle === "bun" || hairStyle === "ponytail"
        ? "none"
        : k % 4 === 0
          ? "fullBeard"
          : k % 6 === 3
            ? "goatee"
            : "none";
    const accessory: AccessoryStyle =
      k % 9 === 4 ? "cap" : k % 11 === 5 ? "beanie" : k % 13 === 7 ? "headband" : "none";
    const bg = BG_PALETTES[k % BG_PALETTES.length];
    return makeBot({
      id,
      name,
      rating,
      tier,
      country,
      title,
      tagline: `${title} (${rating}) — brings distinctive ${tier.toLowerCase()} style to the board.`,
      depth,
      blunderRate,
      quiescence,
      appearance: {
        bgFrom: bg[0],
        bgTo: bg[1],
        skin: SKINS[k % SKINS.length],
        hair: HAIR_COLORS[k % HAIR_COLORS.length],
        hairStyle,
        facialHair,
        glasses,
        outfit: OUTFITS[k % OUTFITS.length],
        shirtColor: SHIRTS[k % SHIRTS.length],
        accentColor: "#facc15",
        accessory,
        expression: EXPRESSIONS[k % EXPRESSIONS.length],
      },
    });
  });
}

// 25 Engine levels mirroring Chess.com's Engine Slider (250 -> 3200)
const ENGINE_NAMES = [
  "Level 1",
  "Level 2",
  "Level 3",
  "Level 4",
  "Level 5",
  "Level 6",
  "Level 7",
  "Level 8",
  "Level 9",
  "Level 10",
  "Level 11",
  "Level 12",
  "Level 13",
  "Level 14",
  "Level 15",
  "Expert",
  "Level 17",
  "Level 18",
  "Level 19",
  "Level 20",
  "Grandmaster",
  "Level 22",
  "Level 23",
  "Level 24",
  "Maximum",
];

const ENGINE_RATINGS = [
  250, 350, 450, 550, 700, 850, 1000, 1150, 1300, 1450, 1550, 1650, 1750, 1850,
  1925, 2000, 2100, 2200, 2320, 2440, 2600, 2750, 2900, 3050, 3200,
];

export const ENGINE_BOTS: BotProfile[] = ENGINE_NAMES.map((name, idx) => {
  const lvl = idx + 1;
  const rating = ENGINE_RATINGS[idx];
  const depth = lvl <= 5 ? 1 : lvl <= 14 ? 2 : lvl <= 21 ? 3 : 4;
  const blunderRate = Math.max(0, Number((0.62 - idx * 0.032).toFixed(2)));
  return makeBot({
    id: `engine_${lvl}`,
    name,
    rating,
    tier: "Engine",
    country: "US",
    title: `Engine Level ${lvl}`,
    tagline: `Adjustable neural-style engine difficulty (${rating}).`,
    depth,
    blunderRate,
    quiescence: lvl >= 6,
    startQuote: `Engine Level ${lvl} (${rating}) ready. Let's calculate.`,
    appearance: {
      bgFrom: "#282623",
      bgTo: "#181715",
      skin: "#d1d5db",
      hair: "#111827",
      hairStyle: "shortPart",
      outfit: "suit",
      shirtColor: "#1f2937",
      specialKind: "engine",
      engineLevel: lvl,
    },
  });
});

export const BOTS: BotProfile[] = [
  // New to Chess (5 bots)
  ...presetRosterBots(
    [
      ["martin", "Martin", 250, "BG", "Friendly Father"],
      ["elani", "Elani", 400, "GR", "Art Student"],
      ["aron", "Aron", 550, "SE", "Guitarist"],
      ["zara", "Zara", 650, "MA", "Cafe Regular"],
      ["leo", "Leo", 750, "BR", "Casual Gamer"],
    ],
    "New to Chess",
    1,
    0.5,
    false,
    0
  ),

  // Beginner (15 bots matching Chess.com!)
  ...presetRosterBots(
    [
      ["fabian", "Fabian", 400, "DE", "Casual Walker"],
      ["emir", "Emir", 700, "TR", "Coffeehouse Player"],
      ["sven", "Sven", 850, "SE", "Solid Defender"],
      ["mina", "Mina", 600, "KR", "Club Learner"],
      ["pavel", "Pavel", 720, "CZ", "Prague Hobbyist"],
      ["tariq", "Tariq", 780, "EG", "Open File Hunter"],
      ["nora", "Nora", 810, "NO", "Calm Strategist"],
      ["jonas", "Jonas", 840, "DK", "Park Player"],
      ["freya", "Freya", 870, "IS", "Nordic Tactician"],
      ["bram", "Bram", 890, "NL", "Flank Pawn Fan"],
      ["aisha", "Aisha", 910, "KE", "Rapid Challenger"],
      ["hector", "Hector", 930, "MX", "Knight Jumper"],
      ["mei", "Mei", 950, "SG", "Endgame Builder"],
      ["dario", "Dario", 970, "IT", "Bishop Pair Fan"],
      ["cleo", "Cleo", 990, "FR", "Parisian Student"],
    ],
    "Beginner",
    1,
    0.32,
    false,
    4
  ),

  // Intermediate (15 bots matching Chess.com!)
  ...presetRosterBots(
    [
      ["jade", "Jade", 1050, "CA", "Tactical Explorer"],
      ["nelson", "Nelson", 1300, "US", "Queen Attacker"],
      ["maria", "Maria", 1400, "ES", "Positional Strategist"],
      ["wendy", "Wendy", 1550, "GB", "Solid Tactician"],
      ["mateo", "Mateo", 1650, "AR", "Counterpuncher"],
      ["aziz", "Aziz", 1120, "AZ", "Attacking Youth"],
      ["elena", "Elena", 1180, "RO", "Center Controller"],
      ["kofi", "Kofi", 1240, "GH", "Pin Specialist"],
      ["yuki", "Yuki", 1290, "JP", "Calculating Mind"],
      ["lucia", "Lucia", 1350, "CL", "Endgame Grinder"],
      ["oscar", "Oscar", 1440, "AU", "Queenside Raider"],
      ["rohan", "Rohan", 1490, "IN", "Tactical Sharp"],
      ["bettina", "Bettina", 1520, "AT", "Classical Builder"],
      ["dante", "Dante", 1580, "BR", "Gambit Lover"],
      ["sonia", "Sonia", 1620, "PL", "Counterattacker"],
    ],
    "Intermediate",
    2,
    0.12,
    true,
    19
  ),

  // Advanced (15 bots)
  ...presetRosterBots(
    [
      ["antonio", "Antonio", 1900, "IT", "Candidate Master"],
      ["isabel", "Isabel", 2050, "FR", "FIDE Master"],
      ["li", "Li", 2150, "CN", "International Master"],
      ["viktor", "Viktor", 1720, "RS", "Dynamic Tactician"],
      ["camila", "Camila", 1760, "CO", "Outpost Seeker"],
      ["henrik", "Henrik", 1800, "NO", "Positional Squeeze"],
      ["sora", "Sora", 1840, "JP", "Sharp Calculator"],
      ["beatrice", "Beatrice", 1880, "CH", "Queen's Gambit Pro"],
      ["rafael", "Rafael", 1930, "ES", "Kingside Attacker"],
      ["priya", "Priya", 1960, "IN", "Endgame Precision"],
      ["nils", "Nils", 2000, "SE", "Rook Endgame Boss"],
      ["carmen", "Carmen", 2030, "AR", "Sicilian Master"],
      ["tobias", "Tobias", 2080, "DE", "Deep Preparer"],
      ["amara", "Amara", 2110, "NG", "Blitz Shark"],
      ["ivan", "Ivan", 2180, "BG", "Master Challenger"],
    ],
    "Advanced",
    3,
    0.03,
    true,
    34
  ),

  // Master (10 bots matching Chess.com!)
  ...presetRosterBots(
    [
      ["noragm", "Nora GM", 2250, "US", "Grandmaster"],
      ["kamil", "Kamil", 2300, "PL", "Grandmaster"],
      ["mei_gm", "Mei GM", 2350, "CN", "Grandmaster"],
      ["vlad", "Vlad", 2400, "UA", "Elite Tactician"],
      ["kenji", "Kenji", 2450, "JP", "Master Calculator"],
      ["talia", "Talia", 2500, "IL", "Super GM Style"],
      ["magnus_ai", "Magnus Bot", 2580, "NO", "World Champion AI"],
      ["kira", "Kira", 2620, "DE", "Endgame Prodigy"],
      ["aleks", "Aleks", 2660, "RS", "Opening Theorist"],
      ["stockfish_jr", "Komodo GM", 2720, "US", "Grandmaster Engine"],
    ],
    "Master",
    3,
    0.005,
    true,
    49
  ),

  // Adaptive (5 bots matching Chess.com!)
  ...presetRosterBots(
    [
      ["jimmy", "Jimmy", 600, "US", "Friendly Adaptive"],
      ["spark", "Coach Spark", 900, "CA", "Learning Partner"],
      ["alex", "Alex", 1200, "GB", "Club Adaptive"],
      ["riley", "Riley", 1500, "AU", "Competitive Adaptive"],
      ["mira", "Mira", 1800, "DE", "Master Adaptive"],
    ],
    "Adaptive",
    2,
    0.15,
    true,
    59
  ),

  // Athletes (6 bots)
  ...presetRosterBots(
    [
      ["ath_marcus", "Marcus", 1100, "US", "Quarterback Tactician"],
      ["ath_leandro", "Leandro", 1350, "BR", "Midfield Strategist"],
      ["ath_serena", "Sora Sprint", 1500, "JM", "Track Counterpuncher"],
      ["ath_luca", "Luca", 1680, "IT", "Court Visionary"],
      ["ath_devon", "Devon", 1420, "GB", "Heavyweight Attacker"],
      ["ath_naomi", "Naomi", 1750, "JP", "Precision Server"],
    ],
    "Athletes",
    2,
    0.1,
    true,
    64
  ),

  // Musicians (6 bots)
  ...presetRosterBots(
    [
      ["mus_elvis", "Tempo", 950, "US", "Rhythm Gambit"],
      ["mus_claire", "Claire Synth", 1250, "FR", "Harmonic Control"],
      ["mus_solo", "Soloist", 1480, "AT", "Classical Counterpoint"],
      ["mus_jaz", "Jaz", 1620, "GB", "Improviser"],
      ["mus_rio", "Rio", 1380, "BR", "Acoustic Attacker"],
      ["mus_nova", "Nova", 1820, "KR", "Polyphonic Master"],
    ],
    "Musicians",
    2,
    0.08,
    true,
    70
  ),

  // Creators (8 bots)
  ...presetRosterBots(
    [
      ["cr_hikaru", "SpeedStreamer", 2150, "US", "Bullet Blitz Pro"],
      ["cr_levy", "RookSac Bot", 1950, "US", "THE ROOK!"],
      ["cr_botez", "Botez Gambit", 1650, "CA", "Sacrificial Queen"],
      ["cr_eric", "OhNoMyQueen", 2050, "US", "Trap Specialist"],
      ["cr_anna", "Anna Coach", 1880, "AT", "Instructive Pos"],
      ["cr_agadmator", "Capablanca Fan", 1720, "HR", "Classical Host"],
      ["cr_ben", "Finegold Bot", 2100, "US", "Always Play Kb1"],
      ["cr_daniel", "SenseiBot", 2250, "US", "Endgame Lecturer"],
    ],
    "Creators",
    3,
    0.03,
    true,
    76
  ),

  // Top Players (8 bots)
  ...presetRosterBots(
    [
      ["tp_carlsen", "Carlsen Spirit", 2650, "NO", "Endgame Squeeze"],
      ["tp_fabi", "Caruana Bot", 2580, "US", "Deep Prep"],
      ["tp_gukesh", "Gukesh AI", 2560, "IN", "Sharp Calculation"],
      ["tp_ding", "Ding AI", 2520, "CN", "Solid Rock"],
      ["tp_firouzja", "Alireza AI", 2540, "FR", "Attacking Creative"],
      ["tp_nepo", "Nepo AI", 2500, "RS", "Blitz Reflexes"],
      ["tp_pragg", "Pragg AI", 2480, "IN", "Tactical Prodigy"],
      ["tp_nodirbek", "Abdusattorov AI", 2490, "UZ", "Relentless"],
    ],
    "Top Players",
    3,
    0.01,
    true,
    84
  ),

  // Personalities
  ...presetRosterBots(
    [
      ["pers_mittens", "Mittens", 2300, "US", "The Merciless Kitten"],
      ["pers_cat", "Checkers Cat", 800, "GB", "Playful Paws"],
      ["pers_professor", "Professor Oak", 1600, "GB", "Classical Scholar"],
      ["pers_pirate", "Captain Hook", 1150, "ES", "Swashbuckling Gambit"],
      ["pers_detective", "Inspector", 1750, "FR", "Endgame Sleuth"],
    ],
    "Personalities",
    2,
    0.1,
    true,
    92
  ),

  // Visualization (5 bots)
  ...presetRosterBots(
    [
      ["vis_blindfold", "Blindfold I", 1200, "NL", "Board Vision"],
      ["vis_blindfold2", "Blindfold II", 1600, "NL", "Coordinates Pro"],
      ["vis_memory", "Memory Grand", 1900, "HU", "Deep Visualization"],
      ["vis_knight", "Knight Tour", 1450, "PL", "Fork Radar"],
      ["vis_blindmaster", "Invisible GM", 2200, "IN", "Pure Calculation"],
    ],
    "Visualization",
    2,
    0.06,
    true,
    94
  ),

  // Custom User Engine (Anirudh's Pure-Java PeSTO + QSearch Engine)
  makeBot({
    id: "anirudh_chess_v1",
    name: "ANIRUDH CHESS v1",
    rating: 1467,
    tier: "Custom Engine",
    country: "IN",
    title: "Chess v1",
    tagline:
      "Your custom UCI chess engine built from scratch (Iterative Deepening, MVV-LVA, Quiescence Search & Tapered PeSTO Evaluation · 1467 CCRL Blitz Elo).",
    depth: 7,
    blunderRate: 0,
    quiescence: true,
    startQuote: "ANIRUDH CHESS v1 online (1467 Elo). Show me your best preparation!",
    appearance: {
      bgFrom: "#2c2b28",
      bgTo: "#181715",
      skin: "#ef4444",
      hair: "#1f1e1b",
      hairStyle: "quiff",
      outfit: "suit",
      shirtColor: "#991b1b",
      specialKind: "custom_v1",
    },
  }),
  makeBot({
    id: "anirudh_chess_v2",
    name: "ANIRUDH CHESS v2",
    rating: 2672,
    tier: "Custom Engine",
    country: "IN",
    title: "Chess v2",
    tagline:
      "Your v2 UCI engine: zero-allocation 64-square core, Zobrist TT, PVS, SEE, LMR, Singular Extensions, ProbCut & Tapered PeSTO (~2672 CCRL Blitz Elo).",
    depth: 18,
    blunderRate: 0,
    quiescence: true,
    startQuote: "ANIRUDH CHESS v2 ready (2672 Elo). Let's test your tactics against PVS & Singular Search!",
    appearance: {
      bgFrom: "#2c2b28",
      bgTo: "#181715",
      skin: "#f97316",
      hair: "#1f1e1b",
      hairStyle: "quiff",
      outfit: "suit",
      shirtColor: "#9a3412",
      specialKind: "custom_v2",
    },
  }),
  makeBot({
    id: "anirudh_chess_v3",
    name: "ANIRUDH CHESS v3",
    rating: 3215,
    tier: "Custom Engine",
    country: "IN",
    title: "Chess v3",
    tagline:
      "Your flagship v3 NNUE engine: 64-bit Magic Bitboards, (768->512)x2->8 SCReLU NNUE, Finny tables, ContHist & CorrHist (~3215 CCRL Blitz Elo).",
    depth: 20,
    blunderRate: 0,
    quiescence: true,
    startQuote: "ANIRUDH CHESS v3 NNUE online (3215 Elo). Grandmaster-grade SCReLU neural evaluation engaged!",
    appearance: {
      bgFrom: "#2c2b28",
      bgTo: "#181715",
      skin: "#a855f7",
      hair: "#1f1e1b",
      hairStyle: "quiff",
      outfit: "suit",
      shirtColor: "#6b21a8",
      specialKind: "custom_v3",
    },
  }),

  // Engine Slider Levels (25 levels)
  ...ENGINE_BOTS,
];

export function getBotById(id: string | null | undefined): BotProfile {
  if (id === "komodo") return ENGINE_BOTS[15]; // Expert 2000 alias
  return BOTS.find((b) => b.id === id) || BOTS[0]; // Martin default
}

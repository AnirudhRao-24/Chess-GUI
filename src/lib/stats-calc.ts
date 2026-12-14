import {
  FriendRecord,
  GameRecord,
  ratingColumnForTimeControl,
  UserRecord,
} from "@/types/models";

export type StatsModeKey =
  | "rapid"
  | "blitz"
  | "bullet"
  | "puzzles"
  | "tournaments";

export interface ColorSplitMetrics {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  drawPct: number;
  lossPct: number;
  avgAccuracy: number | null;
  avgMoves: number | null;
  bestWin: { opponent: string; rating: number; gameId: string } | null;
  terminations: {
    checkmate: number;
    resignation: number;
    timeout: number;
    draw: number;
  };
}

export interface OpeningPerfRow {
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  avgAcc: number | null;
}

export interface BrilliantHighlight {
  gameId: string;
  san: string;
  moveNumber: number;
  quality: "Brilliant" | "Great";
  opponent: string;
  opening: string;
  mode: StatsModeKey;
  date: string;
}

export interface ModeStatsPayload {
  key: "rapid" | "blitz" | "bullet" | "tournaments";
  label: string;
  rating: number | null;
  ratingDelta: number | null;
  highestRating: number | null;
  friendsRank: { rank: number; total: number } | null;
  percentile: number | null;
  gamesPlayed: number;
  gamesNeededForRating: number;
  ratingSeries: Array<{ label: string; value: number }>;
  colorSplits: {
    all: ColorSplitMetrics;
    white: ColorSplitMetrics;
    black: ColorSplitMetrics;
  };
  openings: {
    avgAccuracy: number | null;
    series: Array<{ label: string; value: number }>;
    byOpening: {
      all: OpeningPerfRow[];
      w: OpeningPerfRow[];
      b: OpeningPerfRow[];
    };
  };
  tactics: {
    avgScore: number | null;
    series: Array<{ label: string; value: number }>;
    bestMoves: number;
    greatMoves: number;
    brilliantMoves: number;
    blunders: number;
    mistakes: number;
    misses: number;
    checkmates: number;
  };
  strategy: {
    avgAccuracy: number | null;
    inaccuracies: number;
    avgMoves: number | null;
    series: Array<{ label: string; value: number }>;
  };
  endgames: {
    avgAccuracy: number | null;
    endgameGames: number;
    conversionPct: number | null;
    series: Array<{ label: string; value: number }>;
  };
  brilliantMovesList: BrilliantHighlight[];
}

export interface PuzzleAttemptRow {
  id: string;
  puzzle_id: string;
  solved: number;
  rating_before: number;
  rating_after: number;
  puzzle_rating: number;
  mode: string;
  created_at: string;
}

export interface FullUserStatsResponse {
  authenticated: boolean;
  user?: {
    id: string;
    username: string;
    display_name: string;
    avatar_color: string;
    country: string;
    created_at: string;
  };
  daysFilter: string;
  modes?: {
    rapid: ModeStatsPayload;
    blitz: ModeStatsPayload;
    bullet: ModeStatsPayload;
    tournaments: ModeStatsPayload;
  };
  puzzles?: {
    rating: number;
    delta: number;
    highestRating: number;
    globalRank: { rank: number; total: number };
    percentile: number;
    totalAttempts: number;
    correct: number;
    incorrect: number;
    accuracyPct: number | null;
    rushBest: number;
    series: Array<{ label: string; value: number }>;
    recent: PuzzleAttemptRow[];
  };
  totals?: {
    gamesPlayed: number;
    brilliantTotal: number;
    greatTotal: number;
    tournamentsJoined: number;
    friendsCount: number;
  };
}

function classifyModeFromGame(
  g: GameRecord
): "rapid" | "blitz" | "bullet" | "tournaments" {
  const col = ratingColumnForTimeControl(g.time_control || "10+0");
  if (col === "bullet_rating") return "bullet";
  if (col === "blitz_rating") return "blitz";
  return "rapid";
}

function emptyColorMetrics(): ColorSplitMetrics {
  return {
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    winPct: 0,
    drawPct: 0,
    lossPct: 0,
    avgAccuracy: null,
    avgMoves: null,
    bestWin: null,
    terminations: { checkmate: 0, resignation: 0, timeout: 0, draw: 0 },
  };
}

function computeAvg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1));
}

export function computeModeStats(params: {
  key: "rapid" | "blitz" | "bullet" | "tournaments";
  label: string;
  modeGames: GameRecord[];
  userId: string;
  currentRating: number | null;
  friendsRank: { rank: number; total: number } | null;
  percentile: number | null;
  minGamesForRating: number;
}): ModeStatsPayload {
  const {
    key,
    label,
    modeGames,
    userId,
    currentRating,
    friendsRank,
    percentile,
    minGamesForRating,
  } = params;

  const sorted = [...modeGames].sort((a, b) =>
    (a.created_at || "").localeCompare(b.created_at || "")
  );

  const ratingSeries: Array<{ label: string; value: number }> = [];
  const openingSeries: Array<{ label: string; value: number }> = [];
  const tacticsSeries: Array<{ label: string; value: number }> = [];
  const strategySeries: Array<{ label: string; value: number }> = [];
  const endgameSeries: Array<{ label: string; value: number }> = [];

  const openingAccList: number[] = [];
  const midAccList: number[] = [];
  const endAccList: number[] = [];
  const endgameWins: number[] = [];
  const tacAccList: number[] = [];

  let bestMoves = 0;
  let greatMoves = 0;
  let brilliantMoves = 0;
  let blunders = 0;
  let mistakes = 0;
  let misses = 0;
  let inaccuracies = 0;
  let checkmates = 0;
  const brilliantMovesList: BrilliantHighlight[] = [];

  const splitAcc: Record<"all" | "white" | "black", number[]> = {
    all: [],
    white: [],
    black: [],
  };
  const splitMoves: Record<"all" | "white" | "black", number[]> = {
    all: [],
    white: [],
    black: [],
  };
  const splits = {
    all: emptyColorMetrics(),
    white: emptyColorMetrics(),
    black: emptyColorMetrics(),
  };

  type OpAccum = {
    wins: number;
    draws: number;
    losses: number;
    acc: number[];
  };
  const opMap: Record<"all" | "w" | "b", Map<string, OpAccum>> = {
    all: new Map(),
    w: new Map(),
    b: new Map(),
  };

  let firstRating: number | null = null;
  let highestRating: number | null = sorted.length > 0 ? currentRating : null;

  for (const g of sorted) {
    const amWhite = g.white_user_id === userId;
    const amBlack = g.black_user_id === userId;
    if (!amWhite && !amBlack) continue;

    const myColor: "w" | "b" = amWhite ? "w" : "b";
    const splitKey = amWhite ? "white" : "black";
    const oppName = amWhite ? g.black_name : g.white_name;
    const oppRating = amWhite ? g.black_rating : g.white_rating;
    const beforeRating = amWhite ? g.white_rating : g.black_rating;
    const afterRating = amWhite
      ? (g.white_rating_after ?? g.white_rating)
      : (g.black_rating_after ?? g.black_rating);

    if (firstRating === null) firstRating = beforeRating;
    if (highestRating === null || afterRating > highestRating) {
      highestRating = afterRating;
    }
    const shortDate = (g.created_at || "").slice(0, 10);
    ratingSeries.push({ label: shortDate, value: afterRating });

    const outcome: "win" | "draw" | "loss" =
      g.result === "1/2-1/2"
        ? "draw"
        : (amWhite && g.result === "1-0") || (amBlack && g.result === "0-1")
          ? "win"
          : "loss";

    const termLower = (g.termination || "").toLowerCase();
    for (const sk of ["all", splitKey] as const) {
      const target = splits[sk];
      target.games++;
      if (outcome === "win") {
        target.wins++;
        if (
          oppRating &&
          (!target.bestWin || oppRating > target.bestWin.rating)
        ) {
          target.bestWin = {
            opponent: oppName,
            rating: oppRating,
            gameId: g.id,
          };
        }
      } else if (outcome === "draw") {
        target.draws++;
      } else {
        target.losses++;
      }

      if (termLower.includes("mate")) {
        target.terminations.checkmate++;
      } else if (termLower.includes("resign")) {
        target.terminations.resignation++;
      } else if (termLower.includes("time") || termLower.includes("flag")) {
        target.terminations.timeout++;
      } else if (outcome === "draw") {
        target.terminations.draw++;
      }

      const acc = amWhite ? g.accuracy_white : g.accuracy_black;
      if (typeof acc === "number") splitAcc[sk].push(acc);
      if (g.moves_count > 0) splitMoves[sk].push(g.moves_count);
    }

    if (outcome === "win" && termLower.includes("mate")) {
      checkmates++;
    }

    const opName = (g.opening_name || "Unclassified Opening").trim();
    const myAcc = amWhite ? g.accuracy_white : g.accuracy_black;
    for (const opBucket of ["all", myColor] as const) {
      const cur = opMap[opBucket].get(opName) || {
        wins: 0,
        draws: 0,
        losses: 0,
        acc: [],
      };
      if (outcome === "win") cur.wins++;
      else if (outcome === "draw") cur.draws++;
      else cur.losses++;
      if (typeof myAcc === "number") cur.acc.push(myAcc);
      opMap[opBucket].set(opName, cur);
    }

    const openAcc = amWhite ? g.opening_acc_white : g.opening_acc_black;
    const midAcc = amWhite ? g.middlegame_acc_white : g.middlegame_acc_black;
    const endAcc = amWhite ? g.endgame_acc_white : g.endgame_acc_black;

    if (typeof openAcc === "number") {
      openingAccList.push(openAcc);
      openingSeries.push({ label: shortDate, value: openAcc });
    } else if (typeof myAcc === "number") {
      openingAccList.push(myAcc);
      openingSeries.push({ label: shortDate, value: myAcc });
    }

    if (typeof midAcc === "number") {
      midAccList.push(midAcc);
      strategySeries.push({ label: shortDate, value: midAcc });
    }

    if (typeof endAcc === "number") {
      endAccList.push(endAcc);
      endgameSeries.push({ label: shortDate, value: endAcc });
      endgameWins.push(outcome === "win" ? 100 : outcome === "draw" ? 50 : 0);
    }

    const gBest = (amWhite ? g.best_white : g.best_black) ?? 0;
    const gGreat = (amWhite ? g.great_white : g.great_black) ?? 0;
    const gBrill = (amWhite ? g.brilliant_white : g.brilliant_black) ?? 0;
    const gInacc = (amWhite ? g.inaccuracy_white : g.inaccuracy_black) ?? 0;
    const gMist = (amWhite ? g.mistake_white : g.mistake_black) ?? 0;
    const gBlund = (amWhite ? g.blunder_white : g.blunder_black) ?? 0;
    const gMiss = (amWhite ? g.miss_white : g.miss_black) ?? 0;

    bestMoves += gBest;
    greatMoves += gGreat;
    brilliantMoves += gBrill;
    inaccuracies += gInacc;
    mistakes += gMist;
    blunders += gBlund;
    misses += gMiss;

    const totalErr = gMist + gBlund + gMiss;
    const totalGood = gBest + gGreat + gBrill;
    if (totalGood + totalErr > 0) {
      const tacPct = Number(
        ((totalGood / Math.max(1, totalGood + totalErr)) * 100).toFixed(1)
      );
      tacAccList.push(tacPct);
      tacticsSeries.push({ label: shortDate, value: tacPct });
    } else if (typeof myAcc === "number") {
      tacAccList.push(myAcc);
      tacticsSeries.push({ label: shortDate, value: myAcc });
    }

    if (g.brilliant_moves_json) {
      try {
        const parsed = JSON.parse(g.brilliant_moves_json) as Array<{
          ply: number;
          moveNumber: number;
          color: "w" | "b";
          san: string;
          quality: "Brilliant" | "Great";
        }>;
        for (const item of parsed) {
          if (item.color === myColor) {
            brilliantMovesList.push({
              gameId: g.id,
              san: item.san,
              moveNumber: item.moveNumber,
              quality: item.quality,
              opponent: oppName,
              opening: opName,
              mode: key,
              date: shortDate,
            });
          }
        }
      } catch {
        // ignore invalid json
      }
    }
  }

  for (const sk of ["all", "white", "black"] as const) {
    const t = splits[sk];
    if (t.games > 0) {
      t.winPct = Number(((t.wins / t.games) * 100).toFixed(1));
      t.drawPct = Number(((t.draws / t.games) * 100).toFixed(1));
      t.lossPct = Number(((t.losses / t.games) * 100).toFixed(1));
    }
    t.avgAccuracy = computeAvg(splitAcc[sk]);
    t.avgMoves = computeAvg(splitMoves[sk]);
  }

  const formatOpRows = (map: Map<string, OpAccum>): OpeningPerfRow[] =>
    Array.from(map.entries())
      .map(([name, val]) => {
        const total = val.wins + val.draws + val.losses;
        return {
          name,
          games: total,
          wins: val.wins,
          draws: val.draws,
          losses: val.losses,
          winPct: total > 0 ? Number(((val.wins / total) * 100).toFixed(1)) : 0,
          avgAcc: computeAvg(val.acc),
        };
      })
      .sort((a, b) => b.games - a.games);

  const gamesPlayed = splits.all.games;
  const ratingDelta =
    gamesPlayed > 0 && currentRating !== null && firstRating !== null
      ? currentRating - firstRating
      : null;

  return {
    key,
    label,
    rating: gamesPlayed > 0 ? currentRating : null,
    ratingDelta,
    highestRating: gamesPlayed > 0 ? highestRating : null,
    friendsRank,
    percentile: gamesPlayed > 0 ? percentile : null,
    gamesPlayed,
    gamesNeededForRating: Math.max(0, minGamesForRating - gamesPlayed),
    ratingSeries,
    colorSplits: splits,
    openings: {
      avgAccuracy: computeAvg(openingAccList),
      series: openingSeries,
      byOpening: {
        all: formatOpRows(opMap.all),
        w: formatOpRows(opMap.w),
        b: formatOpRows(opMap.b),
      },
    },
    tactics: {
      avgScore: computeAvg(tacAccList),
      series: tacticsSeries,
      bestMoves,
      greatMoves,
      brilliantMoves,
      blunders,
      mistakes,
      misses,
      checkmates,
    },
    strategy: {
      avgAccuracy: computeAvg(midAccList),
      inaccuracies,
      avgMoves: splits.all.avgMoves,
      series: strategySeries,
    },
    endgames: {
      avgAccuracy: computeAvg(endAccList),
      endgameGames: endAccList.length,
      conversionPct: computeAvg(endgameWins),
      series: endgameSeries,
    },
    brilliantMovesList: brilliantMovesList.reverse(),
  };
}

export function buildFullStatsResponse(params: {
  user: UserRecord;
  days: string;
  games: GameRecord[];
  friends: FriendRecord[];
  allUsersSample: UserRecord[];
  tournamentsJoined: number;
}): FullUserStatsResponse {
  const { user, days, games, friends, allUsersSample, tournamentsJoined } = params;

  const cutoffMs =
    days === "7" || days === "30" || days === "90" || days === "365"
      ? Date.now() - Number(days) * 86_400_000
      : 0;

  const filteredGames = games.filter((g) => {
    if (!cutoffMs) return true;
    const t = Date.parse(g.created_at || "");
    return Number.isFinite(t) ? t >= cutoffMs : true;
  });

  const rapidGames = filteredGames.filter((g) => classifyModeFromGame(g) === "rapid");
  const blitzGames = filteredGames.filter((g) => classifyModeFromGame(g) === "blitz");
  const bulletGames = filteredGames.filter((g) => classifyModeFromGame(g) === "bullet");

  const calcFriendRank = (
    list: Array<{ id: string; val: number }>,
    targetId: string
  ) => {
    const sorted = [...list].sort((a, b) => b.val - a.val);
    const idx = sorted.findIndex((x) => x.id === targetId);
    const rank = idx >= 0 ? idx + 1 : sorted.length;
    return { rank, total: sorted.length };
  };

  const calcGlobalPercentile = (
    field: "rapid_rating" | "blitz_rating" | "bullet_rating" | "puzzle_rating",
    myVal: number
  ) => {
    const total = Math.max(1, allUsersSample.length);
    const above = allUsersSample.filter((u) => (u[field] ?? 300) > myVal).length;
    const rank = Math.min(total, above + 1);
    const percentile =
      total > 1 ? Number((((total - rank) / total) * 100).toFixed(1)) : 100;
    return { rank, total, percentile };
  };

  const rapidFriendRank = calcFriendRank(
    [
      { id: user.id, val: user.rapid_rating },
      ...friends.map((f) => ({ id: f.id, val: f.rapid_rating })),
    ],
    user.id
  );
  const blitzFriendRank = calcFriendRank(
    [
      { id: user.id, val: user.blitz_rating },
      ...friends.map((f) => ({ id: f.id, val: f.blitz_rating })),
    ],
    user.id
  );
  const bulletFriendRank = calcFriendRank(
    [
      { id: user.id, val: user.bullet_rating },
      ...friends.map((f) => ({ id: f.id, val: f.bullet_rating })),
    ],
    user.id
  );

  const globalRapid = calcGlobalPercentile("rapid_rating", user.rapid_rating);
  const globalBlitz = calcGlobalPercentile("blitz_rating", user.blitz_rating);
  const globalBullet = calcGlobalPercentile("bullet_rating", user.bullet_rating);
  const globalPuzzle = calcGlobalPercentile("puzzle_rating", user.puzzle_rating);

  const rapidStats = computeModeStats({
    key: "rapid",
    label: "Rapid",
    modeGames: rapidGames,
    userId: user.id,
    currentRating: user.rapid_rating,
    friendsRank: rapidFriendRank,
    percentile: globalRapid.percentile,
    minGamesForRating: 5,
  });
  const blitzStats = computeModeStats({
    key: "blitz",
    label: "Blitz",
    modeGames: blitzGames,
    userId: user.id,
    currentRating: user.blitz_rating,
    friendsRank: blitzFriendRank,
    percentile: globalBlitz.percentile,
    minGamesForRating: 5,
  });
  const bulletStats = computeModeStats({
    key: "bullet",
    label: "Bullet",
    modeGames: bulletGames,
    userId: user.id,
    currentRating: user.bullet_rating,
    friendsRank: bulletFriendRank,
    percentile: globalBullet.percentile,
    minGamesForRating: 5,
  });
  const tournamentStats = computeModeStats({
    key: "tournaments",
    label: "Tournaments",
    modeGames: [],
    userId: user.id,
    currentRating: null,
    friendsRank: null,
    percentile: null,
    minGamesForRating: 5,
  });

  const brilliantTotal =
    rapidStats.tactics.brilliantMoves +
    blitzStats.tactics.brilliantMoves +
    bulletStats.tactics.brilliantMoves;
  const greatTotal =
    rapidStats.tactics.greatMoves +
    blitzStats.tactics.greatMoves +
    bulletStats.tactics.greatMoves;

  return {
    authenticated: true,
    user: {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      avatar_color: user.avatar_color,
      country: user.country,
      created_at: user.created_at,
    },
    daysFilter: days,
    modes: {
      rapid: rapidStats,
      blitz: blitzStats,
      bullet: bulletStats,
      tournaments: tournamentStats,
    },
    puzzles: {
      rating: user.puzzle_rating,
      delta: 0,
      highestRating: user.puzzle_rating,
      globalRank: { rank: globalPuzzle.rank, total: globalPuzzle.total },
      percentile: globalPuzzle.percentile,
      totalAttempts: 0,
      correct: 0,
      incorrect: 0,
      accuracyPct: null,
      rushBest: user.puzzle_rush_best,
      series: [],
      recent: [],
    },
    totals: {
      gamesPlayed: filteredGames.length,
      brilliantTotal,
      greatTotal,
      tournamentsJoined,
      friendsCount: friends.length,
    },
  };
}

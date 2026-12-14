"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, Color, PieceSymbol } from "chess.js";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookmarkPlus,
  CheckCircle2,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  FlipVertical2,
  FolderOpen,
  History,
  Lightbulb,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Star,
  X,
} from "lucide-react";
import { BoardArrow, ChessBoard, SquareBadge } from "@/components/ChessBoard";
import { PlayerBar } from "@/components/PlayerBar";
import { AnalysisNavIcon, CoachAvatar } from "@/components/ChessIcons";
import {
  AnalysisSubview,
  AnalysisToolsPanel,
  CollectionItem,
  SavedAnalysisItem,
  SetupPositionBoard,
  applySetupSquareClick,
} from "@/components/AnalysisToolsPanel";
import { useApp } from "@/components/AppProvider";
import { computeMaterialSummary } from "@/lib/chess-helpers";
import { detectOpening } from "@/lib/openings";
import { playChessSound } from "@/lib/sounds";
import { GameRecord } from "@/lib/db";
import {
  PositionEvalResult,
  RichAnalyzedMove,
  RichGameSummary,
  RichQuality,
  StockfishWasmClient,
  evalFromWhiteToWinPct,
  getCachedGameReview,
  patchGameAccuracy,
  reviewGameWithStockfish,
  saveCachedGameReview,
} from "@/lib/stockfish-review";

const QUALITY_ORDER: RichQuality[] = [
  "Brilliant",
  "Great",
  "Best",
  "Excellent",
  "Good",
  "Book",
  "Inaccuracy",
  "Mistake",
  "Miss",
  "Blunder",
];

const QUALITY_STYLES: Record<
  RichQuality,
  {
    badge: string;
    text: string;
    bg: string;
    hex: string;
    darkText?: boolean;
    phrase: string;
    showBadgeInList: boolean;
  }
> = {
  Brilliant: {
    badge: "!!",
    text: "text-[#26c2a3]",
    bg: "bg-teal-500/20",
    hex: "#1baca6",
    phrase: "is brilliant",
    showBadgeInList: true,
  },
  Great: {
    badge: "!",
    text: "text-[#5c9ce6]",
    bg: "bg-sky-500/20",
    hex: "#4b89dc",
    phrase: "is a great move",
    showBadgeInList: true,
  },
  Best: {
    badge: "★",
    text: "text-[#8fd14f]",
    bg: "bg-[#81b64c]/20",
    hex: "#81b64c",
    phrase: "is best",
    showBadgeInList: true,
  },
  Excellent: {
    badge: "✓",
    text: "text-[#4cc98d]",
    bg: "bg-emerald-500/15",
    hex: "#2e9e6b",
    phrase: "is excellent",
    showBadgeInList: true,
  },
  Good: {
    badge: "○",
    text: "text-[#d8d6d2]",
    bg: "bg-lime-500/10",
    hex: "#8ea87f",
    darkText: true,
    phrase: "is good",
    showBadgeInList: false,
  },
  Book: {
    badge: "📖",
    text: "text-[#d4b37f]",
    bg: "bg-amber-500/15",
    hex: "#a88b5a",
    phrase: "is a book move",
    showBadgeInList: true,
  },
  Inaccuracy: {
    badge: "?!",
    text: "text-[#f7c631]",
    bg: "bg-yellow-500/20",
    hex: "#f7c631",
    darkText: true,
    phrase: "is an inaccuracy",
    showBadgeInList: true,
  },
  Mistake: {
    badge: "?",
    text: "text-[#f59c2d]",
    bg: "bg-orange-500/20",
    hex: "#e58f2a",
    phrase: "is a mistake",
    showBadgeInList: true,
  },
  Miss: {
    badge: "✕",
    text: "text-[#ff8578]",
    bg: "bg-rose-500/20",
    hex: "#ff7769",
    phrase: "is a miss",
    showBadgeInList: true,
  },
  Blunder: {
    badge: "??",
    text: "text-[#fa412d]",
    bg: "bg-red-500/25",
    hex: "#ca3431",
    phrase: "is a blunder",
    showBadgeInList: true,
  },
};

function formatFigurineSan(san: string): string {
  return san
    .replace(/^K/, "♚")
    .replace(/^Q/, "♛")
    .replace(/^R/, "♜")
    .replace(/^B/, "♝")
    .replace(/^N/, "♞");
}

const REVIEW_DEPTH = 16;

function explainAnalyzedMove(m: RichAnalyzedMove): string {
  const best = formatFigurineSan(m.bestMoveSan);

  if (m.quality === "Book") {
    return "This is a standard opening move that develops normally.";
  }
  if (m.quality === "Brilliant") {
    return "This sacrifice creates strong tactical pressure and gives you the advantage.";
  }
  if (m.quality === "Great" || m.quality === "Best") {
    return "This is the strongest move here, keeping your pieces active and safe.";
  }
  if (m.quality === "Excellent" || m.quality === "Good") {
    return m.bestMoveSan && m.bestMoveSan !== m.san
      ? `This is solid, though ${best} was slightly stronger.`
      : "This keeps a solid position.";
  }
  if (m.quality === "Inaccuracy") {
    return `This loses a slight edge. ${best} keeps better control of the board.`;
  }
  if (m.quality === "Mistake" || m.quality === "Miss") {
    return `This misses a stronger option. ${best} was much better here.`;
  }
  return `This gives away a big advantage. Playing ${best} kept your position safe.`;
}

const OPERA_GAME_PGN =
  "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0";

function formatEvalText(evalCp: number, mateIn?: number): string {
  if (typeof mateIn === "number") {
    return `${mateIn > 0 ? "+" : "-"}M${Math.abs(mateIn)}`;
  }
  const pawns = evalCp / 100;
  if (Math.abs(pawns) < 0.05) return "0.0";
  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(1)}`;
}

function evalBarWhitePercent(evalCp: number, mateIn?: number): number {
  if (typeof mateIn === "number") {
    return mateIn > 0 ? 100 : 0;
  }
  const clamped = Math.max(-1000, Math.min(1000, evalCp));
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
  return Math.max(4, Math.min(96, pct));
}

function phaseBadgeTone(badge: string): string {
  switch (badge) {
    case "Great":
      return "bg-[#5c8bb0]/25 text-sky-300 border-sky-400/30";
    case "Best":
      return "bg-[#81b64c]/25 text-[#9fd95b] border-[#81b64c]/40";
    case "Good":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-400/25";
    case "Inaccuracy":
      return "bg-yellow-500/20 text-yellow-300 border-yellow-400/30";
    case "Mistake":
      return "bg-orange-500/20 text-orange-300 border-orange-400/30";
    default:
      return "bg-white/5 text-white/40 border-white/10";
  }
}

interface TimelineNode {
  fen: string;
  san?: string;
  from?: string;
  to?: string;
}

function buildTimeline(rawPgnOrFen: string): {
  positions: TimelineNode[];
  pgn: string;
  whiteName?: string;
  blackName?: string;
  whiteRating?: number | null;
  blackRating?: number | null;
} | null {
  const trimmed = rawPgnOrFen.trim();
  const chess = new Chess();

  if (trimmed.split(" ").length >= 4 && trimmed.includes("/") && !trimmed.includes("1.")) {
    try {
      chess.load(trimmed);
      return { positions: [{ fen: chess.fen() }], pgn: trimmed };
    } catch {
      // fall through to PGN loader
    }
  }

  try {
    chess.loadPgn(trimmed || "*");
    const headers = chess.getHeaders();
    const parseElo = (val?: string) => {
      if (!val) return null;
      const n = Number.parseInt(val, 10);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    const verbose = chess.history({ verbose: true });
    const startFenHeader = headers.FEN?.trim();
    const replay = startFenHeader ? new Chess(startFenHeader) : new Chess();
    const list: TimelineNode[] = [{ fen: replay.fen() }];
    for (const m of verbose) {
      replay.move(m);
      list.push({ fen: replay.fen(), san: m.san, from: m.from, to: m.to });
    }
    return {
      positions: list,
      pgn: chess.pgn() || trimmed,
      whiteName: headers.White && headers.White !== "?" ? headers.White : undefined,
      blackName: headers.Black && headers.Black !== "?" ? headers.Black : undefined,
      whiteRating: parseElo(headers.WhiteElo),
      blackRating: parseElo(headers.BlackElo),
    };
  } catch {
    return null;
  }
}

function AnalysisInner() {
  const searchParams = useSearchParams();
  const gameIdParam = searchParams.get("gameId");
  const fenParam = searchParams.get("fen");
  const viewParam = searchParams.get("view");
  const { soundEnabled } = useApp();

  const [inToolsHub, setInToolsHub] = useState<boolean>(() => {
    if (gameIdParam || fenParam) return false;
    if (viewParam === "explore") return false;
    return true;
  });
  const [toolsSubview, setToolsSubview] = useState<AnalysisSubview>(() => {
    if (
      viewParam === "setup" ||
      viewParam === "collections" ||
      viewParam === "search" ||
      viewParam === "saved" ||
      viewParam === "classroom"
    ) {
      return viewParam;
    }
    return "hub";
  });

  const [panelTab, setPanelTab] = useState<"analysis" | "review" | "games" | "explore">(
    viewParam === "explore" ? "explore" : "analysis"
  );

  // Sync URL navigation when user clicks sidebar sublinks cleanly
  const urlSyncKey = `${gameIdParam || ""}|${fenParam || ""}|${viewParam || ""}`;
  const [prevUrlKey, setPrevUrlKey] = useState(urlSyncKey);
  if (urlSyncKey !== prevUrlKey) {
    setPrevUrlKey(urlSyncKey);
    if (gameIdParam || fenParam) {
      setInToolsHub(false);
    } else if (viewParam === "explore") {
      setInToolsHub(false);
      setPanelTab("explore");
    } else if (
      viewParam === "setup" ||
      viewParam === "collections" ||
      viewParam === "search" ||
      viewParam === "saved" ||
      viewParam === "classroom"
    ) {
      setInToolsHub(true);
      setToolsSubview(viewParam);
    } else {
      setInToolsHub(true);
      setToolsSubview("hub");
    }
  }

  const [setupFen, setSetupFen] = useState(
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
  );
  const [setupOrientation, setSetupOrientation] = useState<Color>("w");
  const [setupBrush, setSetupBrush] = useState<{ type: PieceSymbol; color: Color } | "erase" | null>({
    type: "p",
    color: "w",
  });
  const [savedAnalyses, setSavedAnalyses] = useState<SavedAnalysisItem[]>([]);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [recentGames, setRecentGames] = useState<GameRecord[]>([]);
  const [gamesLoaded, setGamesLoaded] = useState(false);

  const [whiteName, setWhiteName] = useState("White");
  const [blackName, setBlackName] = useState("Black");
  const [whiteRating, setWhiteRating] = useState<number | null>(null);
  const [blackRating, setBlackRating] = useState<number | null>(null);

  const startFenRef = useMemo(() => new Chess().fen(), []);
  const [pgnText, setPgnText] = useState("*");
  const [positions, setPositions] = useState<TimelineNode[]>([{ fen: startFenRef }]);
  const [ply, setPly] = useState(0);
  const [orientation, setOrientation] = useState<Color>("w");

  const stockfishRef = useRef<StockfishWasmClient | null>(null);
  const reviewCancelledRef = useRef(false);
  const [engineStatus, setEngineStatus] = useState<"ready" | "error">("ready");

  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [analysis, setAnalysis] = useState<RichGameSummary | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [liveEval, setLiveEval] = useState<PositionEvalResult | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  // Interactive "Retry Mistake" state
  const [retryMove, setRetryMove] = useState<RichAnalyzedMove | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<{
    status: "prompt" | "correct" | "good" | "wrong";
    message: string;
    attemptSan?: string;
    attemptFen?: string;
    attemptFrom?: string;
    attemptTo?: string;
  } | null>(null);

  // Interactive "Follow-Up" PV line preview state
  const [followUpMove, setFollowUpMove] = useState<RichAnalyzedMove | null>(null);
  const [followUpStep, setFollowUpStep] = useState(0);

  // Interactive "Best" move replacement preview & "Explain" drawer
  const [showBestMove, setShowBestMove] = useState(false);
  const [showExplain, setShowExplain] = useState(false);
  const [showReviewReport, setShowReviewReport] = useState(false);
  const [showAllClasses, setShowAllClasses] = useState(false);

  const clearInteractiveModes = useCallback(() => {
    setAutoPlaying(false);
    setRetryMove(null);
    setRetryFeedback(null);
    setFollowUpMove(null);
    setFollowUpStep(0);
    setShowBestMove(false);
    setShowExplain(false);
  }, []);

  const [loadedGameId, setLoadedGameId] = useState<number | null>(null);
  const autoReviewedGameRef = useRef<string | null>(null);

  const loadPgnIntoTimeline = useCallback(
    (rawPgnOrFen: string, jumpToEnd = true) => {
      const built = buildTimeline(rawPgnOrFen);
      if (!built) return null;
      clearInteractiveModes();
      setShowReviewReport(false);
      setPositions(built.positions);
      setPly(jumpToEnd ? built.positions.length - 1 : 0);
      setAnalysis(null);
      setReviewError(null);
      setPgnText(built.pgn);
      return built;
    },
    [clearInteractiveModes]
  );

  // Initialize analyzer client once
  useEffect(() => {
    const client = new StockfishWasmClient();
    stockfishRef.current = client;
    return () => {
      reviewCancelledRef.current = true;
      client.terminate();
      stockfishRef.current = null;
    };
  }, []);

  // Load Saved Analyses & Collections from localStorage safely
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      try {
        const rawSaved = window.localStorage.getItem("chessclone_saved_analyses");
        if (rawSaved) setSavedAnalyses(JSON.parse(rawSaved) as SavedAnalysisItem[]);
        const rawCols = window.localStorage.getItem("chessclone_collections");
        if (rawCols) setCollections(JSON.parse(rawCols) as CollectionItem[]);
      } catch {
        // ignore storage errors
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Load FEN query param into timeline if opened from another page
  useEffect(() => {
    if (!fenParam) return;
    const raf = window.requestAnimationFrame(() => {
      loadPgnIntoTimeline(fenParam, false);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [fenParam, loadPgnIntoTimeline]);

  // Load real saved games from database (no fake fallback)
  useEffect(() => {
    fetch("/api/games?limit=25", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { games?: GameRecord[] }) => {
        setRecentGames(Array.isArray(data.games) ? data.games : []);
      })
      .catch(() => {
        setRecentGames([]);
      })
      .finally(() => setGamesLoaded(true));
  }, []);

  const executeGameReview = useCallback(
    async (
      sansInput: string[],
      meta?: {
        gameId?: number | null;
        whiteRating?: number | null;
        blackRating?: number | null;
        depthOverride?: number;
      }
    ) => {
      if (!stockfishRef.current || sansInput.length === 0) return;
      clearInteractiveModes();
      setReviewError(null);
      reviewCancelledRef.current = false;
      setAnalyzing(true);
      setProgress({ current: 0, total: sansInput.length });

      try {
        const summary = await reviewGameWithStockfish(stockfishRef.current, sansInput, {
          depth: meta?.depthOverride ?? REVIEW_DEPTH,
          whiteRating: meta?.whiteRating ?? whiteRating,
          blackRating: meta?.blackRating ?? blackRating,
          onProgress: (done, total) => setProgress({ current: done, total }),
          isCancelled: () => reviewCancelledRef.current,
        });
        if (!reviewCancelledRef.current) {
          saveCachedGameReview(summary, meta?.gameId ?? loadedGameId, sansInput);
          const gid = meta?.gameId ?? loadedGameId;
          if (gid) void patchGameAccuracy(gid, summary);
          setAnalysis(summary);
          setPanelTab("review");
          if (summary.moves.length > 0) {
            setPly((prev) => (prev === 0 ? 1 : prev));
          }
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setReviewError("Unable to complete review right now. Please try again.");
        }
      } finally {
        setAnalyzing(false);
        setProgress(null);
      }
    },
    [blackRating, clearInteractiveModes, loadedGameId, whiteRating]
  );

  // Load specific game when navigated from history or completed game "?gameId="
  // and automatically review every completed full game once opened
  useEffect(() => {
    if (!gameIdParam) return;
    fetch(`/api/games/${encodeURIComponent(gameIdParam)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { game?: GameRecord } | null) => {
        const game = data?.game;
        if (!game) return;
        setLoadedGameId(game.id);
        setWhiteName(game.white_name);
        setBlackName(game.black_name);
        setWhiteRating(game.white_rating);
        setBlackRating(game.black_rating);
        const built = loadPgnIntoTimeline(game.pgn, true);
        if (!built) return;
        const sans = built.positions
          .slice(1)
          .map((p) => p.san)
          .filter((s): s is string => Boolean(s));
        if (sans.length < 2) return;

        const cached = getCachedGameReview(game.id, sans);
        if (cached) {
          setAnalysis(cached);
          setPanelTab("review");
          return;
        }
        if (autoReviewedGameRef.current !== gameIdParam) {
          autoReviewedGameRef.current = gameIdParam;
          void executeGameReview(sans, {
            gameId: game.id,
            whiteRating: game.white_rating,
            blackRating: game.black_rating,
          });
        }
      })
      .catch(() => {});
  }, [executeGameReview, gameIdParam, loadPgnIntoTimeline]);

  // Compute follow-up position sequence if Follow-Up mode is active
  const followUpTimeline = useMemo(() => {
    if (!followUpMove) return [];
    const list: TimelineNode[] = [{ fen: followUpMove.fenBefore }];
    const replay = new Chess();
    try {
      replay.load(followUpMove.fenBefore);
      for (const uci of followUpMove.pvUcis.slice(0, 6)) {
        if (uci.length < 4) break;
        const m = replay.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (!m) break;
        list.push({ fen: replay.fen(), san: m.san, from: m.from, to: m.to });
      }
    } catch {
      // ignore invalid pv
    }
    return list;
  }, [followUpMove]);

  const currentPos = useMemo(() => {
    if (retryMove && retryFeedback) {
      if (retryFeedback.attemptFen) {
        return {
          fen: retryFeedback.attemptFen,
          san: retryFeedback.attemptSan,
          from: retryFeedback.attemptFrom,
          to: retryFeedback.attemptTo,
        };
      }
      return { fen: retryMove.fenBefore };
    }
    if (followUpMove && followUpTimeline.length > 0) {
      return followUpTimeline[Math.min(followUpStep, followUpTimeline.length - 1)];
    }
    return positions[ply] || { fen: startFenRef };
  }, [
    followUpMove,
    followUpStep,
    followUpTimeline,
    ply,
    positions,
    retryFeedback,
    retryMove,
    startFenRef,
  ]);

  // Auto-replay playback timer
  useEffect(() => {
    if (!autoPlaying) return;
    const timer = window.setInterval(() => {
      setPly((prev) => {
        if (prev >= positions.length - 1) {
          setAutoPlaying(false);
          return prev;
        }
        playChessSound("move", soundEnabled);
        return prev + 1;
      });
    }, 950);
    return () => window.clearInterval(timer);
  }, [autoPlaying, positions.length, soundEnabled]);

  // Live position evaluation follows displayedPos (after Best move preview) below

  // Keyboard arrow navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (followUpMove) {
        if (e.key === "ArrowLeft") setFollowUpStep((s) => Math.max(0, s - 1));
        else if (e.key === "ArrowRight")
          setFollowUpStep((s) => Math.min(followUpTimeline.length - 1, s + 1));
        else if (e.key === "Escape") clearInteractiveModes();
        return;
      }
      if (retryMove && e.key === "Escape") {
        clearInteractiveModes();
        return;
      }
      if (e.key === "ArrowLeft") {
        clearInteractiveModes();
        setPly((p) => Math.max(0, p - 1));
      } else if (e.key === "ArrowRight") {
        clearInteractiveModes();
        setPly((p) => Math.min(positions.length - 1, p + 1));
      } else if (e.key === "Home") {
        clearInteractiveModes();
        setPly(0);
      } else if (e.key === "End") {
        clearInteractiveModes();
        setPly(Math.max(0, positions.length - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearInteractiveModes, followUpMove, followUpTimeline.length, positions.length, retryMove]);

  const sansUpToPly = useMemo(
    () =>
      positions
        .slice(1, ply + 1)
        .map((p) => p.san)
        .filter((s): s is string => Boolean(s)),
    [positions, ply]
  );

  const opening = useMemo(() => detectOpening(sansUpToPly), [sansUpToPly]);

  const currentAnalyzedMove: RichAnalyzedMove | null =
    analysis && ply > 0 ? analysis.moves[ply - 1] ?? null : null;

  const bestMoveNode = useMemo<TimelineNode | null>(() => {
    if (!showBestMove || !currentAnalyzedMove) return null;
    try {
      const replay = new Chess(currentAnalyzedMove.fenBefore);
      const uci = currentAnalyzedMove.bestMoveUci;
      const mv =
        uci && uci.length >= 4
          ? replay.move({
              from: uci.slice(0, 2),
              to: uci.slice(2, 4),
              promotion: uci.length > 4 ? uci[4] : undefined,
            })
          : replay.move(currentAnalyzedMove.bestMoveSan);
      if (!mv) return null;
      return {
        fen: replay.fen(),
        san: mv.san,
        from: mv.from,
        to: mv.to,
      };
    } catch {
      return null;
    }
  }, [currentAnalyzedMove, showBestMove]);

  const displayedPos = bestMoveNode ?? currentPos;

  // Live position evaluation when stepping through the board, previewing Best, or inspecting a FEN
  useEffect(() => {
    if (!engineEnabled || !stockfishRef.current || analyzing) return;
    let active = true;
    const fenToEval = displayedPos.fen;
    const targetDepth = REVIEW_DEPTH;
    stockfishRef.current
      .evaluatePosition(fenToEval, targetDepth, { multiPv: 1 })
      .then((res) => {
        if (active) {
          setEngineStatus("ready");
          setLiveEval(res);
        }
      })
      .catch((err) => {
        if (active && (err as Error)?.name !== "AbortError") {
          setEngineStatus("error");
        }
      });
    return () => {
      active = false;
    };
  }, [analyzing, displayedPos.fen, engineEnabled]);

  // Live position evaluation when stepping through the board or inspecting a FEN
  // (recomputed for displayedPos so previewing Best evaluates the best move line)
  const displayedMaterial = useMemo(
    () => computeMaterialSummary(displayedPos.fen),
    [displayedPos.fen]
  );

  const squareBadge: SquareBadge | null = useMemo(() => {
    if (retryMove) return null;
    if (followUpMove && followUpStep > 0) {
      const node = followUpTimeline[followUpStep];
      if (node?.to) {
        return {
          square: node.to,
          label: "★",
          bg: "#81b64c",
          textColor: "#fff",
        };
      }
      return null;
    }
    if (bestMoveNode?.to) {
      return {
        square: bestMoveNode.to,
        label: "★",
        bg: "#81b64c",
        textColor: "#fff",
      };
    }
    if (!currentAnalyzedMove) return null;
    const style = QUALITY_STYLES[currentAnalyzedMove.quality];
    return {
      square: currentAnalyzedMove.to,
      label: style.badge,
      bg: style.hex,
      textColor: style.darkText ? "#111" : "#fff",
    };
  }, [bestMoveNode, currentAnalyzedMove, followUpMove, followUpStep, followUpTimeline, retryMove]);

  const arrows: BoardArrow[] = useMemo(() => {
    if (retryMove) {
      if (retryFeedback?.status === "correct" && retryMove.bestMoveFrom && retryMove.bestMoveTo) {
        return [
          {
            from: retryMove.bestMoveFrom,
            to: retryMove.bestMoveTo,
            color: "rgba(129, 182, 76, 0.92)",
          },
        ];
      }
      return [];
    }
    if (followUpMove) {
      const nextNode = followUpTimeline[followUpStep + 1];
      if (nextNode?.from && nextNode?.to) {
        return [{ from: nextNode.from, to: nextNode.to, color: "rgba(92, 139, 176, 0.92)" }];
      }
      return [];
    }
    if (bestMoveNode?.from && bestMoveNode?.to) {
      return [
        {
          from: bestMoveNode.from,
          to: bestMoveNode.to,
          color: "rgba(129, 182, 76, 0.95)",
        },
      ];
    }
    if (analysis) {
      if (
        currentAnalyzedMove &&
        currentAnalyzedMove.bestMoveSan !== currentAnalyzedMove.san &&
        currentAnalyzedMove.bestMoveFrom &&
        currentAnalyzedMove.bestMoveTo
      ) {
        return [
          {
            from: currentAnalyzedMove.bestMoveFrom,
            to: currentAnalyzedMove.bestMoveTo,
            color: "rgba(129, 182, 76, 0.92)",
          },
        ];
      }
      return [];
    }
    // Do not draw an opening arrow on the default starting board before a move is played
    const hasPlayedOrCustomPosition = ply > 0 || positions[0]?.fen !== startFenRef;
    if (
      hasPlayedOrCustomPosition &&
      engineEnabled &&
      liveEval &&
      liveEval.bestFrom &&
      liveEval.bestTo
    ) {
      return [
        {
          from: liveEval.bestFrom,
          to: liveEval.bestTo,
          color: "rgba(129, 182, 76, 0.92)",
        },
      ];
    }
    return [];
  }, [
    analysis,
    bestMoveNode,
    currentAnalyzedMove,
    engineEnabled,
    followUpMove,
    followUpStep,
    followUpTimeline,
    liveEval,
    ply,
    positions,
    retryFeedback?.status,
    retryMove,
    startFenRef,
  ]);

  const currentEvalCp = bestMoveNode
    ? liveEval?.fen === bestMoveNode.fen
      ? liveEval.evalCp
      : currentAnalyzedMove?.evalCpBefore ?? 20
    : !retryMove && !followUpMove && currentAnalyzedMove
      ? currentAnalyzedMove.evalCpAfter
      : liveEval?.evalCp ?? 20;
  const currentMateIn = bestMoveNode
    ? liveEval?.fen === bestMoveNode.fen
      ? liveEval.mateIn
      : undefined
    : !retryMove && !followUpMove && currentAnalyzedMove
      ? currentAnalyzedMove.mateInAfter
      : liveEval?.mateIn;
  const whitePct = evalBarWhitePercent(currentEvalCp, currentMateIn);

  const runGameReview = async (depthOverride?: number) => {
    if (positions.length <= 1 || analyzing) return;
    const sans = positions
      .slice(1)
      .map((p) => p.san)
      .filter((s): s is string => Boolean(s));
    await executeGameReview(sans, { depthOverride });
  };

  const toggleAutoPlay = () => {
    if (positions.length <= 1) return;
    if (autoPlaying) {
      setAutoPlaying(false);
      return;
    }
    clearInteractiveModes();
    if (ply >= positions.length - 1) {
      setPly(0);
    }
    setAutoPlaying(true);
  };

  const cancelGameReview = () => {
    reviewCancelledRef.current = true;
    stockfishRef.current?.stopSearch();
    setAnalyzing(false);
    setProgress(null);
  };

  const startRetryMode = (target: RichAnalyzedMove) => {
    setAutoPlaying(false);
    setShowBestMove(false);
    setFollowUpMove(null);
    setFollowUpStep(0);
    setPly(target.ply);
    setRetryMove(target);
    setRetryFeedback({
      status: "prompt",
      message: `${target.color === "w" ? "White" : "Black"} played ${target.san} (${target.quality}). Find a better move on the board!`,
    });
  };

  const startFollowUpMode = (target: RichAnalyzedMove) => {
    setAutoPlaying(false);
    setShowBestMove(false);
    setRetryMove(null);
    setRetryFeedback(null);
    setFollowUpMove(target);
    setFollowUpStep(1);
  };

  const toggleBestMovePreview = () => {
    if (!currentAnalyzedMove) return;
    setAutoPlaying(false);
    setRetryMove(null);
    setRetryFeedback(null);
    setFollowUpMove(null);
    setFollowUpStep(0);
    playChessSound("move", soundEnabled);
    setShowBestMove((prev) => !prev);
  };

  const stepNextMove = () => {
    clearInteractiveModes();
    setPly((p) => Math.min(positions.length - 1, p + 1));
  };

  const handleBoardMove = (from: string, to: string, promotion?: PieceSymbol) => {
    // Interactive Retry Mode verification via live Stockfish 19 WASM
    if (retryMove) {
      const chess = new Chess(retryMove.fenBefore);
      try {
        const m = chess.move({ from, to, promotion: promotion || "q" });
        if (!m) return false;
        const playedUci = `${m.from}${m.to}${m.promotion ?? ""}`;
        const afterFen = chess.fen();
        playChessSound(m.captured ? "capture" : "move", soundEnabled);

        if (playedUci === retryMove.bestMoveUci || m.san === retryMove.bestMoveSan) {
          setRetryFeedback({
            status: "correct",
            message: `Spot on! ${m.san} is the best move in the position.`,
            attemptSan: m.san,
            attemptFen: afterFen,
            attemptFrom: m.from,
            attemptTo: m.to,
          });
          return true;
        }

        // Check evaluation of alternative retry move
        setRetryFeedback({
          status: "good",
          message: `Checking ${m.san}...`,
          attemptSan: m.san,
          attemptFen: afterFen,
          attemptFrom: m.from,
          attemptTo: m.to,
        });

        stockfishRef.current
          ?.evaluatePosition(afterFen, Math.min(REVIEW_DEPTH, 12), { multiPv: 1 })
          .then((res) => {
            const bestWin = evalFromWhiteToWinPct(
              retryMove.evalCpBefore,
              retryMove.color
            );
            const attemptWin = evalFromWhiteToWinPct(res.evalCp, retryMove.color, res.mateIn);
            const winLoss = bestWin - attemptWin;

            if (winLoss <= 3.5) {
              setRetryFeedback({
                status: "good",
                message: `Strong find! ${m.san} works well (engine top choice was ${retryMove.bestMoveSan}).`,
                attemptSan: m.san,
                attemptFen: afterFen,
                attemptFrom: m.from,
                attemptTo: m.to,
              });
            } else {
              setRetryFeedback({
                status: "wrong",
                message: `Not quite — ${m.san} loses momentum. Try another move or reveal the solution!`,
                attemptSan: m.san,
                attemptFen: retryMove.fenBefore,
              });
            }
          })
          .catch(() => {});

        return true;
      } catch {
        return false;
      }
    }

    // Standard exploration mode
    clearInteractiveModes();
    if (inToolsHub) setInToolsHub(false);
    const chess = new Chess(currentPos.fen);
    try {
      const m = chess.move({ from, to, promotion: promotion || "q" });
      if (!m) return false;

      const truncated = positions.slice(0, ply + 1);
      const updated = [
        ...truncated,
        { fen: chess.fen(), san: m.san, from: m.from, to: m.to },
      ];
      setPositions(updated);
      setPly(updated.length - 1);
      setAnalysis(null);
      if (!engineEnabled) setEngineEnabled(true);
      const replay = new Chess(updated[0]?.fen);
      for (let i = 1; i < updated.length; i++) {
        if (updated[i].san) replay.move(updated[i].san!);
      }
      setPgnText(replay.pgn());
      playChessSound(m.captured ? "capture" : "move", soundEnabled);
      return true;
    } catch {
      return false;
    }
  };

  const jumpToKeyMoment = (direction: 1 | -1) => {
    if (!analysis) return;
    const keyQualities = new Set<RichQuality>([
      "Brilliant",
      "Great",
      "Inaccuracy",
      "Mistake",
      "Miss",
      "Blunder",
    ]);
    const list = analysis.moves.filter((m) => keyQualities.has(m.quality));
    if (list.length === 0) return;
    clearInteractiveModes();
    if (direction === 1) {
      const next = list.find((m) => m.ply > ply) ?? list[0];
      setPly(next.ply);
    } else {
      const prev = [...list].reverse().find((m) => m.ply < ply) ?? list[list.length - 1];
      setPly(prev.ply);
    }
  };

  const legalMovesForExplore = useMemo(() => {
    try {
      return new Chess(currentPos.fen).moves().slice(0, 12);
    } catch {
      return [];
    }
  }, [currentPos.fen]);

  const topIsBlack = orientation === "w";

  const renderCoachReviewBox = () => {
    if (!analysis || retryMove) return null;
    if (!currentAnalyzedMove) {
      return (
        <div className="flex items-start gap-3">
          <CoachAvatar className="w-12 h-12 shrink-0 mt-0.5" />
          <div className="relative flex-1 bg-white text-[#262421] rounded-lg px-3.5 py-2.5 shadow flex items-center justify-between gap-2">
            <span className="w-2.5 h-2.5 bg-white rotate-45 absolute -left-1 top-4" />
            <div className="text-[13px] leading-snug">
              <p className="font-bold">Game Review ready</p>
              <p className="text-xs text-[#55524d]">Click Next to start reviewing moves.</p>
            </div>
            <button
              type="button"
              onClick={stepNextMove}
              disabled={ply >= positions.length - 1}
              className="px-3 py-1.5 rounded-lg bg-[#383531] hover:bg-[#46423d] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-40"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>Next</span>
            </button>
          </div>
        </div>
      );
    }

    const qStyle = QUALITY_STYLES[currentAnalyzedMove.quality];
    const isWhiteAhead = currentEvalCp >= 0;

    return (
      <div className="space-y-2.5">
        {/* Coach Portrait + White Speech Bubble */}
        <div className="flex items-start gap-3">
          <CoachAvatar className="w-14 h-14 shrink-0" />
          <div className="relative flex-1 bg-white text-[#262421] rounded-lg px-3.5 py-2.5 shadow min-w-0">
            <span className="w-2.5 h-2.5 bg-white rotate-45 absolute -left-1 top-5" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-black shrink-0"
                  style={{
                    backgroundColor: showBestMove ? "#81b64c" : qStyle.hex,
                    color: showBestMove ? "#fff" : qStyle.darkText ? "#111" : "#fff",
                  }}
                >
                  {showBestMove ? "★" : qStyle.badge}
                </span>
                <span className="text-[13px] font-bold text-[#262421] truncate">
                  {showBestMove
                    ? `${formatFigurineSan(currentAnalyzedMove.bestMoveSan)} is best`
                    : `${formatFigurineSan(currentAnalyzedMove.san)} ${qStyle.phrase}`}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-mono font-extrabold text-[11px] shrink-0 ${
                  isWhiteAhead
                    ? "bg-[#e6e5e3] text-[#262421]"
                    : "bg-[#262421] text-white"
                }`}
              >
                {formatEvalText(currentEvalCp, currentMateIn)}
              </span>
            </div>

            {showExplain && (
              <div className="mt-2 pt-2 border-t border-black/10 space-y-1.5">
                <p className="text-[12px] text-[#3a3733] leading-snug">
                  {showBestMove
                    ? `Playing ${formatFigurineSan(currentAnalyzedMove.bestMoveSan)} instead of ${formatFigurineSan(currentAnalyzedMove.san)} keeps the best position.`
                    : explainAnalyzedMove(currentAnalyzedMove)}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {currentAnalyzedMove.bestMoveSan !== currentAnalyzedMove.san && !showBestMove && (
                    <span className="font-bold text-[#2f6f1e]">
                      Best: {formatFigurineSan(currentAnalyzedMove.bestMoveSan)}
                    </span>
                  )}
                  {(currentAnalyzedMove.quality === "Inaccuracy" ||
                    currentAnalyzedMove.quality === "Mistake" ||
                    currentAnalyzedMove.quality === "Miss" ||
                    currentAnalyzedMove.quality === "Blunder") && (
                    <button
                      type="button"
                      onClick={() => startRetryMode(currentAnalyzedMove)}
                      className="font-bold text-[#262421] underline hover:opacity-75"
                    >
                      Try again
                    </button>
                  )}
                  {currentAnalyzedMove.pvSans.length > 0 && (
                    <button
                      type="button"
                      onClick={() => startFollowUpMode(currentAnalyzedMove)}
                      className="font-bold text-[#2693d9] underline hover:opacity-75"
                    >
                      Show line
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3 Clean Action Buttons: Explain | Best | Next */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setShowExplain((v) => !v)}
            className={`py-2 px-2.5 rounded-lg text-[13px] font-bold flex items-center justify-center gap-1.5 transition ${
              showExplain
                ? "bg-[#4a4640] text-white ring-1 ring-white/25"
                : "bg-[#383531] hover:bg-[#44403b] text-white/90"
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5 text-[#f4d27a]" />
            <span>Explain</span>
          </button>
          <button
            type="button"
            onClick={toggleBestMovePreview}
            disabled={!currentAnalyzedMove.bestMoveUci}
            className={`py-2 px-2.5 rounded-lg text-[13px] font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-40 ${
              showBestMove
                ? "bg-[#81b64c] text-white"
                : "bg-[#383531] hover:bg-[#44403b] text-white/90"
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-[#81b64c] text-white inline-flex items-center justify-center text-[9px] shrink-0">
              <Star className="w-2.5 h-2.5 fill-current" />
            </span>
            <span>Best</span>
          </button>
          <button
            type="button"
            onClick={stepNextMove}
            disabled={ply >= positions.length - 1}
            className="py-2 px-2.5 rounded-lg text-[13px] font-bold flex items-center justify-center gap-1.5 transition bg-[#383531] hover:bg-[#44403b] text-white/90 disabled:opacity-40"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>Next</span>
          </button>
        </div>
      </div>
    );
  };

  const renderMoveListRows = (prefix: string) =>
    Array.from({ length: Math.ceil((positions.length - 1) / 2) }, (_, pairIdx) => {
      const wPly = pairIdx * 2 + 1;
      const bPly = pairIdx * 2 + 2;
      const wPos = positions[wPly];
      const bPos = positions[bPly];
      const wAnalysis = analysis?.moves[wPly - 1];
      const bAnalysis = analysis?.moves[bPly - 1];

      const renderCell = (
        pos: TimelineNode | undefined,
        nodePly: number,
        moveAnalysis: RichAnalyzedMove | undefined
      ) => {
        if (!pos) return <span className="col-span-5" />;
        const st = moveAnalysis ? QUALITY_STYLES[moveAnalysis.quality] : null;
        const active = ply === nodePly;
        return (
          <button
            type="button"
            onClick={() => {
              clearInteractiveModes();
              setPly(nodePly);
            }}
            className={`col-span-5 text-left px-1.5 py-0.5 rounded flex items-center gap-1.5 transition ${
              active
                ? "bg-[#4a4742] text-white font-bold shadow-[inset_0_-2px_0_rgba(255,255,255,0.22)]"
                : "hover:bg-white/5"
            }`}
          >
            {st && st.showBadgeInList && (
              <span
                className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[9px] font-black shrink-0"
                style={{
                  backgroundColor: st.hex,
                  color: st.darkText ? "#111" : "#fff",
                }}
              >
                {st.badge}
              </span>
            )}
            <span className={active ? "text-white" : st ? st.text : "text-white/90"}>
              {formatFigurineSan(pos.san || "")}
            </span>
          </button>
        );
      };

      return (
        <div
          key={`${prefix}-${pairIdx}`}
          className={`grid grid-cols-12 items-center px-2.5 py-1 text-[13px] ${
            pairIdx % 2 === 1 ? "bg-white/[0.025]" : ""
          }`}
        >
          <span className="col-span-2 text-[#8b8985] text-xs font-semibold">
            {pairIdx + 1}.
          </span>
          {renderCell(wPos, wPly, wAnalysis)}
          {renderCell(bPos, bPly, bAnalysis)}
        </div>
      );
    });

  return (
    <div className="max-w-[1340px] mx-auto flex flex-col lg:flex-row items-start justify-center gap-5">
      {/* LEFT: EVAL BAR + BOARD */}
      <div className="flex items-stretch gap-2.5 w-full max-w-[760px] mx-auto lg:mx-0">
        {/* Vertical Stockfish Eval Bar */}
        <div className="w-6 sm:w-7 rounded-[3px] overflow-hidden bg-[#1e1d1b] border border-white/10 flex flex-col justify-between relative shrink-0 my-[44px]">
          {orientation === "w" ? (
            <>
              <div
                style={{ height: `${100 - whitePct}%` }}
                className="bg-[#2a2825] transition-all duration-300"
              />
              <div
                style={{ height: `${whitePct}%` }}
                className="bg-[#ededed] transition-all duration-300"
              />
            </>
          ) : (
            <>
              <div
                style={{ height: `${whitePct}%` }}
                className="bg-[#ededed] transition-all duration-300"
              />
              <div
                style={{ height: `${100 - whitePct}%` }}
                className="bg-[#2a2825] transition-all duration-300"
              />
            </>
          )}

          <span
            className={`absolute left-1/2 -translate-x-1/2 text-[9px] sm:text-[10px] font-mono font-extrabold ${
              currentEvalCp >= 0
                ? orientation === "w"
                  ? "bottom-1.5 text-[#1f1e1c]"
                  : "top-1.5 text-[#1f1e1c]"
                : orientation === "w"
                  ? "top-1.5 text-white"
                  : "bottom-1.5 text-white"
            }`}
          >
            {formatEvalText(currentEvalCp, currentMateIn)}
          </span>
        </div>

        {/* Board Column */}
        <div className="flex-1 min-w-0">
          <PlayerBar
            name={topIsBlack ? blackName : whiteName}
            rating={topIsBlack ? blackRating : whiteRating}
            pawnAvatarColor={topIsBlack ? "b" : "w"}
            isTurn={false}
            capturedPieces={
              topIsBlack ? displayedMaterial.capturedByBlack : displayedMaterial.capturedByWhite
            }
            capturedColor={topIsBlack ? "w" : "b"}
            materialAdvantage={
              topIsBlack
                ? Math.max(0, -displayedMaterial.whiteAdvantage)
                : Math.max(0, displayedMaterial.whiteAdvantage)
            }
            subtitle={
              analysis
                ? `${topIsBlack ? analysis.blackAccuracy : analysis.whiteAccuracy}% Acc · Game Rating ${topIsBlack ? analysis.blackGameRating : analysis.whiteGameRating}`
                : undefined
            }
            isBottom={false}
          />

          {inToolsHub && toolsSubview === "setup" ? (
            <SetupPositionBoard
              fen={setupFen}
              orientation={setupOrientation}
              selectedBrush={setupBrush}
              onSquareAction={(row, col) =>
                setSetupFen((prev) => applySetupSquareClick(prev, row, col, setupBrush))
              }
            />
          ) : (
            <ChessBoard
              fen={displayedPos.fen}
              orientation={orientation}
              interactive={!followUpMove && !showBestMove}
              allowedColor={
                retryMove ? retryMove.color : "both"
              }
              lastMove={
                displayedPos.from && displayedPos.to
                  ? { from: displayedPos.from, to: displayedPos.to }
                  : null
              }
              arrows={arrows}
              squareBadge={squareBadge}
              onMove={handleBoardMove}
            />
          )}

          <PlayerBar
            name={topIsBlack ? whiteName : blackName}
            rating={topIsBlack ? whiteRating : blackRating}
            pawnAvatarColor={topIsBlack ? "w" : "b"}
            isTurn={false}
            capturedPieces={
              topIsBlack ? displayedMaterial.capturedByWhite : displayedMaterial.capturedByBlack
            }
            capturedColor={topIsBlack ? "b" : "w"}
            materialAdvantage={
              topIsBlack
                ? Math.max(0, displayedMaterial.whiteAdvantage)
                : Math.max(0, -displayedMaterial.whiteAdvantage)
            }
            subtitle={
              analysis
                ? `${topIsBlack ? analysis.whiteAccuracy : analysis.blackAccuracy}% Acc · Game Rating ${topIsBlack ? analysis.whiteGameRating : analysis.blackGameRating}`
                : undefined
            }
            isBottom={true}
          />
        </div>
      </div>

      {/* RIGHT CHESS.COM GAME REVIEW & ANALYSIS SIDEBAR */}
      <div className="w-full lg:w-[470px] xl:w-[490px] shrink-0 bg-[#262421] rounded-[5px] shadow-2xl overflow-hidden flex flex-col min-h-[660px] lg:h-[calc(100vh-44px)]">
        {inToolsHub ? (
          <AnalysisToolsPanel
            subview={toolsSubview}
            onChangeSubview={(v) => setToolsSubview(v)}
            onStartNewAnalysis={() => {
              setInToolsHub(false);
              setPanelTab("analysis");
            }}
            onOpenExplore={() => {
              setInToolsHub(false);
              setPanelTab("explore");
            }}
            onLoadPgnOrFen={(raw) => {
              const built = loadPgnIntoTimeline(raw, true);
              if (!built) return false;
              setLoadedGameId(null);
              setWhiteName(built.whiteName || "White");
              setBlackName(built.blackName || "Black");
              setWhiteRating(built.whiteRating ?? null);
              setBlackRating(built.blackRating ?? null);
              setInToolsHub(false);
              setPanelTab("analysis");
              return true;
            }}
            setupFen={setupFen}
            onChangeSetupFen={setSetupFen}
            onFlipSetupOrientation={() => setSetupOrientation((o) => (o === "w" ? "b" : "w"))}
            selectedBrush={setupBrush}
            onChangeBrush={setSetupBrush}
            recentGames={recentGames}
            onLoadSavedGame={(g) => {
              setLoadedGameId(g.id);
              setWhiteName(g.white_name);
              setBlackName(g.black_name);
              setWhiteRating(g.white_rating);
              setBlackRating(g.black_rating);
              const built = loadPgnIntoTimeline(g.pgn, true);
              const sans = built
                ? built.positions
                    .slice(1)
                    .map((p) => p.san)
                    .filter((s): s is string => Boolean(s))
                : [];
              const cached = getCachedGameReview(g.id, sans);
              setInToolsHub(false);
              if (cached) {
                setAnalysis(cached);
                setPanelTab("review");
              } else {
                setPanelTab("analysis");
              }
            }}
            savedAnalyses={savedAnalyses}
            onDeleteSavedAnalysis={(id) => {
              const next = savedAnalyses.filter((s) => s.id !== id);
              setSavedAnalyses(next);
              window.localStorage.setItem("chessclone_saved_analyses", JSON.stringify(next));
            }}
            collections={collections}
            onCreateCollection={(name) => {
              const newItem: CollectionItem = {
                id: `col-${Date.now()}`,
                name,
                gamesCount: 0,
                createdAt: new Date().toLocaleDateString(),
              };
              const next = [newItem, ...collections];
              setCollections(next);
              window.localStorage.setItem("chessclone_collections", JSON.stringify(next));
            }}
          />
        ) : (
        <>
        {/* Top Header */}
        <div className="py-2.5 px-4 border-b border-white/5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setToolsSubview("hub");
              setInToolsHub(true);
            }}
            title="All Analysis Tools"
            className="text-white/60 hover:text-white p-1 rounded hover:bg-white/5"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2">
            <AnalysisNavIcon className="w-5 h-5" />
            <h1 className="text-[16px] font-bold text-white">
              {panelTab === "review" ? "Game Review" : "Analysis"}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setPanelTab(panelTab === "review" ? "analysis" : "review")}
            title={panelTab === "review" ? "Open Analysis" : "Open Game Review"}
            className="text-white/60 hover:text-white p-1 rounded hover:bg-white/5"
          >
            {panelTab === "review" ? (
              <Search className="w-4 h-4" />
            ) : (
              <Award className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* 4-Tab Strip: Analysis | Review | Games | Explore */}
        <div className="grid grid-cols-4 border-b border-white/5 bg-black/20">
          {[
            { id: "analysis" as const, label: "Analysis", icon: Search },
            { id: "review" as const, label: "Review", icon: Award },
            { id: "games" as const, label: "Games", icon: FolderOpen },
            { id: "explore" as const, label: "Explore", icon: Compass },
          ].map((t) => {
            const Icon = t.icon;
            const active = panelTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setPanelTab(t.id)}
                className={`py-2 flex flex-col items-center gap-0.5 text-[11px] font-semibold border-b-2 transition ${
                  active
                    ? "bg-[#262421] text-white border-[#81b64c]"
                    : "text-white/60 border-transparent hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Depth + Live Analysis Bar (hidden during clean Game Review screen) */}
        {!(panelTab === "review" && analysis) && (
        <div className="px-3.5 py-2 border-b border-white/5 bg-black/20 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label
              htmlFor="live-analysis-toggle"
              className="flex items-center gap-2 text-white/85 font-semibold cursor-pointer"
            >
              <input
                id="live-analysis-toggle"
                name="liveAnalysis"
                type="checkbox"
                checked={engineEnabled}
                onChange={(e) => setEngineEnabled(e.target.checked)}
                className="accent-[#81b64c]"
              />
              <span>Live Analysis</span>
            </label>
          </div>

          {engineEnabled && liveEval && !analyzing && (
            <div className="flex items-center gap-2 bg-black/30 px-2.5 py-1.5 rounded text-xs">
              <span className="px-1.5 py-0.5 rounded bg-white text-[#262421] font-mono font-black text-[11px] shrink-0">
                {formatEvalText(liveEval.evalCp, liveEval.mateIn)}
              </span>
              <span className="font-mono font-bold text-[#9fd95b] shrink-0">
                {liveEval.bestSan || "—"}
              </span>
              <span className="font-mono text-[11px] text-white/60 truncate">
                {liveEval.pvSans.slice(1).join(" ")}
              </span>
              <span className="ml-auto text-[10px] text-white/40 font-mono shrink-0">
                D{liveEval.depth}
              </span>
            </div>
          )}

          {engineStatus === "error" && (
            <p className="text-[11px] text-amber-300">
              Analysis temporarily busy — try again in a moment.
            </p>
          )}
        </div>
        )}

        {/* Review Progress Bar */}
        {analyzing && progress && (
          <div className="px-3.5 py-2 bg-[#1e2618] border-b border-[#81b64c]/30 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#9fd95b]">
                Reviewing move {progress.current} / {progress.total}...
              </span>
              <button
                type="button"
                onClick={cancelGameReview}
                className="text-white/70 hover:text-white flex items-center gap-1 text-[11px] font-semibold"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop
              </button>
            </div>
            <div className="h-1.5 rounded-full bg-black/40 overflow-hidden">
              <div
                className="h-full bg-[#81b64c] transition-all duration-150"
                style={{
                  width: `${Math.round((progress.current / Math.max(1, progress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {reviewError && (
          <div className="px-3.5 py-2 bg-red-500/15 border-b border-red-500/30 text-xs text-red-300">
            {reviewError}
          </div>
        )}

        {/* Active Interactive Mode Banners (Retry Mistake / Follow-Up Line) */}
        {retryMove && retryFeedback && (
          <div className="px-3.5 py-2.5 bg-[#203028] border-b border-[#81b64c]/40 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                {retryFeedback.status === "correct" || retryFeedback.status === "good" ? (
                  <CheckCircle2 className="w-4 h-4 text-[#81b64c] shrink-0 mt-0.5" />
                ) : (
                  <RotateCcw className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                )}
                <p className="text-xs text-white font-semibold leading-snug">
                  {retryFeedback.message}
                </p>
              </div>
              <button
                type="button"
                onClick={clearInteractiveModes}
                className="text-white/60 hover:text-white p-0.5"
                title="Exit Retry"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setRetryFeedback({
                    status: "correct",
                    message: `Best move was ${retryMove.bestMoveSan}.`,
                    attemptSan: retryMove.bestMoveSan,
                    attemptFrom: retryMove.bestMoveFrom,
                    attemptTo: retryMove.bestMoveTo,
                    attemptFen: retryMove.fenBefore,
                  })
                }
                className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white"
              >
                Show Best Move ({retryMove.bestMoveSan})
              </button>
              <button
                type="button"
                onClick={() => startFollowUpMode(retryMove)}
                className="px-3 py-1 rounded-lg bg-[#5c8bb0]/25 hover:bg-[#5c8bb0]/35 text-[11px] font-bold text-sky-200"
              >
                Show Follow-Up
              </button>
            </div>
          </div>
        )}

        {followUpMove && (
          <div className="px-3.5 py-2 bg-[#1f2933] border-b border-sky-400/30 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-sky-300">
                Engine Follow-Up Line ({followUpStep}/{Math.max(0, followUpTimeline.length - 1)})
              </p>
              <p className="text-xs font-mono text-white truncate">
                {followUpMove.pvSans.join(" ")}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setFollowUpStep((s) => Math.max(0, s - 1))}
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-white"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setFollowUpStep((s) => Math.min(followUpTimeline.length - 1, s + 1))
                }
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-white"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={clearInteractiveModes}
                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* TAB BODY */}
        <div className="flex-1 overflow-y-auto flex flex-col">
          {panelTab === "analysis" && (
            <>
              {/* Opening Header */}
              <div className="px-3.5 py-2 border-b border-white/5 flex items-center justify-between text-xs gap-2">
                <span className="text-white/80 truncate">
                  <strong className="text-[#81b64c] mr-1">{opening.eco}</strong>
                  {opening.name}
                </span>
                <span className="text-white/45 font-mono text-[11px] shrink-0">
                  {whiteName} vs {blackName}
                </span>
              </div>

              {/* Coach Comment Card + Explain / Best / Next Bar */}
              {analysis && !retryMove && (
                <div className="p-3 border-b border-white/5 bg-black/10">
                  {renderCoachReviewBox()}
                </div>
              )}

              {/* Move List */}
              <div className="flex-1 overflow-y-auto py-1.5 min-h-[160px]">
                {positions.length <= 1 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 space-y-3">
                    <p className="text-white/60 text-xs font-sans max-w-[280px]">
                      Play moves on the board, pick a saved game from{" "}
                      <strong className="text-white">Games</strong>, or click{" "}
                      <strong className="text-white">←</strong> to load a FEN or PGN.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setLoadedGameId(null);
                        setWhiteName("Paul Morphy");
                        setBlackName("Duke Karl & Count Isouard");
                        setWhiteRating(2650);
                        setBlackRating(2100);
                        loadPgnIntoTimeline(OPERA_GAME_PGN, true);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-sans font-semibold text-white/85 transition"
                    >
                      Load Demo: Morphy Opera Game (1858)
                    </button>
                  </div>
                ) : (
                  renderMoveListRows("an")
                )}
              </div>
            </>
          )}

          {panelTab === "review" && (
            !analysis ? (
              <div className="p-3.5 space-y-3">
                {positions.length === 1 ? (
                  <div className="bg-black/25 border border-white/10 rounded-xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-white">Position Evaluation</h2>
                        <p className="text-[11px] text-white/55">
                          Evaluating current board position
                        </p>
                      </div>
                      {liveEval ? (
                        <span className="px-2.5 py-1 rounded-lg bg-white text-[#262421] font-mono font-black text-xs shrink-0">
                          {formatEvalText(liveEval.evalCp, liveEval.mateIn)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-white/50">Calculating...</span>
                      )}
                    </div>

                    {liveEval && (
                      <div className="bg-[#1b1a18] border border-white/10 rounded-lg p-2.5 space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-white/60">Best Move</span>
                          <span className="font-mono font-bold text-[#9fd95b]">
                            {liveEval.bestSan || "—"}
                          </span>
                        </div>
                        {liveEval.pvSans.length > 0 && (
                          <p className="font-mono text-[11px] text-white/75 leading-relaxed">
                            {liveEval.pvSans.slice(0, 8).join(" ")}
                          </p>
                        )}
                      </div>
                    )}

                    <p className="text-[11px] text-white/55">
                      Make moves on the board from this FEN, or exit via{" "}
                      <strong className="text-white/80">←</strong> to load a different PGN or FEN.
                    </p>
                  </div>
                ) : (
                  <div className="py-8 px-4 text-center space-y-3">
                    <Sparkles className="w-8 h-8 text-[#81b64c] mx-auto" />
                    <h2 className="text-sm font-bold text-white">
                      Ready to Review ({positions.length - 1} moves)
                    </h2>
                    <p className="text-xs text-white/60 max-w-[300px] mx-auto">
                      Start your move-by-move Game Review to see accuracy, Game Rating, and key moments.
                    </p>
                    <button
                      type="button"
                      onClick={() => void runGameReview()}
                      disabled={analyzing}
                      className="chess-btn-green px-5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Start Review
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col flex-1 min-h-0">
                {/* Clean Chess.com Coach Speech Bubble + Explain | Best | Next */}
                <div className="p-3 border-b border-white/5">
                  {renderCoachReviewBox()}
                </div>

                {/* Main Move List or Optional Report View */}
                {!showReviewReport ? (
                  <>
                    <div className="px-3 py-2 border-b border-white/5 bg-[#1f1e1b] grid grid-cols-2 gap-2">
                      <div className="flex items-center justify-between gap-2 bg-white/[0.08] border border-white/10 rounded-md px-2.5 py-1.5 min-w-0">
                        <div className="min-w-0">
                          <span className="text-[10px] font-semibold text-white/55 block truncate">
                            {whiteName}
                          </span>
                          <span className="font-mono text-sm font-black text-white leading-tight">
                            {analysis.whiteAccuracy}%
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[9px] uppercase font-bold text-white/45 block">
                            Game Rating
                          </span>
                          <span className="inline-block px-1.5 py-0.5 rounded bg-white text-[#262421] font-mono text-[11px] font-black leading-none">
                            {analysis.whiteGameRating}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 bg-black/35 border border-white/10 rounded-md px-2.5 py-1.5 min-w-0">
                        <div className="min-w-0">
                          <span className="text-[10px] font-semibold text-white/55 block truncate">
                            {blackName}
                          </span>
                          <span className="font-mono text-sm font-black text-white leading-tight">
                            {analysis.blackAccuracy}%
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[9px] uppercase font-bold text-white/45 block">
                            Game Rating
                          </span>
                          <span className="inline-block px-1.5 py-0.5 rounded bg-[#1b1a18] border border-white/20 text-white font-mono text-[11px] font-black leading-none">
                            {analysis.blackGameRating}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex-1 overflow-y-auto py-1 min-h-[180px]">
                      {positions.length > 1 && renderMoveListRows("rev")}
                    </div>
                  </>
                ) : (
                  <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                    {/* Players & Accuracy Row (Chess.com Report Layout) */}
                    <div className="bg-black/25 rounded-lg border border-white/5 p-2.5 space-y-2">
                      <div className="grid grid-cols-12 items-center gap-2 text-xs">
                        <span className="col-span-4 text-white/60 font-semibold">Players</span>
                        <div className="col-span-4 flex flex-col items-center gap-1 min-w-0">
                          <span className="w-6 h-6 rounded bg-[#f0ede8] text-[#262421] flex items-center justify-center font-black text-xs shadow-sm">
                            ♔
                          </span>
                          <span className="text-[11px] font-bold text-white truncate max-w-full">
                            {whiteName}
                          </span>
                        </div>
                        <div className="col-span-4 flex flex-col items-center gap-1 min-w-0">
                          <span className="w-6 h-6 rounded bg-[#1b1a18] border border-white/20 text-white flex items-center justify-center font-black text-xs shadow-sm">
                            ♚
                          </span>
                          <span className="text-[11px] font-bold text-white truncate max-w-full">
                            {blackName}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-12 items-center gap-2 pt-1 border-t border-white/5">
                        <span className="col-span-4 text-xs text-white/65 font-semibold">
                          Accuracy
                        </span>
                        <div className="col-span-4 flex justify-center">
                          <span className="min-w-[60px] text-center px-2 py-0.5 rounded bg-white text-[#262421] font-mono text-sm font-black">
                            {analysis.whiteAccuracy}
                          </span>
                        </div>
                        <div className="col-span-4 flex justify-center">
                          <span className="min-w-[60px] text-center px-2 py-0.5 rounded bg-[#1b1a18] border border-white/20 text-white font-mono text-sm font-black">
                            {analysis.blackAccuracy}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Move Classifications with Centered Circular Badges */}
                    <div className="bg-black/25 rounded-lg border border-white/5 px-3 py-1.5 space-y-0.5">
                      {(showAllClasses
                        ? QUALITY_ORDER
                        : ([
                            ...(analysis.counts.w.Brilliant > 0 || analysis.counts.b.Brilliant > 0
                              ? (["Brilliant"] as RichQuality[])
                              : []),
                            "Great",
                            "Best",
                            "Excellent",
                            "Mistake",
                            "Miss",
                            "Blunder",
                          ] as RichQuality[])
                      ).map((q) => {
                        const st = QUALITY_STYLES[q];
                        const wc = analysis.counts.w[q];
                        const bc = analysis.counts.b[q];
                        return (
                          <div
                            key={q}
                            className="grid grid-cols-12 items-center text-xs py-1 border-b border-white/[0.04] last:border-b-0"
                          >
                            <span className="col-span-5 text-white/80 font-semibold">
                              {q}
                            </span>
                            <span
                              className="col-span-2 text-center font-mono font-bold"
                              style={{ color: wc > 0 ? st.hex : "rgba(255,255,255,0.4)" }}
                            >
                              {wc}
                            </span>
                            <div className="col-span-3 flex justify-center">
                              <span
                                className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-black shrink-0"
                                style={{
                                  backgroundColor: st.hex,
                                  color: st.darkText ? "#111" : "#fff",
                                }}
                              >
                                {st.badge}
                              </span>
                            </div>
                            <span
                              className="col-span-2 text-center font-mono font-bold"
                              style={{ color: bc > 0 ? st.hex : "rgba(255,255,255,0.4)" }}
                            >
                              {bc}
                            </span>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setShowAllClasses((v) => !v)}
                        className="w-full py-1 text-[11px] font-bold text-white/45 hover:text-white/80 flex items-center justify-center transition"
                        title={showAllClasses ? "Show key classifications" : "Show all classifications"}
                      >
                        {showAllClasses ? "▲ Less" : "▾ More"}
                      </button>
                    </div>

                    {/* Game Rating Row */}
                    <div className="bg-black/25 rounded-lg border border-white/5 px-3 py-2 grid grid-cols-12 items-center gap-2">
                      <span className="col-span-4 text-xs font-semibold text-white/70">
                        Game Rating
                      </span>
                      <div className="col-span-4 flex justify-center">
                        <span className="min-w-[60px] text-center px-2 py-0.5 rounded bg-white text-[#262421] font-mono text-sm font-black">
                          {analysis.whiteGameRating}
                        </span>
                      </div>
                      <div className="col-span-4 flex justify-center">
                        <span className="min-w-[60px] text-center px-2 py-0.5 rounded bg-[#1b1a18] border border-white/20 text-white font-mono text-sm font-black">
                          {analysis.blackGameRating}
                        </span>
                      </div>
                    </div>

                    {/* Key Moments Navigation */}
                    <div className="flex items-center justify-between gap-2 bg-black/25 px-3 py-2 rounded-lg border border-white/5">
                      <span className="text-[11px] font-bold text-white/75">
                        Jump to Key Moments
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            clearInteractiveModes();
                            jumpToKeyMoment(-1);
                            setShowReviewReport(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white"
                        >
                          ← Prev
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearInteractiveModes();
                            jumpToKeyMoment(1);
                            setShowReviewReport(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#81b64c] hover:bg-[#8ec755] text-[11px] font-bold text-white"
                        >
                          Next Key Move →
                        </button>
                      </div>
                    </div>

                    {/* Phase Breakdown */}
                    <div className="bg-black/25 rounded-lg border border-white/5 p-2.5 space-y-2">
                      <div className="grid grid-cols-3 text-[11px] font-bold text-white/55 pb-1 border-b border-white/5">
                        <span className="text-center">White</span>
                        <span className="text-center">Phase</span>
                        <span className="text-center">Black</span>
                      </div>
                      {(
                        [
                          ["Opening", "opening"],
                          ["Middlegame", "middlegame"],
                          ["Endgame", "endgame"],
                        ] as const
                      ).map(([label, key]) => {
                        const wPhase = analysis.phases.w[key];
                        const bPhase = analysis.phases.b[key];
                        return (
                          <div key={key} className="grid grid-cols-3 items-center text-[11px]">
                            <div className="text-center">
                              <span
                                className={`inline-block px-2 py-0.5 rounded border font-semibold ${phaseBadgeTone(wPhase.badge)}`}
                              >
                                {wPhase.badge}
                                {wPhase.accuracy !== null ? ` (${Math.round(wPhase.accuracy)}%)` : ""}
                              </span>
                            </div>
                            <span className="text-center text-white/70 font-semibold">{label}</span>
                            <div className="text-center">
                              <span
                                className={`inline-block px-2 py-0.5 rounded border font-semibold ${phaseBadgeTone(bPhase.badge)}`}
                              >
                                {bPhase.badge}
                                {bPhase.accuracy !== null ? ` (${Math.round(bPhase.accuracy)}%)` : ""}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Compact Strip for Full Report Toggle */}
                <div className="px-3 py-1.5 border-t border-white/5 bg-black/20 flex items-center justify-end gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setShowReviewReport((v) => !v)}
                    className="px-3 py-1 rounded bg-[#383531] hover:bg-[#44403b] text-white/90 font-bold shrink-0 transition"
                  >
                    {showReviewReport ? "← Moves" : "Full Report"}
                  </button>
                </div>
              </div>
            )
          )}

          {panelTab === "games" && (
            <div className="p-3 divide-y divide-white/5 flex-1">
              {gamesLoaded && recentGames.length === 0 ? (
                <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4 space-y-2">
                  <History className="w-7 h-7 text-white/25" />
                  <p className="text-xs font-bold text-white/70">No Played Games Yet</p>
                  <p className="text-[11px] text-white/45 max-w-[260px]">
                    Finish a game against a bot, Coach, or online opponent and it will appear here ready for Game Review.
                  </p>
                </div>
              ) : (
                recentGames.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setLoadedGameId(g.id);
                      setWhiteName(g.white_name);
                      setBlackName(g.black_name);
                      setWhiteRating(g.white_rating);
                      setBlackRating(g.black_rating);
                      const built = loadPgnIntoTimeline(g.pgn, true);
                      const sans = built
                        ? built.positions
                            .slice(1)
                            .map((p) => p.san)
                            .filter((s): s is string => Boolean(s))
                        : [];
                      const cached = getCachedGameReview(g.id, sans);
                      if (cached) {
                        setAnalysis(cached);
                        setPanelTab("review");
                      } else {
                        setPanelTab("analysis");
                      }
                    }}
                    className="w-full text-left py-3 px-2 hover:bg-white/5 rounded flex items-center justify-between gap-2 transition"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {g.white_name} ({g.white_rating ?? "—"}) vs {g.black_name} (
                        {g.black_rating ?? "—"})
                      </p>
                      <p className="text-[11px] text-white/50 truncate">
                        {g.time_control} • {g.opening_name || g.mode}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#81b64c]">
                      {g.result}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {panelTab === "explore" && (
            <div className="p-4 space-y-3">
              <p className="text-xs font-bold uppercase text-white/50">
                Candidate Moves from Current Position
              </p>
              <div className="space-y-1.5">
                {legalMovesForExplore.map((san) => (
                  <button
                    key={san}
                    type="button"
                    onClick={() => {
                      const c = new Chess(currentPos.fen);
                      const m = c.move(san);
                      if (m) handleBoardMove(m.from, m.to, m.promotion);
                    }}
                    className="w-full px-3 py-2 rounded bg-black/25 hover:bg-white/10 text-left font-mono text-xs font-bold text-white flex items-center justify-between"
                  >
                    <span>{san}</span>
                    <span className="text-[11px] text-white/50">Play move →</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Navigation + Action Bar */}
        <div className="p-3 border-t border-white/10 bg-[#21201d] space-y-2">
          {analysis && analysis.moves.length > 0 && (() => {
            const totalMoves = analysis.moves.length;
            const w = Math.max(100, totalMoves * 10);
            const points: string[] = [`0,50`];
            for (let i = 0; i < totalMoves; i++) {
              const pct = evalBarWhitePercent(
                analysis.moves[i].evalCpAfter,
                analysis.moves[i].mateInAfter
              );
              const x = ((i + 0.5) / totalMoves) * w;
              const y = 100 - pct;
              points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
            }
            const lastPct = evalBarWhitePercent(
              analysis.moves[totalMoves - 1].evalCpAfter,
              analysis.moves[totalMoves - 1].mateInAfter
            );
            points.push(`${w},${(100 - lastPct).toFixed(1)}`);
            const areaPoints = `${points.join(" ")} ${w},100 0,100`;
            const cursorX =
              ply > 0
                ? (((Math.min(ply, totalMoves) - 0.5) / totalMoves) * w).toFixed(1)
                : "0";

            return (
              <div className="h-12 bg-[#383531] rounded-md border border-white/10 overflow-hidden relative">
                <svg
                  viewBox={`0 0 ${w} 100`}
                  preserveAspectRatio="none"
                  className="w-full h-full cursor-pointer block"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const targetPly = Math.max(
                      1,
                      Math.min(totalMoves, Math.round(ratio * (totalMoves - 1)) + 1)
                    );
                    clearInteractiveModes();
                    setPly(targetPly);
                  }}
                >
                  <polygon points={areaPoints} fill="#f0efec" />
                  <line
                    x1="0"
                    y1="50"
                    x2={w}
                    y2="50"
                    stroke="rgba(120,120,120,0.45)"
                    strokeWidth="1"
                  />
                  {ply > 0 && (
                    <line
                      x1={cursorX}
                      y1="0"
                      x2={cursorX}
                      y2="100"
                      stroke="#e58f2a"
                      strokeWidth="2"
                    />
                  )}
                  {analysis.moves.map((m, i) => {
                    if (
                      m.quality !== "Brilliant" &&
                      m.quality !== "Great" &&
                      m.quality !== "Inaccuracy" &&
                      m.quality !== "Mistake" &&
                      m.quality !== "Miss" &&
                      m.quality !== "Blunder"
                    ) {
                      return null;
                    }
                    const cx = ((i + 0.5) / totalMoves) * w;
                    const cy = 100 - evalBarWhitePercent(m.evalCpAfter, m.mateInAfter);
                    return (
                      <circle
                        key={`dot-${m.ply}`}
                        cx={cx}
                        cy={Math.max(8, Math.min(92, cy))}
                        r="3.2"
                        fill={QUALITY_STYLES[m.quality].hex}
                        stroke="#262421"
                        strokeWidth="1"
                      />
                    );
                  })}
                </svg>
              </div>
            );
          })()}

          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => {
                clearInteractiveModes();
                setPly(0);
              }}
              disabled={ply === 0}
              title="First Move"
              className="chess-btn-secondary py-2 rounded-xl flex justify-center disabled:opacity-35"
            >
              <ChevronFirst className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                clearInteractiveModes();
                setPly((p) => Math.max(0, p - 1));
              }}
              disabled={ply === 0}
              title="Previous Move"
              className="chess-btn-secondary py-2 rounded-xl flex justify-center disabled:opacity-35"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleAutoPlay}
              disabled={positions.length <= 1}
              title={autoPlaying ? "Pause Replay" : "Play Moves"}
              className={`py-2 rounded-xl flex justify-center items-center transition disabled:opacity-35 ${
                autoPlaying
                  ? "chess-btn-green text-white"
                  : "chess-btn-secondary text-white"
              }`}
            >
              {autoPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                clearInteractiveModes();
                setPly((p) => Math.min(positions.length - 1, p + 1));
              }}
              disabled={ply >= positions.length - 1}
              title="Next Move"
              className="chess-btn-secondary py-2 rounded-xl flex justify-center disabled:opacity-35"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                clearInteractiveModes();
                setPly(Math.max(0, positions.length - 1));
              }}
              disabled={ply >= positions.length - 1}
              title="Last Move"
              className="chess-btn-secondary py-2 rounded-xl flex justify-center disabled:opacity-35"
            >
              <ChevronLast className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                setLoadedGameId(null);
                setWhiteName("White");
                setBlackName("Black");
                setWhiteRating(null);
                setBlackRating(null);
                loadPgnIntoTimeline("*", false);
                setToolsSubview("hub");
                setInToolsHub(true);
              }}
              className="text-xs font-semibold text-white/75 hover:text-white flex items-center gap-1 px-3 py-1.5 rounded-xl hover:bg-white/5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>

            <button
              type="button"
              onClick={() => void runGameReview()}
              disabled={analyzing || positions.length <= 1}
              className="chess-btn-green px-4 py-1.5 rounded-xl text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {analyzing && progress
                  ? `Reviewing ${progress.current}/${progress.total}...`
                  : analysis
                    ? "Re-Review Game"
                    : "Game Review"}
              </span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const newItem: SavedAnalysisItem = {
                    id: `sa-${Date.now()}`,
                    title: opening.name || `${whiteName} vs ${blackName}`,
                    pgn: pgnText,
                    whiteName,
                    blackName,
                    createdAt: new Date().toLocaleDateString(),
                  };
                  const next = [newItem, ...savedAnalyses];
                  setSavedAnalyses(next);
                  window.localStorage.setItem("chessclone_saved_analyses", JSON.stringify(next));
                  setCopiedMsg("Saved!");
                  setTimeout(() => setCopiedMsg(null), 1500);
                }}
                className="p-2 rounded-lg text-white/65 hover:text-white hover:bg-white/5"
                title="Save Analysis"
              >
                <BookmarkPlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
                className="p-2 rounded-lg text-white/65 hover:text-white hover:bg-white/5"
                title="Flip Board"
              >
                <FlipVertical2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(pgnText);
                  setCopiedMsg("Copied!");
                  setTimeout(() => setCopiedMsg(null), 1500);
                }}
                className="p-2 rounded-lg text-white/65 hover:text-white hover:bg-white/5"
                title="Copy PGN"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>
          {copiedMsg && (
            <p className="text-center text-[11px] font-bold text-[#81b64c]">{copiedMsg}</p>
          )}
        </div>
        </>
        )}
      </div>
    </div>
  );
}

export default function AnalysisPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto h-96 rounded-xl bg-[#262421] animate-pulse" />
      }
    >
      <AnalysisInner />
    </Suspense>
  );
}

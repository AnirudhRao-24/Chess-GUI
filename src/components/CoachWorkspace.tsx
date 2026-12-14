"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Chess, Color, PieceSymbol } from "chess.js";
import {
  ChevronDown,
  ChevronUp,
  Flag,
  FlipVertical2,
  Lightbulb,
  LineChart,
  RefreshCw,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { BoardArrow, ChessBoard, PremoveSpec, SquareBadge } from "@/components/ChessBoard";
import { PlayerBar } from "@/components/PlayerBar";
import { ChessPiece } from "@/components/ChessPiece";
import { CoachAvatar } from "@/components/ChessIcons";
import { useApp } from "@/components/AppProvider";
import { computeMaterialSummary, groupMovesIntoPairs } from "@/lib/chess-helpers";
import { detectOpening } from "@/lib/openings";
import { playChessSound } from "@/lib/sounds";
import type { EngineMoveResult } from "@/lib/engine";
import {
  RichGameSummary,
  autoReviewFinishedGame,
  patchGameAccuracy,
  requestServerBotMove,
  saveCachedGameReview,
} from "@/lib/stockfish-review";

interface CoachLevel {
  id: string;
  label: string;
  rating: number;
  description?: string;
  depth: number;
  blunderRate: number;
  quiescence: boolean;
  primary?: boolean;
}

const COACH_LEVELS: CoachLevel[] = [
  {
    id: "casual",
    label: "Casual",
    rating: 317,
    description: "An easier game so you can focus on learning.",
    depth: 1,
    blunderRate: 0.45,
    quiescence: false,
    primary: true,
  },
  {
    id: "balanced",
    label: "Balanced",
    rating: 850,
    description: "An even match to play while you learn.",
    depth: 2,
    blunderRate: 0.18,
    quiescence: true,
    primary: true,
  },
  {
    id: "challenging",
    label: "Challenging",
    rating: 1350,
    description: "A hard game that pushes you to compete and learn.",
    depth: 2,
    blunderRate: 0.04,
    quiescence: true,
    primary: true,
  },
  {
    id: "new_100",
    label: "New to Chess (100)",
    rating: 100,
    depth: 1,
    blunderRate: 0.68,
    quiescence: false,
  },
  {
    id: "beginner_400",
    label: "Beginner (400)",
    rating: 400,
    depth: 1,
    blunderRate: 0.42,
    quiescence: false,
  },
  {
    id: "novice_600",
    label: "Novice (600)",
    rating: 600,
    depth: 1,
    blunderRate: 0.28,
    quiescence: false,
  },
  {
    id: "inter_900",
    label: "Intermediate (900)",
    rating: 900,
    depth: 2,
    blunderRate: 0.16,
    quiescence: true,
  },
  {
    id: "inter2_1200",
    label: "Intermediate II (1200)",
    rating: 1200,
    depth: 2,
    blunderRate: 0.08,
    quiescence: true,
  },
  {
    id: "advanced_1600",
    label: "Advanced (1600)",
    rating: 1600,
    depth: 2,
    blunderRate: 0.03,
    quiescence: true,
  },
  {
    id: "expert_2000",
    label: "Expert (2000)",
    rating: 2000,
    depth: 3,
    blunderRate: 0.01,
    quiescence: true,
  },
  {
    id: "master_2400",
    label: "Master (2400)",
    rating: 2400,
    depth: 3,
    blunderRate: 0,
    quiescence: true,
  },
  {
    id: "gm_2800",
    label: "Grandmaster (2800)",
    rating: 2800,
    depth: 3,
    blunderRate: 0,
    quiescence: true,
  },
  {
    id: "max_3200",
    label: "Maximum (3200)",
    rating: 3200,
    depth: 3,
    blunderRate: 0,
    quiescence: true,
  },
];

export function CoachWorkspace() {
  const { user, soundEnabled, setSoundEnabled } = useApp();

  const [selectedLevelId, setSelectedLevelId] = useState<string>("casual");
  const [showAllLevels, setShowAllLevels] = useState(false);
  const [preferredColor, setPreferredColor] = useState<"w" | "b" | "random">("w");
  const [inGame, setInGame] = useState(false);

  const activeLevel = useMemo(
    () => COACH_LEVELS.find((l) => l.id === selectedLevelId) || COACH_LEVELS[0],
    [selectedLevelId]
  );

  const chessRef = useRef<Chess>(new Chess());
  const [fen, setFen] = useState(() => new Chess().fen());
  const [moves, setMoves] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [humanColor, setHumanColor] = useState<Color>("w");
  const [orientation, setOrientation] = useState<Color>("w");
  const [gameStatus, setGameStatus] = useState<"active" | "finished">("active");
  const [result, setResult] = useState<"1-0" | "0-1" | "1/2-1/2" | null>(null);
  const [termination, setTermination] = useState<string | null>(null);
  const [savedGameId, setSavedGameId] = useState<number | null>(null);
  const [premove, setPremove] = useState<PremoveSpec | null>(null);
  const [postGameReview, setPostGameReview] = useState<RichGameSummary | null>(null);
  const [postGameReviewLoading, setPostGameReviewLoading] = useState(false);
  const reviewGenRef = useRef(0);

  const [coachQuote, setCoachQuote] = useState(
    "Ready to sharpen your skills? Choose your color and let's play."
  );
  const [coachThinking, setCoachThinking] = useState(false);
  const [hintArrows, setHintArrows] = useState<BoardArrow[]>([]);
  const [squareBadge, setSquareBadge] = useState<SquareBadge | null>(null);
  const [liveEvalCp, setLiveEvalCp] = useState(15);

  const workerRef = useRef<Worker | null>(null);
  const pendingBotRef = useRef<string | null>(null);
  const pendingHintRef = useRef<string | null>(null);

  useEffect(() => {
    if (!postGameReview || !savedGameId) return;
    const sans = postGameReview.moves.map((m) => m.san);
    saveCachedGameReview(postGameReview, savedGameId, sans);
    void patchGameAccuracy(savedGameId, postGameReview);
  }, [postGameReview, savedGameId]);

  useEffect(() => {
    const worker = new Worker(
      new URL("../workers/engine.worker.ts", import.meta.url)
    );
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const persistCoachGame = useCallback(
    async (finalResult: "1-0" | "0-1" | "1/2-1/2", term: string, hColor: Color) => {
      const c = chessRef.current;
      const sans = c.history();
      if (sans.length === 0) return;
      const op = detectOpening(sans);
      const humanName = user?.display_name || "Guest";
      const humanRating = user?.rapid_rating ?? 300;
      try {
        const res = await fetch("/api/games", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            whiteName: hColor === "w" ? humanName : "Coach David",
            blackName: hColor === "b" ? humanName : "Coach David",
            whiteRating: hColor === "w" ? humanRating : activeLevel.rating,
            blackRating: hColor === "b" ? humanRating : activeLevel.rating,
            mode: "coach",
            timeControl: "untimed",
            result: finalResult,
            termination: term,
            pgn: c.pgn() || "*",
            finalFen: c.fen(),
            movesCount: sans.length,
            openingName: op.name,
            humanColor: hColor,
            rated: false,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { game?: { id: number } };
          if (data.game?.id) setSavedGameId(data.game.id);
        }
      } catch {
        // ignore network persistence errors
      }
    },
    [activeLevel.rating, user]
  );

  const finishGame = useCallback(
    (finalResult: "1-0" | "0-1" | "1/2-1/2", term: string) => {
      setGameStatus("finished");
      setResult(finalResult);
      setTermination(term);
      setCoachThinking(false);
      setPremove(null);
      playChessSound("end", soundEnabled);

      const won =
        (humanColor === "w" && finalResult === "1-0") ||
        (humanColor === "b" && finalResult === "0-1");
      if (won) {
        setCoachQuote("Fantastic game! You spotted the key ideas and converted cleanly.");
      } else if (finalResult === "1/2-1/2") {
        setCoachQuote("Well contested draw! Let's review the critical moments together.");
      } else {
        setCoachQuote("Tough battle! Check the Review button to see where the momentum shifted.");
      }

      persistCoachGame(finalResult, term, humanColor);

      const sans = chessRef.current.history();
      if (sans.length >= 2) {
        const gen = ++reviewGenRef.current;
        setPostGameReview(null);
        setPostGameReviewLoading(true);
        const humanRating = user?.rapid_rating ?? 300;
        void autoReviewFinishedGame({
          sans,
          whiteRating: humanColor === "w" ? humanRating : activeLevel.rating,
          blackRating: humanColor === "b" ? humanRating : activeLevel.rating,
          depth: 14,
          isCancelled: () => reviewGenRef.current !== gen,
        }).then((summary) => {
          if (reviewGenRef.current === gen) {
            setPostGameReview(summary);
            setPostGameReviewLoading(false);
          }
        });
      }
    },
    [activeLevel.rating, humanColor, persistCoachGame, soundEnabled, user?.rapid_rating]
  );

  const checkTerminal = useCallback((): boolean => {
    const c = chessRef.current;
    if (c.isCheckmate()) {
      const winResult = c.turn() === "w" ? "0-1" : "1-0";
      finishGame(winResult, "Checkmate");
      return true;
    }
    if (c.isStalemate()) {
      finishGame("1/2-1/2", "Stalemate");
      return true;
    }
    if (c.isThreefoldRepetition()) {
      finishGame("1/2-1/2", "Threefold Repetition");
      return true;
    }
    if (c.isInsufficientMaterial()) {
      finishGame("1/2-1/2", "Insufficient Material");
      return true;
    }
    if (c.isDraw()) {
      finishGame("1/2-1/2", "Draw");
      return true;
    }
    return false;
  }, [finishGame]);

  const applyCoachMoveRef = useRef<(res: EngineMoveResult) => void>(() => {});

  const requestCoachTurn = useCallback(
    (level: CoachLevel) => {
      if (chessRef.current.isGameOver()) return;
      const reqId = `coach-${Date.now()}`;
      pendingBotRef.current = reqId;
      setCoachThinking(true);
      const fenSnapshot = chessRef.current.fen();

      void requestServerBotMove(fenSnapshot, level.rating, level.blunderRate).then(
        (serverRes) => {
          if (pendingBotRef.current !== reqId) return;
          if (serverRes) {
            pendingBotRef.current = null;
            applyCoachMoveRef.current({
              from: serverRes.from,
              to: serverRes.to,
              promotion: serverRes.promotion,
              san: serverRes.san,
              evalCp: serverRes.evalCp,
            });
            return;
          }
          if (workerRef.current) {
            workerRef.current.postMessage({
              id: reqId,
              type: "bestMove",
              fen: fenSnapshot,
              depth: level.depth,
              quiescence: level.quiescence,
              blunderRate: level.blunderRate,
            });
          } else {
            pendingBotRef.current = null;
            setCoachThinking(false);
          }
        }
      );
    },
    []
  );

  const startCoachGame = () => {
    const c = new Chess();
    chessRef.current = c;
    const chosen: Color =
      preferredColor === "random"
        ? Math.random() < 0.5
          ? "w"
          : "b"
        : preferredColor;

    setHumanColor(chosen);
    setOrientation(chosen);
    setFen(c.fen());
    setMoves([]);
    setLastMove(null);
    setGameStatus("active");
    setResult(null);
    setTermination(null);
    setSavedGameId(null);
    reviewGenRef.current++;
    setPostGameReview(null);
    setPostGameReviewLoading(false);
    setHintArrows([]);
    setSquareBadge(null);
    setPremove(null);
    setLiveEvalCp(15);
    setInGame(true);
    setCoachQuote(
      chosen === "w"
        ? `Let's begin (${activeLevel.label})! Control the center and develop your pieces.`
        : `I'll play White (${activeLevel.label}). Watch my opening development carefully!`
    );
    playChessSound("start", soundEnabled);

    if (chosen === "b") {
      setTimeout(() => requestCoachTurn(activeLevel), 360);
    }
  };

  const executePlayerMove = useCallback(
    (from: string, to: string, promotion?: PieceSymbol): boolean => {
      if (!inGame || gameStatus !== "active" || coachThinking) return false;
      const c = chessRef.current;
      if (c.turn() !== humanColor) return false;
      const prevCp = liveEvalCp;

      try {
        const move = c.move({ from, to, promotion: promotion || "q" });
        if (!move) return false;

        setFen(c.fen());
        setMoves(c.history());
        setLastMove({ from: move.from, to: move.to });
        setHintArrows([]);

        if (c.inCheck()) playChessSound("check", soundEnabled);
        else if (move.captured) playChessSound("capture", soundEnabled);
        else if (move.flags.includes("k") || move.flags.includes("q")) {
          playChessSound("castle", soundEnabled);
        } else {
          playChessSound("move", soundEnabled);
        }

        // Pedagogical move tip in Coach bubble
        if (move.flags.includes("k") || move.flags.includes("q")) {
          setSquareBadge({ square: move.to, label: "!", bg: "#81b64c" });
          setCoachQuote("Nice castling! Getting your king safe connects your rooks.");
        } else if (c.inCheck()) {
          setSquareBadge({ square: move.to, label: "!", bg: "#1baca6" });
          setCoachQuote("Active check! Keep looking for forcing continuations.");
        } else if (move.captured) {
          setSquareBadge({ square: move.to, label: "★", bg: "#81b64c" });
          setCoachQuote(`Clean capture on ${move.to}. Check whether any pieces remain undefended.`);
        } else if (prevCp > 150 && move.san.length <= 3) {
          setSquareBadge(null);
          setCoachQuote("Solid move. Keep coordinating your pieces toward key squares.");
        } else {
          setSquareBadge(null);
          setCoachQuote("Good! Watch what targets my pieces eye next.");
        }

        if (checkTerminal()) return true;
        setTimeout(() => requestCoachTurn(activeLevel), 320);
        return true;
      } catch {
        return false;
      }
    },
    [
      activeLevel,
      checkTerminal,
      coachThinking,
      gameStatus,
      humanColor,
      inGame,
      liveEvalCp,
      requestCoachTurn,
      soundEnabled,
    ]
  );

  // Worker & server response listener
  useEffect(() => {
    const applyCoachMove = (res: EngineMoveResult) => {
      setCoachThinking(false);

      if (gameStatus !== "active") return;
      const c = chessRef.current;
      if (c.turn() === humanColor) return;

      const played = c.move({
        from: res.from,
        to: res.to,
        promotion: (res.promotion as PieceSymbol) || "q",
      });
      if (!played) return;

      setFen(c.fen());
      setMoves(c.history());
      setLastMove({ from: played.from, to: played.to });
      setLiveEvalCp(res.evalCp);

      if (c.inCheck()) {
        playChessSound("check", soundEnabled);
        setCoachQuote("Check! Look carefully at every legal defense for your king.");
      } else if (played.captured) {
        playChessSound("capture", soundEnabled);
        setCoachQuote(`I captured on ${played.to}. Can you challenge my active piece?`);
      } else {
        playChessSound("move", soundEnabled);
      }

      checkTerminal();
    };

    applyCoachMoveRef.current = applyCoachMove;

    const worker = workerRef.current;
    if (!worker) return;

    const onMsg = (
      event: MessageEvent<{
        id: string;
        type: string;
        result?: EngineMoveResult;
      }>
    ) => {
      const msg = event.data;
      if (msg.type !== "bestMoveResult" || !msg.result) return;
      const res = msg.result;

      if (msg.id === pendingHintRef.current) {
        pendingHintRef.current = null;
        setHintArrows([
          { from: res.from, to: res.to, color: "rgba(129, 182, 76, 0.92)" },
        ]);
        setCoachQuote(
          `Hint: Consider ${res.san} — it activates your position cleanly.`
        );
        return;
      }

      if (msg.id !== pendingBotRef.current) return;
      pendingBotRef.current = null;
      applyCoachMove(res);
    };

    worker.addEventListener("message", onMsg);
    return () => worker.removeEventListener("message", onMsg);
  }, [checkTerminal, gameStatus, humanColor, soundEnabled]);

  const handleHint = () => {
    if (gameStatus !== "active") return;
    const reqId = `hint-${Date.now()}`;
    pendingHintRef.current = reqId;
    const fenSnapshot = chessRef.current.fen();

    void fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fen: fenSnapshot, depth: 12, multiPv: 1 }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((res: { bestFrom?: string; bestTo?: string; bestSan?: string } | null) => {
        if (pendingHintRef.current !== reqId) return;
        if (res?.bestFrom && res?.bestTo) {
          pendingHintRef.current = null;
          setHintArrows([
            { from: res.bestFrom, to: res.bestTo, color: "rgba(129, 182, 76, 0.92)" },
          ]);
          setCoachQuote(
            `Hint: Consider ${res.bestSan || res.bestTo} — it activates your position cleanly.`
          );
          return;
        }
        workerRef.current?.postMessage({
          id: reqId,
          type: "bestMove",
          fen: fenSnapshot,
          depth: 2,
          quiescence: true,
          blunderRate: 0,
        });
      })
      .catch(() => {
        workerRef.current?.postMessage({
          id: reqId,
          type: "bestMove",
          fen: fenSnapshot,
          depth: 2,
          quiescence: true,
          blunderRate: 0,
        });
      });
  };

  const handleTakeback = () => {
    if (!inGame || gameStatus !== "active" || coachThinking) return;
    const c = chessRef.current;
    if (c.history().length < 2) return;
    c.undo();
    c.undo();
    setFen(c.fen());
    setMoves(c.history());
    setLastMove(null);
    setHintArrows([]);
    setSquareBadge(null);
    setCoachQuote("Move taken back! Try a stronger continuation from here.");
  };

  const material = useMemo(() => computeMaterialSummary(fen), [fen]);
  const movePairs = useMemo(() => groupMovesIntoPairs(moves), [moves]);
  const opening = useMemo(() => detectOpening(moves), [moves]);
  const activeTurn = useMemo<Color>(() => {
    try {
      return new Chess(fen).turn();
    } catch {
      return "w";
    }
  }, [fen]);

  const evalWhitePct = useMemo(() => {
    const clamped = Math.max(-1000, Math.min(1000, liveEvalCp));
    return Math.max(5, Math.min(95, 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1)));
  }, [liveEvalCp]);

  const evalDisplay = useMemo(() => {
    const val = (liveEvalCp / 100).toFixed(1);
    return liveEvalCp > 0 ? `+${val}` : val;
  }, [liveEvalCp]);

  return (
    <div className="max-w-[1320px] mx-auto flex flex-col lg:flex-row items-start justify-center gap-5">
      {/* LEFT: VERTICAL EVAL BAR + BOARD */}
      <div className="flex items-stretch gap-2.5 w-full max-w-[740px] mx-auto lg:mx-0">
        {/* Chess.com Vertical Eval Bar */}
        <div className="w-6 rounded-[3px] overflow-hidden bg-[#262421] border border-white/10 flex flex-col my-[44px] relative shrink-0">
          <div
            style={{ height: `${100 - evalWhitePct}%` }}
            className="bg-[#403d39] transition-all duration-300 flex items-start justify-center pt-1"
          >
            {liveEvalCp < 0 && (
              <span className="text-[9px] font-bold text-white leading-none">{evalDisplay}</span>
            )}
          </div>
          <div
            style={{ height: `${evalWhitePct}%` }}
            className="bg-[#f0f0f0] transition-all duration-300 flex items-end justify-center pb-1"
          >
            {liveEvalCp >= 0 && (
              <span className="text-[9px] font-bold text-[#262421] leading-none">
                {(liveEvalCp / 100).toFixed(1)}
              </span>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              <PlayerBar
                name="Coach David"
                rating={activeLevel.rating}
                country="PL"
                avatarBg="#3a3733"
                avatarNode={<CoachAvatar className="w-full h-full" />}
                isTurn={inGame && gameStatus === "active" && activeTurn !== humanColor}
                capturedPieces={humanColor === "w" ? material.capturedByBlack : material.capturedByWhite}
                capturedColor={humanColor === "w" ? "w" : "b"}
                materialAdvantage={
                  humanColor === "w"
                    ? Math.max(0, -material.whiteAdvantage)
                    : Math.max(0, material.whiteAdvantage)
                }
                isBottom={false}
              />
            </div>
            {inGame && (
              <div className="flex items-center gap-1 shrink-0 pb-1">
                <button
                  type="button"
                  onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
                  title="Flip Board"
                  className="p-1.5 rounded hover:bg-white/10 text-white/60 hover:text-white transition"
                >
                  <FlipVertical2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSoundEnabled(!soundEnabled)}
                  title={soundEnabled ? "Mute Sounds" : "Enable Sounds"}
                  className="p-1.5 rounded hover:bg-white/10 text-white/60 hover:text-white transition"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-red-400" />
                  )}
                </button>
              </div>
            )}
          </div>

          <ChessBoard
            fen={fen}
            orientation={orientation}
            interactive={inGame && gameStatus === "active" && activeTurn === humanColor}
            allowedColor={humanColor}
            allowPremove={inGame && gameStatus === "active"}
            premove={premove}
            onPremoveChange={setPremove}
            lastMove={lastMove}
            arrows={hintArrows}
            squareBadge={squareBadge}
            onMove={executePlayerMove}
          />

          <PlayerBar
            name={user?.display_name || "Guest"}
            rating={user?.rapid_rating ?? 300}
            country={user?.country}
            avatarBg={user?.avatar_color || "#5c5955"}
            avatarUrl={user?.avatar_url}
            isTurn={inGame && gameStatus === "active" && activeTurn === humanColor}
            capturedPieces={humanColor === "w" ? material.capturedByWhite : material.capturedByBlack}
            capturedColor={humanColor === "w" ? "b" : "w"}
            materialAdvantage={
              humanColor === "w"
                ? Math.max(0, material.whiteAdvantage)
                : Math.max(0, -material.whiteAdvantage)
            }
            isBottom={true}
          />
        </div>
      </div>

      {/* RIGHT: PLAY COACH PANEL (Matches chess.com/play/coach) */}
      <div className="w-full lg:w-[460px] xl:w-[480px] shrink-0 bg-[#262421] rounded-[5px] shadow-2xl overflow-hidden flex flex-col min-h-[640px] lg:h-[calc(100vh-44px)]">
        {/* Header */}
        <div className="py-3 px-4 border-b border-white/5 flex items-center justify-between">
          <Link href="/play" className="text-xs font-semibold text-white/55 hover:text-white">
            &larr; Play
          </Link>
          <h1 className="text-[17px] font-bold text-white">Play Coach</h1>
          <span className="w-8" />
        </div>

        {/* Coach Speech Bubble */}
        <div className="p-4 border-b border-white/5 flex items-start gap-3">
          <CoachAvatar className="w-16 h-16 rounded-lg shadow shrink-0" />
          <div className="relative flex-1 bg-white text-[#262421] rounded-[8px] px-3.5 py-2.5 text-sm font-medium shadow">
            <span
              aria-hidden="true"
              className="absolute -left-1.5 top-4 w-3 h-3 bg-white rotate-45 rounded-[1px]"
            />
            <span className="relative z-10">
              {coachThinking ? "Coach David is evaluating your move..." : coachQuote}
            </span>
          </div>
        </div>

        {!inGame ? (
          <>
            {/* Pre-game Level Selection */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* Top Row: Selected Label + Play As */}
              <div className="flex items-center justify-between pb-1">
                <button
                  type="button"
                  onClick={() => setShowAllLevels((s) => !s)}
                  className="flex items-center gap-1.5 text-xs font-bold text-white/85 hover:text-white"
                >
                  <span>{activeLevel.label}</span>
                  {showAllLevels ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white/65">Play As:</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPreferredColor("w")}
                      className={`w-7 h-7 rounded-[3px] p-0.5 bg-[#ebecd0] flex items-center justify-center transition ${
                        preferredColor === "w"
                          ? "outline-2 outline-[#81b64c] outline-offset-1"
                          : "opacity-75 hover:opacity-100"
                      }`}
                      title="Play as White"
                    >
                      <ChessPiece type="k" color="w" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreferredColor("random")}
                      className={`w-7 h-7 rounded-[3px] bg-[#666460] text-white font-black text-xs flex items-center justify-center transition ${
                        preferredColor === "random"
                          ? "outline-2 outline-[#81b64c] outline-offset-1"
                          : "opacity-75 hover:opacity-100"
                      }`}
                      title="Random Side"
                    >
                      ?
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreferredColor("b")}
                      className={`w-7 h-7 rounded-[3px] p-0.5 bg-[#3a3834] border border-white/20 flex items-center justify-center transition ${
                        preferredColor === "b"
                          ? "outline-2 outline-[#81b64c] outline-offset-1"
                          : "opacity-75 hover:opacity-100"
                      }`}
                      title="Play as Black"
                    >
                      <ChessPiece type="k" color="b" />
                    </button>
                  </div>
                </div>
              </div>

              {/* 3 Primary Level Cards */}
              <div className="space-y-2">
                {COACH_LEVELS.filter((l) => l.primary).map((lvl) => {
                  const selected = selectedLevelId === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setSelectedLevelId(lvl.id)}
                      className={`w-full text-left rounded-[8px] px-4 py-3.5 transition border ${
                        selected
                          ? "bg-white/[0.08] border-[#81b64c]"
                          : "bg-white/[0.04] border-white/5 hover:bg-white/[0.07]"
                      }`}
                    >
                      <p className="text-[15px] font-bold text-white">{lvl.label}</p>
                      {lvl.description && (
                        <p className="text-xs text-white/60 mt-0.5">{lvl.description}</p>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* More Levels / Hide Levels Toggle */}
              <button
                type="button"
                onClick={() => setShowAllLevels((s) => !s)}
                className="w-full py-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-white/75 hover:text-white transition"
              >
                <span>{showAllLevels ? "Hide Levels" : "More Levels"}</span>
                {showAllLevels ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {showAllLevels && (
                <div className="space-y-2 pb-1">
                  {COACH_LEVELS.filter((l) => !l.primary).map((lvl) => {
                    const selected = selectedLevelId === lvl.id;
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => setSelectedLevelId(lvl.id)}
                        className={`w-full text-left rounded-[6px] px-4 py-3 text-[13px] font-bold transition border ${
                          selected
                            ? "bg-white/[0.1] border-[#81b64c] text-white"
                            : "bg-[#312e2b] border-white/5 text-white/90 hover:bg-white/[0.08]"
                        }`}
                      >
                        {lvl.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Green Play CTA */}
            <div className="p-3 border-t border-white/10 bg-[#21201d]">
              <button
                type="button"
                onClick={startCoachGame}
                className="chess-btn-green w-full h-14 rounded-[10px] text-[22px] font-extrabold"
              >
                Play
              </button>
            </div>
          </>
        ) : (
          /* Active Coach Match Controls */
          <div className="flex-1 flex flex-col justify-between overflow-hidden">
            <div className="px-4 py-2 bg-black/20 border-b border-white/5 text-xs text-white/65 flex items-center justify-between">
              <span className="truncate font-semibold">{opening.name}</span>
              <span className="font-mono text-white/80">{activeLevel.label}</span>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3">
              {movePairs.length === 0 ? (
                <p className="text-xs text-white/45 text-center py-6">
                  Make your first move on the board to begin coaching.
                </p>
              ) : (
                <div className="grid grid-cols-[36px_1fr_1fr] gap-y-1 text-xs">
                  {movePairs.map((pair) => (
                    <React.Fragment key={pair.moveNumber}>
                      <span className="text-white/45 font-mono py-1">{pair.moveNumber}.</span>
                      <span className="px-2 py-1 font-semibold text-white">
                        {pair.white?.san || ""}
                      </span>
                      <span className="px-2 py-1 font-semibold text-white/80">
                        {pair.black?.san || ""}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>

            {gameStatus === "finished" && result && (
              <div className="mx-3 mb-2 p-3 rounded-lg bg-[#21201d] border border-white/10 text-center space-y-2">
                <p className="text-sm font-extrabold text-white">
                  {result} • {termination}
                </p>
                {(postGameReviewLoading || postGameReview) && (
                  <div className="bg-black/30 border border-white/10 rounded-lg p-2 space-y-1.5">
                    {postGameReviewLoading ? (
                      <p className="text-center text-[11px] text-white/75 animate-pulse font-semibold py-0.5">
                        Reviewing your game...
                      </p>
                    ) : postGameReview ? (
                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="bg-white/10 rounded py-1.5 px-2 space-y-0.5">
                          <span className="text-[10px] uppercase font-bold text-white/60 block">
                            White Accuracy
                          </span>
                          <span className="font-mono text-sm font-black text-white block leading-tight">
                            {postGameReview.whiteAccuracy}%
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px]">
                            <span className="text-white/55">Game Rating</span>
                            <span className="px-1.5 py-0.5 rounded bg-white text-[#262421] font-mono font-black leading-none">
                              {postGameReview.whiteGameRating}
                            </span>
                          </span>
                        </div>
                        <div className="bg-black/40 border border-white/10 rounded py-1.5 px-2 space-y-0.5">
                          <span className="text-[10px] uppercase font-bold text-white/60 block">
                            Black Accuracy
                          </span>
                          <span className="font-mono text-sm font-black text-white block leading-tight">
                            {postGameReview.blackAccuracy}%
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px]">
                            <span className="text-white/55">Game Rating</span>
                            <span className="px-1.5 py-0.5 rounded bg-[#1b1a18] border border-white/20 text-white font-mono font-black leading-none">
                              {postGameReview.blackGameRating}
                            </span>
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
                <div className="flex gap-2">
                  <Link
                    href={savedGameId ? `/analysis?gameId=${savedGameId}` : "/analysis"}
                    className="chess-btn-green flex-1 py-2 rounded-[6px] text-xs flex items-center justify-center gap-1.5"
                  >
                    <LineChart className="w-3.5 h-3.5" />
                    <span>Game Review</span>
                  </Link>
                  <button
                    type="button"
                    onClick={startCoachGame}
                    className="chess-btn-secondary flex-1 py-2 rounded-[6px] text-xs"
                  >
                    Play Again
                  </button>
                </div>
              </div>
            )}

            <div className="p-3 border-t border-white/10 bg-[#21201d] grid grid-cols-4 gap-2 text-xs">
              <button
                type="button"
                onClick={handleHint}
                disabled={gameStatus !== "active"}
                className="chess-btn-secondary py-2.5 rounded-[6px] flex items-center justify-center gap-1 disabled:opacity-40"
              >
                <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                <span>Hint</span>
              </button>
              <button
                type="button"
                onClick={handleTakeback}
                disabled={gameStatus !== "active" || moves.length < 2}
                className="chess-btn-secondary py-2.5 rounded-[6px] flex items-center justify-center gap-1 disabled:opacity-40"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={() => setInGame(false)}
                className="chess-btn-secondary py-2.5 rounded-[6px] flex items-center justify-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Levels</span>
              </button>
              <button
                type="button"
                disabled={gameStatus !== "active"}
                onClick={() =>
                  finishGame(humanColor === "w" ? "0-1" : "1-0", "Resignation")
                }
                className="chess-btn-secondary py-2.5 rounded-[6px] flex items-center justify-center gap-1 disabled:opacity-40"
              >
                <Flag className="w-3.5 h-3.5 text-red-400" />
                <span>Resign</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

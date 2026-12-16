"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Chess, Color, PieceSymbol } from "chess.js";
import {
  Check,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Crown,
  Download,
  Flag,
  FlipVertical2,
  Handshake,
  Lightbulb,
  LineChart,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BoardArrow, ChessBoard, PremoveSpec } from "@/components/ChessBoard";
import { PlayerBar, DefaultPawnAvatar } from "@/components/PlayerBar";
import { ChessPiece } from "@/components/ChessPiece";
import { BotAvatar } from "@/components/BotAvatar";
import { CountryFlag } from "@/components/CountryFlag";
import {
  ArchiveFolderIcon,
  BotHeadIcon,
  CoachAvatar,
  CommunityNavIcon,
  HandshakeBadgeIcon,
  LightningBoltIcon,
  MedalBadgeIcon,
  PlayNavIcon,
  StatsChartIcon,
} from "@/components/ChessIcons";
import { LobbyState, PlayOnlinePanel } from "@/components/PlayOnlinePanel";
import { useApp } from "@/components/AppProvider";
import {
  BOTS,
  BOT_TIERS,
  BotProfile,
  BotTier,
  ENGINE_BOTS,
  getBotById,
} from "@/lib/bots";
import { computeMaterialSummary, groupMovesIntoPairs } from "@/lib/chess-helpers";
import { detectOpening } from "@/lib/openings";
import {
  RichGameSummary,
  autoReviewFinishedGame,
  evaluateHintPosition,
  patchGameAccuracy,
  requestClientBotMove,
  saveCachedGameReview,
} from "@/lib/stockfish-review";
import { playChessSound } from "@/lib/sounds";
import { copyTextSafe } from "@/lib/clipboard";
import { waitForFirebaseAuthUser } from "@/lib/firebase";
import type { EngineMoveResult } from "@/lib/engine";
import { FriendRecord, GameRecord, UserRecord } from "@/types/models";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  addFriendByUsername,
  getFriendsList,
  getGamesList,
  getLeaderboard,
  saveGameRecord,
} from "@/lib/firestore-db";
import {
  acceptOnlineDraw,
  applyMyOnlineEloIfNeeded,
  claimOnlineTimeout,
  computeLiveClocks,
  createOnlineRoom,
  declineOnlineDraw,
  findOrCreateQuickMatch,
  getClientPlayerKey,
  getShareableOnlineRoomUrl,
  getStoredGuestPlayerKey,
  joinOnlineRoom,
  makeOnlineMove,
  offerOnlineDraw,
  OnlineRoomDoc,
  resignOnlineGame,
  sendOnlineChat,
  subscribeLobby,
  subscribeRoom,
  voteOnlineRematch,
} from "@/lib/firestore-rooms";

export type PlayViewMode = "hub" | "online" | "bot" | "local";
type TimeControl =
  | "untimed"
  | "1+0"
  | "1+1"
  | "2+1"
  | "3+0"
  | "3+2"
  | "5+0"
  | "10+0"
  | "10+5"
  | "15+10"
  | "30+0"
  | "45+45"
  | "1d"
  | "2d"
  | "3d"
  | "7d"
  | "14d";

const TIME_PRESETS: Array<{
  id: TimeControl;
  label: string;
  group: "Bullet" | "Blitz" | "Rapid";
  baseMs: number;
  incMs: number;
}> = [
  { id: "1+0", label: "1 min", group: "Bullet", baseMs: 60_000, incMs: 0 },
  { id: "1+1", label: "1 + 1", group: "Bullet", baseMs: 60_000, incMs: 1_000 },
  { id: "2+1", label: "2 + 1", group: "Bullet", baseMs: 120_000, incMs: 1_000 },
  { id: "3+0", label: "3 min", group: "Blitz", baseMs: 180_000, incMs: 0 },
  { id: "3+2", label: "3 + 2", group: "Blitz", baseMs: 180_000, incMs: 2_000 },
  { id: "5+0", label: "5 min", group: "Blitz", baseMs: 300_000, incMs: 0 },
  { id: "10+0", label: "10 min", group: "Rapid", baseMs: 600_000, incMs: 0 },
  { id: "10+5", label: "10 + 5", group: "Rapid", baseMs: 600_000, incMs: 5_000 },
  { id: "15+10", label: "15 + 10", group: "Rapid", baseMs: 900_000, incMs: 10_000 },
];

type OnlineRoomState = OnlineRoomDoc;

function getTcConfig(tc: string) {
  if (tc === "untimed") return { id: "untimed" as TimeControl, label: "No Timer", group: "Rapid" as const, baseMs: 0, incMs: 0 };
  if (tc === "30+0") return { id: "30+0" as TimeControl, label: "30 min", group: "Rapid" as const, baseMs: 1_800_000, incMs: 0 };
  if (tc === "45+45") return { id: "45+45" as TimeControl, label: "45 | 45", group: "Rapid" as const, baseMs: 2_700_000, incMs: 45_000 };
  return TIME_PRESETS.find((t) => t.id === tc) || TIME_PRESETS[6];
}

export function PlayWorkspace({ defaultView = "hub" }: { defaultView?: PlayViewMode }) {
  const searchParams = useSearchParams();
  const urlMode = searchParams.get("mode") as PlayViewMode | null;
  const urlRoom = searchParams.get("room");
  const urlBot = searchParams.get("bot");
  const urlTc = searchParams.get("tc") as TimeControl | null;
  const urlFriend = searchParams.get("friend") === "1";

  const {
    user,
    loadingUser,
    setUser,
    refreshUser,
    soundEnabled,
    setSoundEnabled,
    defeatedBots,
    markBotDefeated,
  } = useApp();

  const initialMode: PlayViewMode = urlRoom
    ? "online"
    : urlBot
      ? "bot"
      : urlMode && ["hub", "online", "bot", "local"].includes(urlMode)
        ? urlMode
        : defaultView;

  const [mode, setMode] = useState<PlayViewMode>(initialMode);

  // Sync mode when query param changes
  const [prevUrlKey, setPrevUrlKey] = useState(`${defaultView}|${urlMode}|${urlRoom}|${urlBot}`);
  const curUrlKey = `${defaultView}|${urlMode}|${urlRoom}|${urlBot}`;

  // Online Lobby state
  const [ratedMatch, setRatedMatch] = useState(true);
  const [timeControl, setTimeControl] = useState<string>(
    urlTc || (defaultView === "bot" ? "untimed" : "10+0")
  );
  const [recentGames, setRecentGames] = useState<GameRecord[]>([]);
  const [topPlayers, setTopPlayers] = useState<UserRecord[]>([]);
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [lobbyState, setLobbyState] = useState<LobbyState>({
    playingCount: 0,
    gamesToday: 0,
    activeRooms: [],
  });

  // Bot Pre-game vs Active state (matches chess.com/play/computer two-stage panel!)
  const [selectedBotId, setSelectedBotId] = useState<string>(urlBot || "martin");
  const [expandedTier, setExpandedTier] = useState<BotTier | null>("Custom Engine");
  const [botOptionsOpen, setBotOptionsOpen] = useState(false);
  const [botChatEnabled, setBotChatEnabled] = useState(true);
  const [botEvalBarEnabled, setBotEvalBarEnabled] = useState(false);
  const [botInGame, setBotInGame] = useState(Boolean(urlBot));
  const [preferredColor, setPreferredColor] = useState<"w" | "b" | "random">("w");
  const [autoFlipLocal, setAutoFlipLocal] = useState(false);

  // Chess state for Bot & Local
  const chessRef = useRef<Chess>(new Chess());
  const [fen, setFen] = useState(() => new Chess().fen());
  const [moves, setMoves] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [humanColor, setHumanColor] = useState<Color>("w");
  const [orientation, setOrientation] = useState<Color>("w");
  const [gameStatus, setGameStatus] = useState<"active" | "finished">("active");
  const [result, setResult] = useState<"1-0" | "0-1" | "1/2-1/2" | null>(null);
  const [termination, setTermination] = useState<string | null>(null);
  const [savedGameId, setSavedGameId] = useState<string | null>(null);
  const [ratingDelta, setRatingDelta] = useState<number | null>(null);
  const [showGameOverModal, setShowGameOverModal] = useState(false);
  const [postGameReview, setPostGameReview] = useState<RichGameSummary | null>(null);
  const [postGameReviewLoading, setPostGameReviewLoading] = useState(false);
  const reviewGenRef = useRef(0);
  const [previewPly, setPreviewPly] = useState<number | null>(null);
  const [premove, setPremove] = useState<PremoveSpec | null>(null);

  // Clocks & Bot quotes
  const [whiteClockMs, setWhiteClockMs] = useState<number | null>(() =>
    initialMode === "bot" && !urlTc ? null : 600_000
  );
  const [blackClockMs, setBlackClockMs] = useState<number | null>(() =>
    initialMode === "bot" && !urlTc ? null : 600_000
  );
  const [botQuote, setBotQuote] = useState<string>(() =>
    getBotById(urlBot || "martin").quotes.start
  );
  const [botThinking, setBotThinking] = useState(false);
  const [hintArrows, setHintArrows] = useState<BoardArrow[]>([]);
  const [liveEvalCp, setLiveEvalCp] = useState(20);

  // Worker
  const workerRef = useRef<Worker | null>(null);
  const pendingBotRef = useRef<string | null>(null);
  const pendingHintRef = useRef<string | null>(null);

  // Online Firestore room state
  const [onlinePreferredColor, setOnlinePreferredColor] = useState<"w" | "b" | "random">("w");
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(urlRoom ? urlRoom.toUpperCase() : null);
  const wsConnected = mode === "online" && isFirebaseConfigured();
  const [onlineSearching, setOnlineSearching] = useState(false);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomState | null>(null);
  const prevRoomRef = useRef<OnlineRoomState | null>(null);
  const autoJoinedRoomRef = useRef<string | null>(null);
  const timeoutClaimedRef = useRef<string | null>(null);
  const [myOnlineColor, setMyOnlineColor] = useState<Color | "spectator">("w");
  const [joinCodeInput, setJoinCodeInput] = useState(urlRoom || "");
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);

  const activeBot: BotProfile = useMemo(() => getBotById(selectedBotId), [selectedBotId]);

  useEffect(() => {
    if (curUrlKey !== prevUrlKey) {
      queueMicrotask(() => {
        setPrevUrlKey(curUrlKey);
        setMode(initialMode);
      });
    }
  }, [curUrlKey, initialMode, prevUrlKey]);

  useEffect(() => {
    const worker = new Worker(
      new URL("../workers/engine.worker.ts", import.meta.url)
    );
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [setBotThinking]);

  // Load Online Games, Players & Friends data
  useEffect(() => {
    if (mode !== "online") return;
    getGamesList({ limitCount: 20, viewerUid: user?.id ?? null })
      .then((games) => setRecentGames(games))
      .catch(() => {});
    getLeaderboard("rapid")
      .then((players) => setTopPlayers(players))
      .catch(() => {});
    if (user?.id) {
      getFriendsList(user.id)
        .then((list) => setFriends(list))
        .catch(() => {});
    } else {
      queueMicrotask(() => setFriends([]));
    }
  }, [mode, user?.id]);

  const persistOfflineGame = useCallback(
    async (
      finalResult: "1-0" | "0-1" | "1/2-1/2",
      term: string,
      currentMode: PlayViewMode,
      hColor: Color
    ) => {
      const c = chessRef.current;
      const sans = c.history();
      const op = detectOpening(sans);
      const tcCfg = getTcConfig(timeControl);

      const whiteName =
        currentMode === "bot"
          ? hColor === "w"
            ? user?.display_name || "You"
            : activeBot.name
          : "Player 1 (White)";
      const blackName =
        currentMode === "bot"
          ? hColor === "b"
            ? user?.display_name || "You"
            : activeBot.name
          : "Player 2 (Black)";

      const whiteRating =
        currentMode === "bot"
          ? hColor === "w"
            ? user?.rapid_rating ?? 300
            : activeBot.rating
          : 300;
      const blackRating =
        currentMode === "bot"
          ? hColor === "b"
            ? user?.rapid_rating ?? 300
            : activeBot.rating
          : 300;

      try {
        const res = await saveGameRecord(
          {
            whiteName,
            blackName,
            whiteRating,
            blackRating,
            mode: currentMode === "bot" ? "bot" : "local",
            timeControl: tcCfg.id,
            result: finalResult,
            termination: term,
            pgn: c.pgn() || "*",
            finalFen: c.fen(),
            movesCount: sans.length,
            openingName: op.name,
            humanColor: hColor,
            rated: currentMode === "bot",
          },
          user
        );
        if (res.game?.id) setSavedGameId(res.game.id);
        if (typeof res.ratingDelta === "number") setRatingDelta(res.ratingDelta);
        if (res.user) setUser(res.user);
      } catch {
        // ignore
      }
    },
    [activeBot, setRatingDelta, setSavedGameId, setUser, timeControl, user]
  );

  const finishOfflineGame = useCallback(
    (finalResult: "1-0" | "0-1" | "1/2-1/2", term: string) => {
      setGameStatus("finished");
      setResult(finalResult);
      setTermination(term);
      setBotThinking(false);
      setPremove(null);
      setShowGameOverModal(true);
      playChessSound("end", soundEnabled);

      if (mode === "bot") {
        const botWon =
          (humanColor === "w" && finalResult === "0-1") ||
          (humanColor === "b" && finalResult === "1-0");
        const humanWon =
          (humanColor === "w" && finalResult === "1-0") ||
          (humanColor === "b" && finalResult === "0-1");
        if (botWon) setBotQuote(activeBot.quotes.win);
        else if (humanWon) {
          setBotQuote(activeBot.quotes.lose);
          markBotDefeated(activeBot.id);
        }
      }

      if (chessRef.current.history().length > 0) {
        persistOfflineGame(finalResult, term, mode, humanColor);
      }
      const sans = chessRef.current.history();
      if (sans.length >= 2) {
        const gen = ++reviewGenRef.current;
        setPostGameReview(null);
        setPostGameReviewLoading(true);
        const wRat =
          mode === "bot"
            ? humanColor === "w"
              ? user?.rapid_rating ?? 1200
              : activeBot.rating
            : 1200;
        const bRat =
          mode === "bot"
            ? humanColor === "b"
              ? user?.rapid_rating ?? 1200
              : activeBot.rating
            : 1200;
        void autoReviewFinishedGame({
          sans,
          whiteRating: wRat,
          blackRating: bRat,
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
    [
      activeBot,
      humanColor,
      markBotDefeated,
      mode,
      persistOfflineGame,
      setBotQuote,
      setBotThinking,
      setGameStatus,
      setPostGameReview,
      setPostGameReviewLoading,
      setPremove,
      setResult,
      setShowGameOverModal,
      setTermination,
      soundEnabled,
      user?.rapid_rating,
    ]
  );

  const playSoundForMove = useCallback(
    (san: string, captured?: string, promotion?: string) => {
      if (san.includes("#") || san.includes("+")) {
        playChessSound("check", soundEnabled);
      } else if (san === "O-O" || san === "O-O-O") {
        playChessSound("castle", soundEnabled);
      } else if (promotion) {
        playChessSound("promote", soundEnabled);
      } else if (captured) {
        playChessSound("capture", soundEnabled);
      } else {
        playChessSound("move", soundEnabled);
      }
    },
    [soundEnabled]
  );

  const applyBotMoveRef = useRef<(moveRes: EngineMoveResult) => void>(() => {});

  const triggerBotTurn = useCallback((bot: BotProfile, hColor: Color) => {
    const c = chessRef.current;
    if (c.isGameOver() || c.turn() === hColor) return;

    setBotThinking(true);
    const reqId = `bot-${Date.now()}`;
    pendingBotRef.current = reqId;
    const fenSnapshot = c.fen();

    const customEngineMap: Record<string, "anirudh-v1" | "anirudh-v2" | "anirudh-v3"> = {
      anirudh_chess_v1: "anirudh-v1",
      anirudh_chess_v2: "anirudh-v2",
      anirudh_chess_v3: "anirudh-v3",
    };
    const customEngine = customEngineMap[bot.id];
    if (customEngine) {
      if (workerRef.current) {
        workerRef.current.postMessage({
          id: reqId,
          type: "bestMove",
          engine: customEngine,
          fen: fenSnapshot,
          depth: bot.depth,
        });
      } else {
        pendingBotRef.current = null;
        setBotThinking(false);
      }
      return;
    }

    void requestClientBotMove(fenSnapshot, bot.rating, bot.blunderRate).then(
      (serverRes) => {
        if (pendingBotRef.current !== reqId) return;
        if (serverRes) {
          pendingBotRef.current = null;
          applyBotMoveRef.current({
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
            depth: bot.depth,
            quiescence: bot.quiescence,
            blunderRate: bot.blunderRate,
          });
        } else {
          pendingBotRef.current = null;
          setBotThinking(false);
        }
      }
    );
  }, [setBotThinking]);

  const executeOfflinePlayerMove = useCallback(
    (from: string, to: string, promotion?: PieceSymbol) => {
      if (gameStatus !== "active" || previewPly !== null) return false;
      const c = chessRef.current;
      if (mode === "bot" && c.turn() !== humanColor) return false;

      let moved;
      try {
        moved = c.move({ from, to, promotion: promotion || "q" });
      } catch {
        return false;
      }
      if (!moved) return false;

      setFen(c.fen());
      setMoves(c.history());
      setLastMove({ from: moved.from, to: moved.to });
      setHintArrows([]);
      playSoundForMove(moved.san, moved.captured, moved.promotion);

      const tcCfg = getTcConfig(timeControl);
      if (tcCfg.incMs > 0) {
        if (moved.color === "w") {
          setWhiteClockMs((prev) => (prev !== null ? prev + tcCfg.incMs : null));
        } else {
          setBlackClockMs((prev) => (prev !== null ? prev + tcCfg.incMs : null));
        }
      }

      if (mode === "local" && autoFlipLocal && !c.isGameOver()) {
        setOrientation(c.turn());
      }

      if (c.isCheckmate()) {
        finishOfflineGame(moved.color === "w" ? "1-0" : "0-1", "checkmate");
        return true;
      }
      if (c.isStalemate()) {
        finishOfflineGame("1/2-1/2", "stalemate");
        return true;
      }
      if (c.isDraw()) {
        finishOfflineGame("1/2-1/2", "draw");
        return true;
      }

      if (mode === "bot") {
        triggerBotTurn(activeBot, humanColor);
      }
      return true;
    },
    [
      activeBot,
      autoFlipLocal,
      finishOfflineGame,
      gameStatus,
      humanColor,
      mode,
      playSoundForMove,
      previewPly,
      setBlackClockMs,
      setFen,
      setHintArrows,
      setLastMove,
      setMoves,
      setOrientation,
      setWhiteClockMs,
      timeControl,
      triggerBotTurn,
    ]
  );

  // Worker & server response handler (also auto-executes queued premove!)
  useEffect(() => {
    const applyBotMove = (moveRes: EngineMoveResult) => {
      setLiveEvalCp(moveRes.evalCp);
      setTimeout(() => {
        const c = chessRef.current;
        if (c.isGameOver()) {
          setBotThinking(false);
          return;
        }
        try {
          const moved = c.move({
            from: moveRes.from,
            to: moveRes.to,
            promotion: (moveRes.promotion as PieceSymbol) || "q",
          });
          if (moved) {
            setFen(c.fen());
            setMoves(c.history());
            setLastMove({ from: moved.from, to: moved.to });
            setPreviewPly(null);
            setHintArrows([]);
            playSoundForMove(moved.san, moved.captured, moved.promotion);

            if (c.inCheck()) setBotQuote(activeBot.quotes.check);
            else if (moved.captured) setBotQuote(activeBot.quotes.capture);

            const tcCfg = getTcConfig(timeControl);
            if (tcCfg.incMs > 0) {
              if (moved.color === "w") {
                setWhiteClockMs((prev) => (prev !== null ? prev + tcCfg.incMs : null));
              } else {
                setBlackClockMs((prev) => (prev !== null ? prev + tcCfg.incMs : null));
              }
            }

            if (c.isCheckmate()) {
              finishOfflineGame(moved.color === "w" ? "1-0" : "0-1", "checkmate");
              return;
            }
            if (c.isStalemate()) {
              finishOfflineGame("1/2-1/2", "stalemate");
              return;
            }
            if (c.isDraw()) {
              finishOfflineGame("1/2-1/2", "draw");
              return;
            }

            // Execute queued premove if legal
            setPremove((pm) => {
              if (pm) {
                setTimeout(() => {
                  executeOfflinePlayerMove(pm.from, pm.to, "q");
                }, 60);
              }
              return null;
            });
          }
        } finally {
          setBotThinking(false);
        }
      }, 90);
    };

    applyBotMoveRef.current = applyBotMove;

    const worker = workerRef.current;
    if (!worker) return;

    const handler = (
      event: MessageEvent<{
        id: string;
        type: "bestMoveResult";
        result: EngineMoveResult | null;
      }>
    ) => {
      const msg = event.data;
      if (msg.type !== "bestMoveResult") return;

      if (msg.id === pendingHintRef.current) {
        pendingHintRef.current = null;
        if (msg.result) {
          setHintArrows([
            {
              from: msg.result.from,
              to: msg.result.to,
              color: "rgba(129, 182, 76, 0.92)",
            },
          ]);
        }
        return;
      }

      if (msg.id === pendingBotRef.current) {
        pendingBotRef.current = null;
        if (msg.result) {
          applyBotMove(msg.result);
        } else {
          setBotThinking(false);
        }
      }
    };

    worker.addEventListener("message", handler);
    return () => worker.removeEventListener("message", handler);
  }, [
    activeBot,
    executeOfflinePlayerMove,
    finishOfflineGame,
    playSoundForMove,
    timeControl,
  ]);

  const startNewOfflineGame = useCallback(
    (targetMode: PlayViewMode = mode, targetBotId = selectedBotId) => {
      const c = new Chess();
      chessRef.current = c;
      pendingBotRef.current = null;
      pendingHintRef.current = null;

      let chosenColor: Color = "w";
      if (targetMode === "bot") {
        if (preferredColor === "b") chosenColor = "b";
        else if (preferredColor === "random") chosenColor = Math.random() < 0.5 ? "w" : "b";
      }

      const tcCfg = getTcConfig(timeControl);
      const base = tcCfg.baseMs > 0 ? tcCfg.baseMs : null;

      const bot = getBotById(targetBotId);
      setHumanColor(chosenColor);
      setOrientation(chosenColor);
      setFen(c.fen());
      setMoves([]);
      setLastMove(null);
      setPreviewPly(null);
      setPremove(null);
      setGameStatus("active");
      setResult(null);
      setTermination(null);
      setSavedGameId(null);
      setRatingDelta(null);
      setShowGameOverModal(false);
      reviewGenRef.current++;
      setPostGameReview(null);
      setPostGameReviewLoading(false);
      setWhiteClockMs(base);
      setBlackClockMs(base);
      setHintArrows([]);
      setLiveEvalCp(20);
      setBotThinking(false);
      setBotQuote(bot.quotes.start);
      if (targetMode === "bot") setBotInGame(true);
      playChessSound("start", soundEnabled);

      if (targetMode === "bot" && chosenColor === "b") {
        setTimeout(() => triggerBotTurn(bot, "b"), 350);
      }
    },
    [
      mode,
      preferredColor,
      selectedBotId,
      setBlackClockMs,
      setBotInGame,
      setBotQuote,
      setBotThinking,
      setFen,
      setGameStatus,
      setHintArrows,
      setHumanColor,
      setLastMove,
      setLiveEvalCp,
      setMoves,
      setOrientation,
      setPostGameReview,
      setPostGameReviewLoading,
      setPremove,
      setPreviewPly,
      setRatingDelta,
      setResult,
      setSavedGameId,
      setShowGameOverModal,
      setTermination,
      setWhiteClockMs,
      soundEnabled,
      timeControl,
      triggerBotTurn,
    ]
  );

  // Offline clocks
  useEffect(() => {
    if (mode === "online" || mode === "hub" || gameStatus !== "active") return;
    if (whiteClockMs === null || blackClockMs === null) return;
    if (moves.length === 0) return;

    const interval = setInterval(() => {
      const turn = chessRef.current.turn();
      if (turn === "w") {
        setWhiteClockMs((prev) => {
          if (prev === null) return null;
          const next = Math.max(0, prev - 200);
          if (next <= 0) finishOfflineGame("0-1", "timeout");
          return next;
        });
      } else {
        setBlackClockMs((prev) => {
          if (prev === null) return null;
          const next = Math.max(0, prev - 200);
          if (next <= 0) finishOfflineGame("1-0", "timeout");
          return next;
        });
      }
    }, 200);

    return () => clearInterval(interval);
  }, [blackClockMs, finishOfflineGame, gameStatus, mode, moves.length, whiteClockMs]);

  // Firestore Lobby + URL room join setup for Online Mode
  useEffect(() => {
    if (mode !== "online") return;

    const configured = isFirebaseConfigured();
    if (!configured) {
      queueMicrotask(() =>
        setOnlineError("Firebase is not configured. Sign in or set NEXT_PUBLIC_FIREBASE_* keys.")
      );
      return;
    }

    const unsubLobby = subscribeLobby((lobby) => {
      setLobbyState(lobby);
    });

    let active = true;
    if (urlRoom && !loadingUser) {
      const normalizedUrlRoom = urlRoom.trim().toUpperCase();
      if (autoJoinedRoomRef.current !== normalizedUrlRoom) {
        autoJoinedRoomRef.current = normalizedUrlRoom;
        void waitForFirebaseAuthUser().then(async () => {
          if (!active) return;
          const res = await joinOnlineRoom(normalizedUrlRoom, user);
          if (!active) return;
          if (!res.ok) {
            setOnlineError(res.error);
          } else {
            setOnlineError(null);
            setPreviewPly(null);
            setShowGameOverModal(false);
            setPremove(null);
            setActiveRoomCode(res.code);
            setMyOnlineColor(res.color);
            if (res.color === "w" || res.color === "b") setOrientation(res.color);
          }
        });
      }
    }

    return () => {
      active = false;
      unsubLobby();
    };
  }, [loadingUser, mode, urlRoom, user]);

  // Firestore real-time subscription to active room
  useEffect(() => {
    if (mode !== "online" || !activeRoomCode) {
      prevRoomRef.current = null;
      timeoutClaimedRef.current = null;
      queueMicrotask(() => setOnlineRoom(null));
      return;
    }

    const unsub = subscribeRoom(activeRoomCode, (room) => {
      if (!room) {
        setOnlineRoom(null);
        prevRoomRef.current = null;
        return;
      }

      const myKey = getClientPlayerKey(user);
      const guestKey = getStoredGuestPlayerKey();
      let detectedColor: Color | "spectator" = "spectator";
      if (
        room.white?.playerKey === myKey ||
        (user && room.white?.uid === user.id) ||
        (!room.white?.uid && guestKey && room.white?.playerKey === guestKey)
      ) {
        detectedColor = "w";
      } else if (
        room.black?.playerKey === myKey ||
        (user && room.black?.uid === user.id) ||
        (!room.black?.uid && guestKey && room.black?.playerKey === guestKey)
      ) {
        detectedColor = "b";
      }
      setMyOnlineColor(detectedColor);

      const prev = prevRoomRef.current;
      if (!prev && (detectedColor === "w" || detectedColor === "b")) {
        setOrientation(detectedColor);
      }

      const { whiteMs, blackMs } = computeLiveClocks(room);
      const synced: OnlineRoomState = {
        ...room,
        white: room.white ? { ...room.white, remainingMs: Math.round(whiteMs) } : null,
        black: room.black ? { ...room.black, remainingMs: Math.round(blackMs) } : null,
      };

      if (prev && synced.moves.length > prev.moves.length) {
        const lastSan = synced.moves[synced.moves.length - 1];
        playSoundForMove(lastSan, lastSan.includes("x") ? "p" : undefined);
        setPreviewPly(null);
        setOnlineError(null);
      }

      if (!prev && synced.status === "active") {
        setOnlineSearching(false);
        playChessSound("start", soundEnabled);
      } else if (prev?.status === "waiting" && synced.status === "active") {
        setOnlineSearching(false);
        playChessSound("start", soundEnabled);
      }

      if (prev && prev.status === "finished" && synced.status === "active") {
        setShowGameOverModal(false);
        setRatingDelta(null);
        timeoutClaimedRef.current = null;
        reviewGenRef.current++;
        setPostGameReview(null);
        setPostGameReviewLoading(false);
      }

      if (prev && prev.status !== "finished" && synced.status === "finished") {
        playChessSound("end", soundEnabled);
        setShowGameOverModal(true);
        void applyMyOnlineEloIfNeeded(synced, user).then((eloRes) => {
          if (typeof eloRes.delta === "number") {
            setRatingDelta(eloRes.delta);
          }
          return refreshUser();
        });
        if (synced.moves.length >= 2) {
          const gen = ++reviewGenRef.current;
          setPostGameReview(null);
          setPostGameReviewLoading(true);
          void autoReviewFinishedGame({
            sans: synced.moves,
            gameId: synced.savedGameId ?? null,
            whiteRating: synced.white?.rating ?? null,
            blackRating: synced.black?.rating ?? null,
            depth: 14,
            isCancelled: () => reviewGenRef.current !== gen,
          }).then((summary) => {
            if (reviewGenRef.current === gen) {
              setPostGameReview(summary);
              setPostGameReviewLoading(false);
            }
          });
        }
      }

      prevRoomRef.current = synced;
      setOnlineRoom(synced);
    });

    return () => unsub();
  }, [activeRoomCode, mode, playSoundForMove, refreshUser, soundEnabled, user]);

  const onlineCode = onlineRoom?.code;
  const onlineStatus = onlineRoom?.status;
  const onlineTurn = onlineRoom?.turn;
  const onlineClockStarted = onlineRoom?.clockStarted;
  const onlineMovesLen = onlineRoom?.moves.length ?? 0;

  const submitOnlineMove = useCallback(
    (roomSnapshot: OnlineRoomState, from: string, to: string, promotion: PieceSymbol = "q"): boolean => {
      if (roomSnapshot.status !== "active" || previewPly !== null) return false;
      if (myOnlineColor !== roomSnapshot.turn) return false;

      let localChess: Chess;
      let moved;
      try {
        localChess = new Chess(roomSnapshot.fen);
        moved = localChess.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!moved) return false;

      setOnlineError(null);
      setPremove(null);

      // Optimistic local update for zero-lag piece movement; Firestore snapshot keeps authoritative state.
      const nextMoves = [...(roomSnapshot.moves || []), moved.san];
      const nextStatus: OnlineRoomState["status"] = localChess.isGameOver() ? "finished" : "active";
      setOnlineRoom((cur) => {
        if (!cur || cur.code !== roomSnapshot.code || cur.moves.length !== roomSnapshot.moves.length) {
          return cur;
        }
        return {
          ...cur,
          status: nextStatus,
          fen: localChess.fen(),
          turn: localChess.turn(),
          inCheck: localChess.inCheck(),
          lastMove: { from: moved.from, to: moved.to },
          moves: nextMoves,
        };
      });

      void makeOnlineMove({
        code: roomSnapshot.code,
        myColor: roomSnapshot.turn,
        from,
        to,
        promotion,
      }).then((res) => {
        if (!res.ok) {
          setOnlineRoom((cur) => (cur && cur.code === roomSnapshot.code ? roomSnapshot : cur));
          if (res.error) setOnlineError(res.error);
        }
      });
      return true;
    },
    [myOnlineColor, previewPly]
  );

  // Execute online premove when turn returns to us
  useEffect(() => {
    if (
      mode !== "online" ||
      !onlineRoom ||
      onlineStatus !== "active" ||
      onlineTurn !== myOnlineColor ||
      !premove
    ) {
      return;
    }
    const pm = premove;
    queueMicrotask(() => {
      submitOnlineMove(onlineRoom, pm.from, pm.to, "q");
    });
  }, [mode, myOnlineColor, onlineCode, onlineMovesLen, onlineRoom, onlineStatus, onlineTurn, premove, submitOnlineMove]);

  useEffect(() => {
    if (mode !== "online" || onlineStatus !== "active" || !onlineClockStarted) {
      return;
    }
    const interval = setInterval(() => {
      setOnlineRoom((prev) => {
        if (!prev || prev.status !== "active" || !prev.clockStarted) return prev;
        if (prev.turn === "w" && prev.white) {
          const nextMs = Math.max(0, prev.white.remainingMs - 200);
          if (nextMs <= 0 && timeoutClaimedRef.current !== `${prev.code}:${prev.moves.length}`) {
            timeoutClaimedRef.current = `${prev.code}:${prev.moves.length}`;
            void claimOnlineTimeout(prev.code);
          }
          return {
            ...prev,
            white: { ...prev.white, remainingMs: nextMs },
          };
        }
        if (prev.turn === "b" && prev.black) {
          const nextMs = Math.max(0, prev.black.remainingMs - 200);
          if (nextMs <= 0 && timeoutClaimedRef.current !== `${prev.code}:${prev.moves.length}`) {
            timeoutClaimedRef.current = `${prev.code}:${prev.moves.length}`;
            void claimOnlineTimeout(prev.code);
          }
          return {
            ...prev,
            black: { ...prev.black, remainingMs: nextMs },
          };
        }
        return prev;
      });
    }, 200);
    return () => clearInterval(interval);
  }, [mode, onlineStatus, onlineClockStarted]);

  const handleOnlineMove = (from: string, to: string, promotion?: PieceSymbol) => {
    if (!onlineRoom) return false;
    return submitOnlineMove(onlineRoom, from, to, promotion || "q");
  };

  const requestHint = () => {
    if (mode === "online" || gameStatus !== "active") return;
    const reqId = `hint-${Date.now()}`;
    pendingHintRef.current = reqId;
    const fenSnapshot = chessRef.current.fen();

    void evaluateHintPosition(fenSnapshot, 12)
      .then((res) => {
        if (pendingHintRef.current !== reqId) return;
        if (res?.bestFrom && res?.bestTo) {
          pendingHintRef.current = null;
          setHintArrows([
            {
              from: res.bestFrom,
              to: res.bestTo,
              color: "rgba(129, 182, 76, 0.92)",
            },
          ]);
          return;
        }
        workerRef.current?.postMessage({
          id: reqId,
          type: "bestMove",
          fen: fenSnapshot,
          depth: 2,
          quiescence: true,
        });
      })
      .catch(() => {
        workerRef.current?.postMessage({
          id: reqId,
          type: "bestMove",
          fen: fenSnapshot,
          depth: 2,
          quiescence: true,
        });
      });
  };

  const handleTakeback = () => {
    if (mode === "online" || gameStatus !== "active" || botThinking) return;
    const c = chessRef.current;
    if (mode === "bot") {
      if (c.history().length < 2) return;
      c.undo();
      c.undo();
    } else {
      if (c.history().length < 1) return;
      c.undo();
      if (autoFlipLocal) {
        setOrientation(c.turn());
      }
    }
    setFen(c.fen());
    setMoves(c.history());
    setLastMove(null);
    setPreviewPly(null);
    setHintArrows([]);
  };

  const activeMoves = useMemo(
    () => (mode === "online" ? onlineRoom?.moves || [] : moves),
    [mode, onlineRoom?.moves, moves]
  );

  const liveFen = mode === "online" ? onlineRoom?.fen || new Chess().fen() : fen;
  const liveLastMove = mode === "online" ? onlineRoom?.lastMove || null : lastMove;

  const { displayedFen, displayedLastMove } = useMemo(() => {
    if (previewPly === null || previewPly >= activeMoves.length) {
      return { displayedFen: liveFen, displayedLastMove: liveLastMove };
    }
    const replay = new Chess();
    let prevMove: { from: string; to: string } | null = null;
    for (let i = 0; i < previewPly; i++) {
      const m = replay.move(activeMoves[i]);
      if (m) prevMove = { from: m.from, to: m.to };
    }
    return { displayedFen: replay.fen(), displayedLastMove: prevMove };
  }, [activeMoves, liveFen, liveLastMove, previewPly]);

  const activeTurn: Color = useMemo(() => {
    try {
      return new Chess(liveFen).turn();
    } catch {
      return "w";
    }
  }, [liveFen]);

  const opening = useMemo(() => detectOpening(activeMoves), [activeMoves]);
  const material = useMemo(() => computeMaterialSummary(displayedFen), [displayedFen]);
  const movePairs = useMemo(() => groupMovesIntoPairs(activeMoves), [activeMoves]);
  const topIsBlack = orientation === "w";

  const tcDisplay = getTcConfig(timeControl);

  const whitePlayer =
    mode === "hub"
      ? { name: "Player", rating: null, clock: null, bg: "#d9d7d2", pawn: "w" as const, botId: undefined, avatarUrl: null, country: undefined }
      : mode === "online"
        ? {
            name: onlineRoom?.white?.name || "Player",
            rating: onlineRoom?.white?.rating ?? null,
            clock: onlineRoom ? onlineRoom.white?.remainingMs ?? tcDisplay.baseMs : tcDisplay.baseMs,
            bg: "#d9d7d2",
            pawn: "w" as const,
            botId: undefined,
            avatarUrl: myOnlineColor === "w" ? user?.avatar_url : null,
            country: myOnlineColor === "w" ? user?.country : undefined,
          }
        : mode === "bot"
          ? humanColor === "w"
            ? {
                name: user?.display_name || "Guest",
                rating: user?.rapid_rating ?? null,
                clock: whiteClockMs,
                bg: user?.avatar_color || "#6f6d6a",
                pawn: user ? undefined : ("w" as const),
                botId: undefined,
                avatarUrl: user?.avatar_url,
                country: user?.country,
              }
            : {
                name: activeBot.name,
                rating: activeBot.rating,
                clock: whiteClockMs,
                bg: activeBot.avatarBg,
                pawn: undefined,
                botId: activeBot.id,
                avatarUrl: null,
                country: activeBot.country,
              }
          : { name: "Player 1", rating: null, clock: whiteClockMs, bg: "#d9d7d2", pawn: "w" as const, botId: undefined, avatarUrl: null, country: undefined };

  const blackPlayer =
    mode === "hub"
      ? { name: "Opponent", rating: null, clock: null, bg: "#22201e", pawn: "b" as const, botId: undefined, avatarUrl: null, country: undefined }
      : mode === "online"
        ? {
            name: onlineRoom?.black?.name || "Opponent",
            rating: onlineRoom?.black?.rating ?? null,
            clock: onlineRoom ? onlineRoom.black?.remainingMs ?? tcDisplay.baseMs : tcDisplay.baseMs,
            bg: "#22201e",
            pawn: "b" as const,
            botId: undefined,
            avatarUrl: myOnlineColor === "b" ? user?.avatar_url : null,
            country: myOnlineColor === "b" ? user?.country : undefined,
          }
        : mode === "bot"
          ? humanColor === "b"
            ? {
                name: user?.display_name || "Guest",
                rating: user?.rapid_rating ?? null,
                clock: blackClockMs,
                bg: user?.avatar_color || "#6f6d6a",
                pawn: user ? undefined : ("b" as const),
                botId: undefined,
                avatarUrl: user?.avatar_url,
                country: user?.country,
              }
            : {
                name: activeBot.name,
                rating: activeBot.rating,
                clock: blackClockMs,
                bg: activeBot.avatarBg,
                pawn: undefined,
                botId: activeBot.id,
                avatarUrl: null,
                country: activeBot.country,
              }
          : { name: "Player 2", rating: null, clock: blackClockMs, bg: "#22201e", pawn: "b" as const, botId: undefined, avatarUrl: null, country: undefined };

  const topPlayer = topIsBlack ? blackPlayer : whitePlayer;
  const bottomPlayer = topIsBlack ? whitePlayer : blackPlayer;

  const activeIsFinished =
    mode === "online" ? onlineRoom?.status === "finished" : gameStatus === "finished";
  const activeResult = mode === "online" ? onlineRoom?.result : result;
  const activeTermination = mode === "online" ? onlineRoom?.termination : termination;
  const effectiveSavedGameId =
    mode === "online" ? (onlineRoom?.savedGameId ?? null) : savedGameId;

  useEffect(() => {
    if (!postGameReview || !effectiveSavedGameId) return;
    const sans = postGameReview.moves.map((m) => m.san);
    saveCachedGameReview(postGameReview, effectiveSavedGameId, sans);
    void patchGameAccuracy(effectiveSavedGameId, postGameReview);
  }, [effectiveSavedGameId, postGameReview]);

  const gameOverHeadline = useMemo(() => {
    if (!activeResult) return "";
    if (activeResult === "1/2-1/2") return "Draw";
    if (mode === "bot") {
      const won =
        (humanColor === "w" && activeResult === "1-0") ||
        (humanColor === "b" && activeResult === "0-1");
      return won ? "You Won!" : `${activeBot.name} Won`;
    }
    if (mode === "online" && (myOnlineColor === "w" || myOnlineColor === "b")) {
      const won =
        (myOnlineColor === "w" && activeResult === "1-0") ||
        (myOnlineColor === "b" && activeResult === "0-1");
      return won ? "You Won!" : "Opponent Won";
    }
    return activeResult === "1-0" ? "White Won" : "Black Won";
  }, [activeBot.name, activeResult, humanColor, mode, myOnlineColor]);

  const evalWhitePct = useMemo(() => {
    const clamped = Math.max(-1000, Math.min(1000, liveEvalCp));
    return Math.max(5, Math.min(95, 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1)));
  }, [liveEvalCp]);

  return (
    <div className="max-w-[1320px] mx-auto flex flex-col lg:flex-row items-start justify-center gap-5">
      {/* CENTER BOARD COLUMN */}
      <div className="flex items-stretch gap-2.5 w-full max-w-[740px] mx-auto lg:mx-0">
        {mode === "bot" && botEvalBarEnabled && botInGame && (
          <div className="w-6 rounded-[3px] overflow-hidden bg-[#262421] border border-white/10 flex flex-col my-[44px] shrink-0">
            <div style={{ height: `${100 - evalWhitePct}%` }} className="bg-[#2a2825] transition-all duration-300" />
            <div style={{ height: `${evalWhitePct}%` }} className="bg-[#ededed] transition-all duration-300" />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              <PlayerBar
                name={topPlayer.name}
                rating={topPlayer.rating}
                country={topPlayer.country}
                avatarBg={topPlayer.bg}
                avatarUrl={topPlayer.avatarUrl}
                pawnAvatarColor={topPlayer.pawn}
                avatarNode={
                  topPlayer.botId ? (
                    <BotAvatar botId={topPlayer.botId} className="w-full h-full" />
                  ) : undefined
                }
                isTurn={!activeIsFinished && mode !== "hub" && activeTurn === (topIsBlack ? "b" : "w")}
                clockMs={topPlayer.clock}
                capturedPieces={topIsBlack ? material.capturedByBlack : material.capturedByWhite}
                capturedColor={topIsBlack ? "w" : "b"}
                materialAdvantage={
                  topIsBlack
                    ? Math.max(0, -material.whiteAdvantage)
                    : Math.max(0, material.whiteAdvantage)
                }
                isBottom={false}
              />
            </div>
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
          </div>

          <div className="relative">
            <ChessBoard
              key={mode === "online" ? `online-${onlineRoom?.code || "lobby"}` : mode}
              fen={mode === "hub" ? new Chess().fen() : displayedFen}
              orientation={orientation}
              interactive={
                mode !== "hub" &&
                previewPly === null &&
                (mode === "online"
                  ? onlineRoom?.status === "active" && myOnlineColor === activeTurn
                  : mode === "bot"
                    ? botInGame && gameStatus === "active" && activeTurn === humanColor
                    : gameStatus === "active")
              }
              allowedColor={
                mode === "online"
                  ? myOnlineColor === "spectator"
                    ? "none"
                    : myOnlineColor
                  : mode === "bot"
                    ? humanColor
                    : "both"
              }
              allowPremove={
                (mode === "online" &&
                  onlineRoom?.status === "active" &&
                  (myOnlineColor === "w" || myOnlineColor === "b")) ||
                (mode === "bot" && botInGame && gameStatus === "active")
              }
              premove={premove}
              onPremoveChange={setPremove}
              lastMove={mode === "hub" ? null : displayedLastMove}
              arrows={hintArrows}
              onMove={mode === "online" ? handleOnlineMove : executeOfflinePlayerMove}
            />

            {/* Chess.com Game Over Popup */}
            {mode !== "hub" && activeIsFinished && activeResult && showGameOverModal && (
              <div className="absolute inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
                <div className="bg-[#262421] border border-white/15 rounded-xl w-full max-w-[330px] overflow-hidden shadow-2xl">
                  <div
                    className={`px-4 py-3.5 text-center relative ${
                      gameOverHeadline === "You Won!"
                        ? "bg-[#81b64c]"
                        : activeResult === "1/2-1/2"
                          ? "bg-[#4a4744]"
                          : "bg-[#383531]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setShowGameOverModal(false)}
                      className="absolute right-2.5 top-2.5 text-white/80 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <h2 className="text-xl font-black text-white">{gameOverHeadline}</h2>
                    <p className="text-xs font-semibold text-white/90 capitalize">
                      by {activeTermination}
                    </p>
                  </div>

                  <div className="p-4 space-y-4">
                    <div className="flex items-center justify-around text-center">
                      <div>
                        <div className="w-12 h-12 rounded-lg mx-auto overflow-hidden border-2 border-white/20">
                          {whitePlayer.botId ? (
                            <BotAvatar botId={whitePlayer.botId} className="w-full h-full" />
                          ) : (
                            <DefaultPawnAvatar color="w" />
                          )}
                        </div>
                        <p className="text-xs font-bold text-white mt-1.5 max-w-[100px] truncate">
                          {whitePlayer.name}
                        </p>
                      </div>
                      <div className="font-mono font-black text-sm text-white/50">VS</div>
                      <div>
                        <div className="w-12 h-12 rounded-lg mx-auto overflow-hidden border-2 border-white/20">
                          {blackPlayer.botId ? (
                            <BotAvatar botId={blackPlayer.botId} className="w-full h-full" />
                          ) : (
                            <DefaultPawnAvatar color="b" />
                          )}
                        </div>
                        <p className="text-xs font-bold text-white mt-1.5 max-w-[100px] truncate">
                          {blackPlayer.name}
                        </p>
                      </div>
                    </div>

                    {ratingDelta !== null && ratingDelta !== 0 && (
                      <p
                        className={`text-center text-sm font-mono font-extrabold ${
                          ratingDelta > 0 ? "text-[#81b64c]" : "text-red-400"
                        }`}
                      >
                        Rating {ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta}
                      </p>
                    )}

                    {(postGameReviewLoading || postGameReview) && (
                      <div className="bg-black/30 border border-white/10 rounded-[8px] p-2.5 space-y-1.5">
                        {postGameReviewLoading ? (
                          <p className="text-center text-xs font-semibold text-white/75 animate-pulse">
                            Reviewing your game...
                          </p>
                        ) : postGameReview ? (
                          <>
                            <div className="grid grid-cols-2 gap-2 text-center">
                              <div className="bg-white/10 rounded py-1.5 px-2 space-y-1">
                                <span className="text-[10px] uppercase font-bold text-white/60 block">
                                  White Accuracy
                                </span>
                                <span className="font-mono text-base font-black text-white block leading-none">
                                  {postGameReview.whiteAccuracy}%
                                </span>
                                <div className="pt-0.5 flex items-center justify-center gap-1 text-[10px]">
                                  <span className="text-white/55">Game Rating</span>
                                  <span className="px-1.5 py-0.5 rounded bg-white text-[#262421] font-mono font-black leading-none">
                                    {postGameReview.whiteGameRating}
                                  </span>
                                </div>
                              </div>
                              <div className="bg-black/40 border border-white/10 rounded py-1.5 px-2 space-y-1">
                                <span className="text-[10px] uppercase font-bold text-white/60 block">
                                  Black Accuracy
                                </span>
                                <span className="font-mono text-base font-black text-white block leading-none">
                                  {postGameReview.blackAccuracy}%
                                </span>
                                <div className="pt-0.5 flex items-center justify-center gap-1 text-[10px]">
                                  <span className="text-white/55">Game Rating</span>
                                  <span className="px-1.5 py-0.5 rounded bg-[#1b1a18] border border-white/20 text-white font-mono font-black leading-none">
                                    {postGameReview.blackGameRating}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </>
                        ) : null}
                      </div>
                    )}

                    <Link
                      href={
                        effectiveSavedGameId
                          ? `/analysis?gameId=${effectiveSavedGameId}`
                          : "/analysis"
                      }
                      className="chess-btn-green w-full py-2.5 rounded-[8px] text-sm flex items-center justify-center gap-2"
                    >
                      <LineChart className="w-4 h-4" />
                      <span>Game Review</span>
                    </Link>

                    <div className="grid grid-cols-2 gap-2">
                      {mode === "online" ? (
                        <button
                          type="button"
                          onClick={() =>
                            onlineRoom &&
                            (myOnlineColor === "w" || myOnlineColor === "b") &&
                            void voteOnlineRematch(onlineRoom.code, myOnlineColor)
                          }
                          className="chess-btn-secondary py-2 rounded-[8px] text-xs flex items-center justify-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Rematch ({onlineRoom?.rematchVotes.length || 0}/2)</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startNewOfflineGame(mode, selectedBotId)}
                          className="chess-btn-secondary py-2 rounded-[8px] text-xs flex items-center justify-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Rematch</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowGameOverModal(false)}
                        className="chess-btn-secondary py-2 rounded-[8px] text-xs"
                      >
                        Inspect Board
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <PlayerBar
            name={bottomPlayer.name}
            rating={bottomPlayer.rating}
            country={bottomPlayer.country}
            avatarBg={bottomPlayer.bg}
            avatarUrl={bottomPlayer.avatarUrl}
            pawnAvatarColor={bottomPlayer.pawn}
            avatarNode={
              bottomPlayer.botId ? (
                <BotAvatar botId={bottomPlayer.botId} className="w-full h-full" />
              ) : undefined
            }
            isTurn={!activeIsFinished && mode !== "hub" && activeTurn === (topIsBlack ? "w" : "b")}
            clockMs={bottomPlayer.clock}
            capturedPieces={topIsBlack ? material.capturedByWhite : material.capturedByBlack}
            capturedColor={topIsBlack ? "b" : "w"}
            materialAdvantage={
              topIsBlack
                ? Math.max(0, material.whiteAdvantage)
                : Math.max(0, -material.whiteAdvantage)
            }
            isBottom={true}
          />
        </div>
      </div>

      {/* RIGHT 460px-500px CHESS.COM SIDEBAR PANEL */}
      <div className="w-full lg:w-[460px] xl:w-[480px] shrink-0 bg-[#262421] rounded-[5px] shadow-2xl overflow-hidden flex flex-col min-h-[640px] lg:h-[calc(100vh-44px)]">
        {/* ==================== 1. PLAY HUB VIEW (/play) ==================== */}
        {mode === "hub" && (
          <div className="p-6 flex flex-col h-full justify-between overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-2.5 pb-1">
                <PlayNavIcon className="w-8 h-8" />
                <h1 className="text-[28px] font-extrabold text-white/95">
                  Play Chess
                </h1>
              </div>

              <div className="space-y-2.5">
                <Link
                  href="/play/online"
                  className="chess-btn-secondary w-full rounded-[10px] px-5 py-3.5 flex items-center gap-4 text-left"
                >
                  <LightningBoltIcon className="w-10 h-10 shrink-0" />
                  <div>
                    <p className="text-[17px] font-extrabold text-white leading-tight">
                      Play Online
                    </p>
                    <p className="text-xs text-white/65 mt-0.5">
                      Play vs a person of similar skill
                    </p>
                  </div>
                </Link>

                <Link
                  href="/play/computer"
                  className="chess-btn-secondary w-full rounded-[10px] px-5 py-3.5 flex items-center gap-4 text-left"
                >
                  <BotHeadIcon className="w-10 h-10 shrink-0" />
                  <div>
                    <p className="text-[17px] font-extrabold text-white leading-tight">
                      Play Bots
                    </p>
                    <p className="text-xs text-white/65 mt-0.5">
                      Challenge a bot from Easy to Master
                    </p>
                  </div>
                </Link>

                <Link
                  href="/play/coach"
                  className="chess-btn-secondary w-full rounded-[10px] px-5 py-3.5 flex items-center gap-4 text-left"
                >
                  <CoachAvatar className="w-10 h-10 shrink-0 rounded-md" />
                  <div>
                    <p className="text-[17px] font-extrabold text-white leading-tight">
                      Play Coach
                    </p>
                    <p className="text-xs text-white/65 mt-0.5">
                      Learn as you play a game with Coach
                    </p>
                  </div>
                </Link>

                <Link
                  href="/play/online?friend=1"
                  className="chess-btn-secondary w-full rounded-[10px] px-5 py-3.5 flex items-center gap-4 text-left"
                >
                  <HandshakeBadgeIcon className="w-10 h-10 shrink-0" />
                  <div>
                    <p className="text-[17px] font-extrabold text-white leading-tight">
                      Play a Friend
                    </p>
                    <p className="text-xs text-white/65 mt-0.5">
                      Invite a friend to a game of chess
                    </p>
                  </div>
                </Link>

                <Link
                  href="/play/online/tournaments"
                  className="chess-btn-secondary w-full rounded-[10px] px-5 py-3.5 flex items-center gap-4 text-left"
                >
                  <MedalBadgeIcon className="w-10 h-10 shrink-0" />
                  <div>
                    <p className="text-[17px] font-extrabold text-white leading-tight">
                      Tournaments
                    </p>
                    <p className="text-xs text-white/65 mt-0.5">
                      Join an Arena where anyone can win
                    </p>
                  </div>
                </Link>
              </div>
            </div>

            <div className="flex items-center justify-center gap-6 pt-4 text-sm font-semibold text-white/70">
              <Link
                href="/games/archive"
                className="flex items-center gap-1.5 hover:text-white transition"
              >
                <ArchiveFolderIcon className="w-4 h-4 shrink-0" />
                <span>Game History</span>
              </Link>
              <Link
                href="/leaderboard"
                className="flex items-center gap-1.5 hover:text-white transition"
              >
                <StatsChartIcon className="w-4 h-4 shrink-0" />
                <span>Leaderboard</span>
              </Link>
            </div>
          </div>
        )}

        {/* ==================== 2. PLAY ONLINE VIEW (/play/online) ==================== */}
        {mode === "online" && !onlineRoom && (
          <PlayOnlinePanel
            wsConnected={wsConnected}
            onlineSearching={onlineSearching}
            onlineError={onlineError}
            timeControl={timeControl === "untimed" ? "10+0" : timeControl}
            setTimeControl={setTimeControl}
            ratedMatch={ratedMatch}
            setRatedMatch={setRatedMatch}
            preferredColor={onlinePreferredColor}
            setPreferredColor={setOnlinePreferredColor}
            recentGames={recentGames}
            topPlayers={topPlayers}
            friends={friends}
            userRating={user?.rapid_rating ?? 300}
            isAuthenticated={Boolean(user)}
            lobbyState={lobbyState}
            initialFriendView={urlFriend}
            joinCodeInput={joinCodeInput}
            setJoinCodeInput={setJoinCodeInput}
            onStartQuickMatch={async (tc, variant) => {
              setOnlineSearching(true);
              setOnlineError(null);
              setPreviewPly(null);
              setShowGameOverModal(false);
              setRatingDelta(null);
              setPremove(null);
              try {
                const match = await findOrCreateQuickMatch({
                  timeControl: tc,
                  variant: variant === "chess960" ? "chess960" : "standard",
                  user,
                });
                setActiveRoomCode(match.code);
                setMyOnlineColor(match.color);
                setOrientation(match.color);
                if (!match.waiting) setOnlineSearching(false);
              } catch (err) {
                setOnlineSearching(false);
                setOnlineError(err instanceof Error ? err.message : "Quick match failed.");
              }
            }}
            onCancelMatch={() => {
              setOnlineSearching(false);
              setActiveRoomCode(null);
              setOnlineRoom(null);
              setPreviewPly(null);
              setPremove(null);
              setOnlineError(null);
            }}
            onCreateRoom={async (tc, variant, copyLink) => {
              setOnlineError(null);
              setPreviewPly(null);
              setShowGameOverModal(false);
              setRatingDelta(null);
              setPremove(null);
              try {
                const created = await createOnlineRoom({
                  timeControl: tc,
                  preferredColor: onlinePreferredColor,
                  variant: variant === "chess960" ? "chess960" : "standard",
                  user,
                });
                setActiveRoomCode(created.code);
                setMyOnlineColor(created.color);
                setOrientation(created.color);
                if (copyLink) {
                  const shareUrl = getShareableOnlineRoomUrl(created.code);
                  const copied = await copyTextSafe(shareUrl);
                  if (copied) {
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2400);
                  }
                }
                playChessSound("start", soundEnabled);
              } catch (err) {
                setOnlineError(err instanceof Error ? err.message : "Could not create room.");
              }
            }}
            onJoinRoom={async (code) => {
              setOnlineError(null);
              setPreviewPly(null);
              setShowGameOverModal(false);
              setRatingDelta(null);
              setPremove(null);
              const res = await joinOnlineRoom(code, user);
              if (!res.ok) {
                setOnlineError(res.error);
              } else {
                setActiveRoomCode(res.code);
                setMyOnlineColor(res.color);
                if (res.color === "w" || res.color === "b") setOrientation(res.color);
                playChessSound("start", soundEnabled);
              }
            }}
            onAddFriend={async (username) => {
              if (!user) return { ok: false, error: "Sign in to add friends." };
              const res = await addFriendByUsername(user, username);
              if (res.ok) {
                const fr = await getFriendsList(user.id).catch(() => []);
                setFriends(fr);
                return { ok: true };
              }
              return { ok: false, error: res.error };
            }}
          />
        )}

        {/* ==================== 3. PLAY BOTS: PRE-GAME SELECTION (/play/computer) ==================== */}
        {mode === "bot" && !botInGame && (
          <div className="flex flex-col h-full">
            {/* Top Header */}
            <div className="py-3 px-4 border-b border-white/5 flex items-center justify-between">
              <span className="w-6" />
              <div className="flex items-center gap-2">
                <BotHeadIcon className="w-5 h-5" />
                <h1 className="text-[17px] font-bold text-white">Play Bots</h1>
              </div>
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                title={soundEnabled ? "Mute bot sounds" : "Enable bot sounds"}
                className="text-white/60 hover:text-white transition"
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4 text-red-400" />
                )}
              </button>
            </div>

            {/* Featured Bot Showcase (matches Chess.com Grook/Fhork banner or Engine chip header) */}
            <div className="p-4 pb-3 border-b border-white/5">
              {activeBot.appearance.specialKind === "engine" ? (
                <div className="space-y-2">
                  <BotAvatar botId={activeBot.id} className="w-20 h-20 rounded-lg shadow-md" />
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <span className="text-base">{activeBot.name}</span>
                    <span className="text-white/60 font-mono">{activeBot.rating}</span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-3">
                    <BotAvatar botId={activeBot.id} className="w-16 h-16 rounded-lg shadow-md shrink-0" />
                    <div className="relative flex-1 bg-white text-[#262421] rounded-[8px] px-3.5 py-2.5 text-sm font-medium shadow">
                      <span
                        aria-hidden="true"
                        className="absolute -left-1.5 top-4 w-3 h-3 bg-white rotate-45 rounded-[1px]"
                      />
                      <span className="relative z-10">{activeBot.quotes.start}</span>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs font-bold text-white">
                    <span className="text-sm">{activeBot.name}</span>
                    <span className="text-white/60 font-mono">{activeBot.rating}</span>
                    <CountryFlag code={activeBot.country} className="w-4 h-[11px]" />
                  </div>
                </>
              )}
            </div>

            {/* Scrollable All Bots Accordions + Engine Slider */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              <div className="space-y-1.5">
                <p className="px-1 text-xs font-bold text-white/60">All Bots</p>
                {BOT_TIERS.map((tier) => {
                  if (tier === "Engine") {
                    const currentLvl =
                      activeBot.appearance.specialKind === "engine"
                        ? activeBot.appearance.engineLevel || 16
                        : 16;
                    return (
                      <div key={tier} className="rounded-lg bg-black/20 p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[14px] font-bold text-white">Engine</span>
                          <span className="text-xs text-white/50 font-semibold">
                            {ENGINE_BOTS.length} bots
                          </span>
                        </div>
                        <input
                          id="engine-level-slider"
                          name="engineLevel"
                          type="range"
                          min={1}
                          max={25}
                          value={currentLvl}
                          onChange={(e) =>
                            setSelectedBotId(`engine_${Number(e.target.value)}`)
                          }
                          aria-label="Engine Strength Slider"
                          className="w-full accent-[#81b64c] cursor-pointer h-1.5 bg-white/15 rounded-lg"
                        />
                        <div className="flex items-center justify-between text-[10px] font-mono text-white/45">
                          <span>250</span>
                          <span>1000</span>
                          <span>1600</span>
                          <span>2000</span>
                          <span>2400</span>
                          <span>3200</span>
                        </div>
                      </div>
                    );
                  }

                  const tierBots = BOTS.filter((b) => b.tier === tier);
                  if (tierBots.length === 0) return null;
                  const isExpanded = expandedTier === tier;
                  const leadBot = tierBots[0];
                  return (
                    <div
                      key={tier}
                      className={`rounded-lg bg-black/20 ${
                        isExpanded ? "overflow-visible" : "overflow-hidden"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTier((cur) => (cur === tier ? null : tier))
                        }
                        className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-white/[0.04] transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <BotAvatar botId={leadBot.id} className="w-7 h-7 rounded" />
                          <span className="text-[14px] font-bold text-white">
                            {tier}
                          </span>
                        </div>
                        <span className="text-xs text-white/50 font-semibold">
                          {tierBots.length} {tierBots.length === 1 ? "bot" : "bots"}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="grid grid-cols-5 gap-2 px-3 pb-4 pt-1">
                          {tierBots.map((bot, idx) => {
                            const selected = bot.id === selectedBotId;
                            const beaten = defeatedBots.includes(bot.id);
                            const col = idx % 5;
                            const alignClass =
                              col === 0
                                ? "left-0"
                                : col === 4
                                  ? "right-0"
                                  : "left-1/2 -translate-x-1/2";

                            return (
                              <button
                                key={bot.id}
                                type="button"
                                onClick={() => setSelectedBotId(bot.id)}
                                aria-label={`${bot.name} (${bot.rating})`}
                                className={`group relative aspect-square rounded-[6px] flex flex-col items-center justify-center p-0.5 transition bg-white/[0.05] hover:bg-white/[0.1] hover:z-30 focus-visible:z-30 ${
                                  selected
                                    ? "outline-2 outline-[#81b64c] outline-offset-1"
                                    : ""
                                }`}
                              >
                                <div className="w-full h-full rounded-[4px] overflow-hidden relative">
                                  {beaten && (
                                    <Crown className="w-3.5 h-3.5 text-amber-400 absolute top-0.5 right-0.5 z-10" />
                                  )}
                                  <BotAvatar botId={bot.id} className="w-full h-full" />
                                </div>

                                <span
                                  className={`pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-100 absolute ${alignClass} -bottom-2.5 z-40 whitespace-nowrap bg-[#141311]/95 text-white text-[11px] font-bold px-2 py-0.5 rounded-[4px] shadow-[0_4px_12px_rgba(0,0,0,0.65)] border border-white/15 flex items-center gap-1.5`}
                                >
                                  <span>
                                    {bot.name} ({bot.rating})
                                  </span>
                                  <CountryFlag
                                    code={bot.country}
                                    className="w-3.5 h-[10px]"
                                  />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Sticky Footer: Options + Side Selector + Play */}
            <div className="p-3 border-t border-white/10 bg-[#21201d] space-y-2.5">
              {botOptionsOpen && (
                <div className="bg-[#262421] border border-white/10 rounded-lg p-3 space-y-2.5 text-xs">
                  <div className="grid grid-cols-4 gap-1.5">
                    {(["untimed", "1+0", "3+2", "10+0"] as TimeControl[]).map((tc) => (
                      <button
                        key={tc}
                        type="button"
                        onClick={() => setTimeControl(tc)}
                        className={`py-1.5 rounded font-bold border ${
                          timeControl === tc
                            ? "border-[#81b64c] bg-[#81b64c]/20 text-white"
                            : "border-white/10 bg-black/20 text-white/70"
                        }`}
                      >
                        {tc === "untimed" ? "No Timer" : tc}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between text-white/80 cursor-pointer">
                    <span>Bot Chat Quotes</span>
                    <input
                      type="checkbox"
                      checked={botChatEnabled}
                      onChange={(e) => setBotChatEnabled(e.target.checked)}
                      className="accent-[#81b64c]"
                    />
                  </label>
                  <label className="flex items-center justify-between text-white/80 cursor-pointer">
                    <span>Live Evaluation Bar</span>
                    <input
                      type="checkbox"
                      checked={botEvalBarEnabled}
                      onChange={(e) => setBotEvalBarEnabled(e.target.checked)}
                      className="accent-[#81b64c]"
                    />
                  </label>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBotOptionsOpen((o) => !o)}
                  className="chess-btn-secondary flex-1 h-10 rounded-[5px] px-3 flex items-center justify-between text-xs font-semibold"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>Options</span>
                  </span>
                  {botOptionsOpen ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreferredColor("w")}
                    className={`w-8 h-8 rounded-[3px] p-1 bg-[#ebecd0] flex items-center justify-center transition ${
                      preferredColor === "w"
                        ? "outline-2 outline-[#81b64c] outline-offset-2"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    title="Play as White"
                  >
                    <ChessPiece type="k" color="w" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreferredColor("random")}
                    className={`w-8 h-8 rounded-[3px] bg-[#666460] text-white font-black text-sm flex items-center justify-center transition ${
                      preferredColor === "random"
                        ? "outline-2 outline-[#81b64c] outline-offset-2"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    title="Random Side"
                  >
                    ?
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreferredColor("b")}
                    className={`w-8 h-8 rounded-[3px] p-1 bg-[#3a3834] border border-white/20 flex items-center justify-center transition ${
                      preferredColor === "b"
                        ? "outline-2 outline-[#81b64c] outline-offset-2"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    title="Play as Black"
                  >
                    <ChessPiece type="k" color="b" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => startNewOfflineGame("bot", selectedBotId)}
                className="chess-btn-green w-full h-14 rounded-[10px] text-[22px] font-extrabold"
              >
                Play
              </button>
            </div>
          </div>
        )}

        {/* ==================== 4. ACTIVE IN-GAME VIEW (Online / Bot / Local) ==================== */}
        {((mode === "online" && onlineRoom) || (mode === "bot" && botInGame) || mode === "local") && (
          <div className="flex flex-col h-full justify-between">
            {/* Top Header */}
            <div className="py-2.5 px-4 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                {mode === "bot" ? (
                  <>
                    <BotHeadIcon className="w-5 h-5" />
                    <span>Play Bots</span>
                  </>
                ) : mode === "online" ? (
                  <>
                    <LightningBoltIcon className="w-5 h-5" />
                    <span>Live Match ({onlineRoom?.timeControl})</span>
                  </>
                ) : (
                  <>
                    <CommunityNavIcon className="w-5 h-5" />
                    <span>Pass &amp; Play</span>
                  </>
                )}
              </div>

              {mode === "bot" && (
                <button
                  type="button"
                  onClick={() => setBotInGame(false)}
                  className="text-xs font-semibold text-white/60 hover:text-white"
                >
                  Change Bot
                </button>
              )}
              {mode === "local" && (
                <label className="flex items-center gap-1.5 text-xs text-white/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoFlipLocal}
                    onChange={(e) => setAutoFlipLocal(e.target.checked)}
                    className="accent-[#81b64c]"
                  />
                  <span>Auto-Flip</span>
                </label>
              )}
            </div>

            {/* Bot Speech Bubble or Online Room Invite Bar */}
            {mode === "bot" && botChatEnabled && (
              <div className="p-3.5 flex items-start gap-3 border-b border-white/5">
                <BotAvatar botId={activeBot.id} className="w-12 h-12 rounded-lg shrink-0" />
                <div className="flex-1 bg-white text-[#262421] rounded-[8px] px-3 py-2 text-xs font-medium shadow">
                  {botThinking ? "Thinking..." : botQuote}
                </div>
              </div>
            )}

            {mode === "online" && onlineRoom && (
              <div className="px-3.5 py-2.5 border-b border-white/5 bg-black/20 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextSafe(onlineRoom.code).then((ok) => {
                          if (ok) {
                            setCopiedRoomCode(true);
                            setTimeout(() => setCopiedRoomCode(false), 1800);
                          }
                        });
                      }}
                      title="Copy Room Code"
                      className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-mono font-bold tracking-wider flex items-center gap-1 transition"
                    >
                      <span>{onlineRoom.code}</span>
                      {copiedRoomCode ? (
                        <Check className="w-3 h-3 text-[#81b64c]" />
                      ) : (
                        <Copy className="w-3 h-3 text-white/60" />
                      )}
                    </button>
                    <span
                      className={`font-semibold truncate ${
                        onlineRoom.status === "waiting"
                          ? "text-amber-300"
                          : myOnlineColor === activeTurn
                            ? "text-[#a3d160]"
                            : "text-white/80"
                      }`}
                    >
                      {onlineRoom.status === "waiting"
                        ? `Waiting (${myOnlineColor === "w" ? "You: White" : "You: Black"})`
                        : onlineRoom.status === "finished"
                          ? "Game finished"
                          : myOnlineColor === "spectator"
                            ? `Spectating (${activeTurn === "w" ? "White" : "Black"} to move)`
                            : myOnlineColor === activeTurn
                              ? `Your turn (${myOnlineColor === "w" ? "White" : "Black"})`
                              : `Opponent's turn (${activeTurn === "w" ? "White" : "Black"} to move)`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const url = getShareableOnlineRoomUrl(onlineRoom.code);
                      void copyTextSafe(url).then((ok) => {
                        if (ok) {
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 1800);
                        }
                      });
                    }}
                    className="chess-btn-secondary px-2.5 py-1 rounded text-[11px] flex items-center gap-1 shrink-0"
                  >
                    {copiedCode ? <Check className="w-3 h-3 text-[#81b64c]" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCode ? "Copied!" : "Invite Link"}</span>
                  </button>
                </div>

                {onlineError && (
                  <div className="p-2 rounded bg-red-500/15 border border-red-500/40 text-[11px] text-red-200 flex items-center justify-between gap-2">
                    <span>{onlineError}</span>
                    <button
                      type="button"
                      onClick={() => setOnlineError(null)}
                      className="text-red-300 hover:text-white shrink-0"
                      aria-label="Dismiss error"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Draw Offer Banner */}
            {mode === "online" &&
              onlineRoom?.drawOfferFrom &&
              onlineRoom.drawOfferFrom !== myOnlineColor &&
              onlineRoom.status === "active" && (
                <div className="mx-3 mt-2 p-2.5 rounded bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-200">
                    Opponent offered a draw
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onlineRoom &&
                        (myOnlineColor === "w" || myOnlineColor === "b") &&
                        void acceptOnlineDraw(onlineRoom.code, myOnlineColor)
                      }
                      className="px-2.5 py-1 rounded bg-[#81b64c] text-white text-xs font-bold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => onlineRoom && void declineOnlineDraw(onlineRoom.code)}
                      className="px-2.5 py-1 rounded bg-[#383531] text-white text-xs font-bold"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

            {/* Opening Status Row + Move List */}
            <div className="px-3.5 py-2 border-b border-white/5 flex items-center justify-between text-xs text-white/50">
              <span className="truncate">
                {opening.eco !== "---" && (
                  <strong className="text-[#81b64c] mr-1">{opening.eco}</strong>
                )}
                {opening.name}
              </span>
              <Link href="/analysis?view=explore" className="hover:text-white shrink-0 ml-2">
                Explorer
              </Link>
            </div>

            <div className="flex-1 overflow-y-auto px-2 py-1 font-mono text-xs min-h-[200px]">
              {movePairs.map((pair, idx) => (
                <div
                  key={pair.moveNumber}
                  className={`grid grid-cols-12 items-center px-2 py-1 rounded ${
                    idx % 2 === 1 ? "bg-white/[0.03]" : ""
                  }`}
                >
                  <span className="col-span-2 text-white/40">{pair.moveNumber}.</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPly(
                        pair.white!.ply === activeMoves.length ? null : pair.white!.ply
                      )
                    }
                    className={`col-span-5 text-left px-1.5 py-0.5 rounded font-bold ${
                      (previewPly ?? activeMoves.length) === pair.white?.ply
                        ? "bg-[#81b64c]/30 text-white"
                        : "text-white/90 hover:bg-white/5"
                    }`}
                  >
                    {pair.white?.san}
                  </button>
                  {pair.black ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPly(
                          pair.black!.ply === activeMoves.length ? null : pair.black!.ply
                        )
                      }
                      className={`col-span-5 text-left px-1.5 py-0.5 rounded font-bold ${
                        (previewPly ?? activeMoves.length) === pair.black?.ply
                          ? "bg-[#81b64c]/30 text-white"
                          : "text-white/80 hover:bg-white/5"
                      }`}
                    >
                      {pair.black.san}
                    </button>
                  ) : (
                    <span className="col-span-5" />
                  )}
                </div>
              ))}
            </div>

            {/* Online Chat */}
            {mode === "online" && onlineRoom && (
              <div className="border-t border-white/5 p-2.5 space-y-1.5 bg-black/15">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-white/50 flex items-center gap-1">
                    <MessageSquare className="w-3 h-3" /> Chat
                  </span>
                  <div className="flex gap-1">
                    {["Good game!", "Well played!"].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() =>
                          onlineRoom &&
                          void sendOnlineChat(
                            onlineRoom.code,
                            user?.display_name || (myOnlineColor === "w" ? "White" : myOnlineColor === "b" ? "Black" : "Spectator"),
                            q
                          )
                        }
                        className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-white/80"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-16 overflow-y-auto space-y-0.5 text-xs">
                  {onlineRoom.chat.map((c) => (
                    <div key={c.id}>
                      <span className="font-bold text-[#81b64c] mr-1">{c.sender}:</span>
                      <span className="text-white/85">{c.text}</span>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim() || !onlineRoom) return;
                    void sendOnlineChat(
                      onlineRoom.code,
                      user?.display_name || (myOnlineColor === "w" ? "White" : myOnlineColor === "b" ? "Black" : "Spectator"),
                      chatInput
                    );
                    setChatInput("");
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send a message..."
                    className="flex-1 px-2.5 py-1.5 rounded bg-black/30 border border-white/10 text-xs text-white focus:outline-none"
                  />
                  <button type="submit" className="px-3 rounded bg-[#81b64c] text-white">
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            )}

            {/* Bottom Chess.com Action Bar */}
            <div className="p-3 border-t border-white/10 bg-[#21201d] space-y-2">
              <div className="grid grid-cols-3 gap-2">
                {mode !== "online" ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        finishOfflineGame(activeTurn === "w" ? "0-1" : "1-0", "resignation")
                      }
                      disabled={activeIsFinished || activeMoves.length === 0}
                      className="chess-btn-secondary h-11 rounded-[10px] flex items-center justify-center gap-1.5 text-xs disabled:opacity-40"
                    >
                      <Flag className="w-4 h-4" />
                      <span>Resign</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTakeback}
                      disabled={activeIsFinished || activeMoves.length === 0}
                      className="chess-btn-secondary h-11 rounded-[10px] flex items-center justify-center gap-1.5 text-xs disabled:opacity-40"
                    >
                      <Undo2 className="w-4 h-4" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      onClick={requestHint}
                      disabled={activeIsFinished}
                      className="chess-btn-secondary h-11 rounded-[10px] flex items-center justify-center gap-1.5 text-xs disabled:opacity-40"
                    >
                      <Lightbulb className="w-4 h-4 text-amber-400" />
                      <span>Show Hint</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!onlineRoom || onlineRoom.status !== "active"}
                      onClick={() =>
                        onlineRoom &&
                        (myOnlineColor === "w" || myOnlineColor === "b") &&
                        void offerOnlineDraw(onlineRoom.code, myOnlineColor)
                      }
                      className="chess-btn-secondary h-11 rounded-[10px] flex items-center justify-center gap-1.5 text-xs disabled:opacity-40"
                    >
                      <Handshake className="w-4 h-4" />
                      <span>Draw</span>
                    </button>
                    <button
                      type="button"
                      disabled={!onlineRoom || onlineRoom.status !== "active"}
                      onClick={() =>
                        onlineRoom &&
                        (myOnlineColor === "w" || myOnlineColor === "b") &&
                        void resignOnlineGame(onlineRoom.code, myOnlineColor)
                      }
                      className="chess-btn-secondary h-11 rounded-[10px] flex items-center justify-center gap-1.5 text-xs disabled:opacity-40"
                    >
                      <Flag className="w-4 h-4" />
                      <span>Resign</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOnlineSearching(false);
                        setActiveRoomCode(null);
                        setOnlineRoom(null);
                        setPreviewPly(null);
                        setShowGameOverModal(false);
                        setPremove(null);
                        setOnlineError(null);
                        setRatingDelta(null);
                        if (typeof window !== "undefined" && window.location.search.includes("room=")) {
                          const url = new URL(window.location.href);
                          url.searchParams.delete("room");
                          window.history.replaceState({}, "", url.pathname + url.search);
                        }
                      }}
                      className="chess-btn-secondary h-11 rounded-[10px] flex items-center justify-center gap-1.5 text-xs"
                    >
                      <Plus className="w-4 h-4" />
                      <span>New</span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center justify-between text-white/50 text-xs px-1">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafe(
                        mode === "online" ? onlineRoom?.pgn || "*" : chessRef.current.pgn()
                      )
                    }
                    className="hover:text-white"
                    title="Copy PGN"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
                    className="hover:text-white"
                    title="Flip Board"
                  >
                    <FlipVertical2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPreviewPly(0)}
                    disabled={activeMoves.length === 0}
                    className="p-1 hover:text-white disabled:opacity-30"
                  >
                    <ChevronFirst className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPly((p) => Math.max(0, (p ?? activeMoves.length) - 1))
                    }
                    disabled={activeMoves.length === 0}
                    className="p-1 hover:text-white disabled:opacity-30"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPly((p) => {
                        if (p === null) return null;
                        return p + 1 >= activeMoves.length ? null : p + 1;
                      })
                    }
                    disabled={previewPly === null}
                    className="p-1 hover:text-white disabled:opacity-30"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPly(null)}
                    disabled={previewPly === null}
                    className="p-1 hover:text-white disabled:opacity-30"
                  >
                    <ChevronLast className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

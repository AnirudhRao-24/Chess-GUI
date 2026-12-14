"use client";

import React, { useMemo, useState } from "react";
import { Chess, Color, PieceSymbol } from "chess.js";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Eraser,
  FlipVertical2,
  FolderOpen,
  History,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  AnalysisNavIcon,
  ArchiveFolderIcon,
  CoachAvatar,
  OpeningExplorerIcon,
} from "@/components/ChessIcons";
import { ChessPiece } from "@/components/ChessPiece";
import { GameRecord } from "@/types/models";

export type AnalysisSubview =
  | "hub"
  | "setup"
  | "collections"
  | "search"
  | "saved"
  | "classroom";

export interface SavedAnalysisItem {
  id: string;
  title: string;
  pgn: string;
  whiteName: string;
  blackName: string;
  createdAt: string;
}

export interface CollectionItem {
  id: string;
  name: string;
  gamesCount: number;
  createdAt: string;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const EMPTY_FEN = "8/8/8/8/8/8/8/8 w - - 0 1";

function fenToPlacementMatrix(fen: string): Array<Array<{ type: PieceSymbol; color: Color } | null>> {
  const boardPart = (fen.split(" ")[0] || "8/8/8/8/8/8/8/8").split("/");
  const matrix: Array<Array<{ type: PieceSymbol; color: Color } | null>> = [];
  for (let r = 0; r < 8; r++) {
    const rankStr = boardPart[r] || "8";
    const row: Array<{ type: PieceSymbol; color: Color } | null> = [];
    for (const ch of rankStr) {
      if (/\d/.test(ch)) {
        const n = Number(ch);
        for (let i = 0; i < n; i++) row.push(null);
      } else {
        const color: Color = ch === ch.toUpperCase() ? "w" : "b";
        const type = ch.toLowerCase() as PieceSymbol;
        row.push({ type, color });
      }
    }
    while (row.length < 8) row.push(null);
    matrix.push(row.slice(0, 8));
  }
  return matrix;
}

function matrixToPlacement(matrix: Array<Array<{ type: PieceSymbol; color: Color } | null>>): string {
  return matrix
    .map((row) => {
      let out = "";
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          out += cell.color === "w" ? cell.type.toUpperCase() : cell.type;
        }
      }
      if (empty > 0) out += String(empty);
      return out;
    })
    .join("/");
}

export function SetupPositionBoard({
  fen,
  orientation,
  selectedBrush,
  onSquareAction,
}: {
  fen: string;
  orientation: Color;
  selectedBrush: { type: PieceSymbol; color: Color } | "erase" | null;
  onSquareAction: (row: number, col: number) => void;
}) {
  const matrix = useMemo(() => fenToPlacementMatrix(fen), [fen]);
  const rowIndices = orientation === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const colIndices = orientation === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  return (
    <div className="w-full aspect-square grid grid-cols-8 grid-rows-8 rounded-[4px] overflow-hidden border border-black/40 shadow-2xl select-none">
      {rowIndices.map((r, visR) =>
        colIndices.map((c, visC) => {
          const isLight = (r + c) % 2 === 0;
          const sq = matrix[r][c];
          return (
            <button
              key={`${r}-${c}`}
              type="button"
              onClick={() => onSquareAction(r, c)}
              title={
                selectedBrush === "erase"
                  ? `Clear ${FILES[c]}${RANKS[r]}`
                  : selectedBrush
                    ? `Place piece on ${FILES[c]}${RANKS[r]}`
                    : `Toggle ${FILES[c]}${RANKS[r]}`
              }
              style={{ backgroundColor: isLight ? "#ebecd0" : "#739552" }}
              className="relative flex items-center justify-center p-1 hover:brightness-105 cursor-pointer"
            >
              {visC === 0 && (
                <span
                  className={`absolute top-0.5 left-1 text-[10px] font-bold leading-none ${
                    isLight ? "text-[#739552]" : "text-[#ebecd0]"
                  }`}
                >
                  {RANKS[r]}
                </span>
              )}
              {visR === 7 && (
                <span
                  className={`absolute bottom-0.5 right-1 text-[10px] font-bold leading-none ${
                    isLight ? "text-[#739552]" : "text-[#ebecd0]"
                  }`}
                >
                  {FILES[c]}
                </span>
              )}
              {sq && <ChessPiece type={sq.type} color={sq.color} className="w-[86%] h-[86%]" />}
            </button>
          );
        })
      )}
    </div>
  );
}

export function AnalysisToolsPanel({
  subview,
  onChangeSubview,
  onStartNewAnalysis,
  onOpenExplore,
  onLoadPgnOrFen,
  setupFen,
  onChangeSetupFen,
  onFlipSetupOrientation,
  selectedBrush,
  onChangeBrush,
  recentGames,
  onLoadSavedGame,
  savedAnalyses,
  onDeleteSavedAnalysis,
  collections,
  onCreateCollection,
}: {
  subview: AnalysisSubview;
  onChangeSubview: (v: AnalysisSubview) => void;
  onStartNewAnalysis: () => void;
  onOpenExplore: () => void;
  onLoadPgnOrFen: (raw: string) => boolean;
  setupFen: string;
  onChangeSetupFen: (fen: string) => void;
  onFlipSetupOrientation: () => void;
  selectedBrush: { type: PieceSymbol; color: Color } | "erase" | null;
  onChangeBrush: (b: { type: PieceSymbol; color: Color } | "erase" | null) => void;
  recentGames: GameRecord[];
  onLoadSavedGame: (g: GameRecord) => void;
  savedAnalyses: SavedAnalysisItem[];
  onDeleteSavedAnalysis: (id: string) => void;
  collections: CollectionItem[];
  onCreateCollection: (name: string) => void;
}) {
  const [quickInput, setQuickInput] = useState("");
  const [quickError, setQuickError] = useState<string | null>(null);

  // Setup Position local state
  const [setupError, setSetupError] = useState<string | null>(null);
  const setupParts = setupFen.split(" ");
  const setupTurn = (setupParts[1] as Color) || "w";
  const castling = setupParts[2] || "-";

  // Game Collections state
  const [collectionTab, setCollectionTab] = useState<"yours" | "shared" | "community">("yours");
  const [collectionQuery, setCollectionQuery] = useState("");
  const [newCollectionName, setNewCollectionName] = useState("");
  const [creatingCollection, setCreatingCollection] = useState(false);

  // Game Search state
  const [searchModeFilter, setSearchModeFilter] = useState<"all" | "online" | "bot" | "coach">("all");
  const [searchPlayerInput, setSearchPlayerInput] = useState("");
  const [searchColorFilter, setSearchColorFilter] = useState<"any" | "w" | "b">("any");
  const [selectedSearchGameId, setSelectedSearchGameId] = useState<string | null>(null);

  // Classroom state
  const [classroomCode, setClassroomCode] = useState<string | null>(null);
  const [joinRoomInput, setJoinRoomInput] = useState("");
  const [classroomError, setClassroomError] = useState<string | null>(null);

  const toggleCastling = (flag: "K" | "Q" | "k" | "q") => {
    const cur = new Set(castling === "-" ? [] : castling.split(""));
    if (cur.has(flag)) cur.delete(flag);
    else cur.add(flag);
    const ordered = (["K", "Q", "k", "q"] as const).filter((f) => cur.has(f)).join("") || "-";
    const parts = [...setupParts];
    parts[0] = parts[0] || EMPTY_FEN.split(" ")[0];
    parts[1] = setupTurn;
    parts[2] = ordered;
    parts[3] = "-";
    parts[4] = "0";
    parts[5] = "1";
    onChangeSetupFen(parts.join(" "));
  };

  const setTurn = (t: Color) => {
    const parts = [...setupParts];
    parts[0] = parts[0] || START_FEN.split(" ")[0];
    parts[1] = t;
    parts[2] = castling;
    parts[3] = "-";
    parts[4] = "0";
    parts[5] = "1";
    onChangeSetupFen(parts.join(" "));
  };

  const searchedGames = useMemo(() => {
    const q = searchPlayerInput.trim().toLowerCase();
    return recentGames.filter((g) => {
      if (searchModeFilter !== "all" && g.mode !== searchModeFilter) return false;
      if (q) {
        if (searchColorFilter === "w" && !g.white_name.toLowerCase().includes(q)) return false;
        if (searchColorFilter === "b" && !g.black_name.toLowerCase().includes(q)) return false;
        if (
          searchColorFilter === "any" &&
          !g.white_name.toLowerCase().includes(q) &&
          !g.black_name.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [recentGames, searchModeFilter, searchPlayerInput, searchColorFilter]);

  /* ================== HUB VIEW (Screenshot 3) ================== */
  if (subview === "hub") {
    return (
      <div className="flex flex-col h-full">
        <div className="py-3 px-4 border-b border-white/10 flex items-center justify-center gap-2">
          <AnalysisNavIcon className="w-5 h-5" />
          <h1 className="text-[17px] font-extrabold text-white">Analysis</h1>
        </div>

        <div className="p-4 space-y-3 flex-1 overflow-y-auto">
          {/* Quick Paste PGN / FEN / Link */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={quickInput}
                onChange={(e) => {
                  setQuickInput(e.target.value);
                  setQuickError(null);
                }}
                placeholder="Paste a PGN, FEN, or study link..."
                className="flex-1 bg-[#312e2b] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder-[#8b8985] focus:outline-none focus:border-[#81b64c]"
              />
              <button
                type="button"
                onClick={() => onChangeSubview("setup")}
                title="Set Up Position"
                className="w-8 h-8 rounded bg-[#312e2b] hover:bg-[#3c3834] border border-white/10 flex items-center justify-center text-[#c7c5c0] hover:text-white"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!quickInput.trim()) {
                  onStartNewAnalysis();
                  return;
                }
                const ok = onLoadPgnOrFen(quickInput);
                if (!ok) setQuickError("Could not parse PGN or FEN.");
                else setQuickInput("");
              }}
              className="w-full py-2 rounded-xl bg-[#34312d] hover:bg-[#413d38] text-xs font-bold text-white transition"
            >
              Load
            </button>
            {quickError && <p className="text-[11px] text-red-400">{quickError}</p>}
          </div>

          {/* 7 Hub Cards matching Screenshot 3 */}
          <div className="space-y-2 pt-1">
            {[
              {
                title: "Set Up Position",
                desc: "Start analysis from any position",
                icon: <Plus className="w-5 h-5 text-[#81b64c]" />,
                onClick: () => onChangeSubview("setup"),
              },
              {
                title: "New Analysis",
                desc: "Start with a new board",
                icon: <AnalysisNavIcon className="w-6 h-6" />,
                onClick: onStartNewAnalysis,
              },
              {
                title: "Game Collections",
                desc: "Organize your games and explore collections",
                icon: <ArchiveFolderIcon className="w-6 h-6" />,
                onClick: () => onChangeSubview("collections"),
              },
              {
                title: "Game Search",
                desc: "Search players and your saved games",
                icon: <Search className="w-5 h-5 text-amber-400" />,
                onClick: () => onChangeSubview("search"),
              },
              {
                title: "Explore",
                desc: "Discover common openings and moves",
                icon: <OpeningExplorerIcon className="w-6 h-6" />,
                onClick: onOpenExplore,
              },
              {
                title: "Saved Analysis",
                desc: "Look back on previously saved analyses",
                icon: <History className="w-5 h-5 text-sky-400" />,
                onClick: () => onChangeSubview("saved"),
              },
              {
                title: "Classroom",
                desc: "Analyze together on a shared board",
                icon: <CoachAvatar className="w-6 h-6 rounded" />,
                onClick: () => onChangeSubview("classroom"),
              },
            ].map((card) => (
              <button
                key={card.title}
                type="button"
                onClick={card.onClick}
                className="w-full text-left bg-[#312e2b] hover:bg-[#3a3733] border border-white/10 rounded-md px-3.5 py-2.5 flex items-center gap-3 transition"
              >
                <span className="w-8 h-8 rounded bg-[#262421] flex items-center justify-center shrink-0">
                  {card.icon}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-white">{card.title}</div>
                  <div className="text-[11px] text-[#9e9c98] truncate">{card.desc}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="py-2.5 px-4 border-t border-white/10 flex justify-center">
          <button
            type="button"
            disabled={recentGames.length === 0 && savedAnalyses.length === 0}
            onClick={() => {
              if (savedAnalyses[0]) onLoadPgnOrFen(savedAnalyses[0].pgn);
              else if (recentGames[0]) onLoadSavedGame(recentGames[0]);
            }}
            className="text-xs font-semibold text-[#c7c5c0] hover:text-white disabled:opacity-40 inline-flex items-center gap-1.5"
          >
            <History className="w-3.5 h-3.5" />
            <span>Load Previous</span>
          </button>
        </div>
      </div>
    );
  }

  /* ================== SET UP POSITION (Screenshot 4) ================== */
  if (subview === "setup") {
    const pieces: PieceSymbol[] = ["p", "b", "n", "r", "q", "k"];
    return (
      <div className="flex flex-col h-full">
        <div className="py-3 px-4 border-b border-white/10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChangeSubview("hub")}
            className="text-[#9e9c98] hover:text-white p-1"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-white">
            <Plus className="w-4 h-4 text-[#81b64c]" />
            <span>Setup Position</span>
          </div>
          <span className="w-6" />
        </div>

        <div className="p-4 space-y-4 flex-1 overflow-y-auto">
          {/* Piece Palette */}
          <div className="space-y-1.5">
            {(["b", "w"] as const).map((color) => (
              <div key={color} className="grid grid-cols-7 gap-1 bg-[#1f1e1b] p-1.5 rounded border border-white/10">
                {pieces.map((p) => {
                  const selected =
                    selectedBrush !== "erase" &&
                    selectedBrush?.color === color &&
                    selectedBrush?.type === p;
                  return (
                    <button
                      key={`${color}-${p}`}
                      type="button"
                      onClick={() => onChangeBrush(selected ? null : { type: p, color })}
                      className={`aspect-square rounded flex items-center justify-center p-1 transition ${
                        selected ? "bg-[#81b64c]/35 ring-2 ring-[#81b64c]" : "hover:bg-white/10"
                      }`}
                    >
                      <ChessPiece type={p} color={color} className="w-full h-full" />
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onChangeBrush(selectedBrush === "erase" ? null : "erase")}
                  title="Eraser"
                  className={`aspect-square rounded flex items-center justify-center transition ${
                    selectedBrush === "erase"
                      ? "bg-red-500/30 ring-2 ring-red-400 text-white"
                      : "text-[#9e9c98] hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Eraser className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Turn + Quick Reset/Flip/Clear */}
          <div className="flex items-center gap-2">
            <select
              value={setupTurn}
              onChange={(e) => setTurn(e.target.value as Color)}
              className="flex-1 bg-[#34312d] border border-white/10 rounded px-3 py-2 text-xs font-semibold text-white"
            >
              <option value="w">White to move</option>
              <option value="b">Black to move</option>
            </select>
            <button
              type="button"
              onClick={onFlipSetupOrientation}
              title="Flip Board"
              className="p-2 rounded bg-[#34312d] hover:bg-[#423e39] text-[#dad8d4]"
            >
              <FlipVertical2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeSetupFen(START_FEN)}
              title="Starting Position"
              className="p-2 rounded bg-[#34312d] hover:bg-[#423e39] text-[#dad8d4]"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeSetupFen(EMPTY_FEN)}
              title="Clear Board"
              className="p-2 rounded bg-[#34312d] hover:bg-[#423e39] text-[#dad8d4]"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          {/* Castling Rights */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-1.5">
              <div className="font-bold text-[#c7c5c0]">White</div>
              <label className="flex items-center gap-2 text-[#dad8d4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={castling.includes("K")}
                  onChange={() => toggleCastling("K")}
                  className="accent-[#81b64c]"
                />
                <span>(O-O)</span>
              </label>
              <label className="flex items-center gap-2 text-[#dad8d4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={castling.includes("Q")}
                  onChange={() => toggleCastling("Q")}
                  className="accent-[#81b64c]"
                />
                <span>(O-O-O)</span>
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="font-bold text-[#c7c5c0]">Black</div>
              <label className="flex items-center gap-2 text-[#dad8d4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={castling.includes("k")}
                  onChange={() => toggleCastling("k")}
                  className="accent-[#81b64c]"
                />
                <span>(O-O)</span>
              </label>
              <label className="flex items-center gap-2 text-[#dad8d4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={castling.includes("q")}
                  onChange={() => toggleCastling("q")}
                  className="accent-[#81b64c]"
                />
                <span>(O-O-O)</span>
              </label>
            </div>
          </div>

          {/* Live FEN */}
          <div>
            <label className="block text-[11px] font-bold text-[#9e9c98] mb-1">FEN</label>
            <input
              type="text"
              value={setupFen}
              onChange={(e) => {
                onChangeSetupFen(e.target.value);
                setSetupError(null);
              }}
              className="w-full bg-[#34312d] border border-white/10 rounded px-2.5 py-1.5 text-[11px] font-mono text-white"
            />
          </div>

          {setupError && <p className="text-xs text-red-400">{setupError}</p>}

          <button
            type="button"
            onClick={() => {
              try {
                new Chess(setupFen);
                const ok = onLoadPgnOrFen(setupFen);
                if (!ok) setSetupError("Invalid chess position (ensure both Kings are present).");
              } catch {
                setSetupError("Invalid position — make sure both White and Black Kings are on the board.");
              }
            }}
            className="chess-btn-green w-full py-2.5 rounded-xl text-sm font-extrabold"
          >
            Load
          </button>
        </div>
      </div>
    );
  }

  /* ================== GAME COLLECTIONS (Screenshot 5) ================== */
  if (subview === "collections") {
    const filteredCollections = collections.filter(
      (c) => !collectionQuery.trim() || c.name.toLowerCase().includes(collectionQuery.toLowerCase())
    );
    return (
      <div className="flex flex-col h-full">
        <div className="py-3 px-4 border-b border-white/10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChangeSubview("hub")}
            className="text-[#9e9c98] hover:text-white p-1"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <ArchiveFolderIcon className="w-5 h-5" />
            <span>Game Collections</span>
          </div>
          <span className="w-6" />
        </div>

        <div className="p-3 border-b border-white/10 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#8b8985] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={collectionQuery}
              onChange={(e) => setCollectionQuery(e.target.value)}
              placeholder="Search Game Collections"
              className="w-full bg-[#34312d] border border-white/10 rounded pl-8 pr-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => setCreatingCollection((v) => !v)}
            className="px-3.5 py-1.5 rounded-lg bg-[#81b64c] hover:bg-[#93c75a] text-xs font-bold text-white"
          >
            New
          </button>
        </div>

        {creatingCollection && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCollectionName.trim()) return;
              onCreateCollection(newCollectionName.trim());
              setNewCollectionName("");
              setCreatingCollection(false);
            }}
            className="p-3 bg-[#1f1e1b] border-b border-white/10 flex gap-2"
          >
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="Collection title..."
              className="flex-1 bg-[#34312d] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
            />
            <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-[#81b64c] text-xs font-bold text-white">
              Create
            </button>
          </form>
        )}

        <div className="grid grid-cols-3 border-b border-white/10 text-[11px] font-bold">
          {[
            { id: "yours" as const, label: `Your collections ${collections.length}` },
            { id: "shared" as const, label: "Shared with you 0" },
            { id: "community" as const, label: "Explore" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCollectionTab(t.id)}
              className={`py-2.5 border-b-2 transition ${
                collectionTab === t.id
                  ? "text-white border-white"
                  : "text-[#9e9c98] border-transparent hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 p-4 overflow-y-auto">
          {collectionTab !== "yours" || filteredCollections.length === 0 ? (
            <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center space-y-3">
              <ArchiveFolderIcon className="w-10 h-10 opacity-70" />
              <p className="text-xs text-[#9e9c98]">
                {collectionTab === "shared"
                  ? "No collections shared with you yet"
                  : "You haven't created any Game Collections yet"}
              </p>
              {collectionTab === "yours" && (
                <button
                  type="button"
                  onClick={() => setCreatingCollection(true)}
                  className="px-4 py-2 rounded-xl bg-[#34312d] hover:bg-[#413d38] text-xs font-bold text-white"
                >
                  Create Collection
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredCollections.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded bg-[#312e2b] border border-white/10 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-white">{c.name}</div>
                    <div className="text-[11px] text-[#9e9c98]">{c.createdAt}</div>
                  </div>
                  <button
                    type="button"
                    onClick={onStartNewAnalysis}
                    className="px-2.5 py-1 rounded bg-[#81b64c] text-white font-bold"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ================== GAME SEARCH (Screenshot 6) ================== */
  if (subview === "search") {
    return (
      <div className="flex flex-col h-full">
        <div className="py-3 px-4 border-b border-white/10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChangeSubview("hub")}
            className="text-[#9e9c98] hover:text-white p-1"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Search className="w-4 h-4 text-amber-400" />
            <span>Game Search</span>
          </div>
          <span className="w-6" />
        </div>

        <div className="p-3 border-b border-white/10 space-y-2">
          <select
            value={searchModeFilter}
            onChange={(e) => setSearchModeFilter(e.target.value as "all" | "online" | "bot" | "coach")}
            className="w-full bg-[#34312d] border border-white/10 rounded px-2.5 py-1.5 text-xs font-semibold text-white"
          >
            <option value="all">All Saved Games</option>
            <option value="online">Live Games</option>
            <option value="bot">Bot Games</option>
            <option value="coach">Coach Games</option>
          </select>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#8b8985] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchPlayerInput}
                onChange={(e) => setSearchPlayerInput(e.target.value)}
                placeholder="Search Player"
                className="w-full bg-[#34312d] border border-white/10 rounded pl-8 pr-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <select
              value={searchColorFilter}
              onChange={(e) => setSearchColorFilter(e.target.value as "any" | "w" | "b")}
              className="bg-[#34312d] border border-white/10 rounded px-2.5 py-1.5 text-xs font-semibold text-white"
            >
              <option value="any">Any Color</option>
              <option value="w">White</option>
              <option value="b">Black</option>
            </select>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearchPlayerInput("");
                setSearchModeFilter("all");
                setSearchColorFilter("any");
              }}
              className="text-[11px] font-semibold text-[#9e9c98] hover:text-white inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] px-3">
          {searchedGames.length === 0 ? (
            <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center space-y-2 px-4">
              <Search className="w-8 h-8 text-[#8b8985]" />
              <div className="text-xs font-bold text-white">No Matching Games</div>
              <p className="text-[11px] text-[#9e9c98]">
                Play a match or adjust filters to find saved games.
              </p>
            </div>
          ) : (
            searchedGames.map((g) => {
              const selected = selectedSearchGameId === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedSearchGameId(g.id)}
                  className={`w-full text-left py-2.5 px-2 flex items-center justify-between gap-2 transition rounded ${
                    selected ? "bg-[#81b64c]/20 border border-[#81b64c]" : "hover:bg-white/[0.04]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {g.white_name} ({g.white_rating}) vs {g.black_name} ({g.black_rating})
                    </div>
                    <div className="text-[11px] text-[#9e9c98] truncate">
                      {g.opening_name || g.mode} · {g.moves_count} moves
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#81b64c]">{g.result}</span>
                </button>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            disabled={searchedGames.length === 0}
            onClick={() => {
              const target =
                searchedGames.find((g) => g.id === selectedSearchGameId) || searchedGames[0];
              if (target) onLoadSavedGame(target);
            }}
            className="chess-btn-green w-full py-2.5 rounded-xl text-xs font-extrabold disabled:opacity-40"
          >
            Load Games
          </button>
        </div>
      </div>
    );
  }

  /* ================== SAVED ANALYSIS (Screenshot 1) ================== */
  if (subview === "saved") {
    return (
      <div className="flex flex-col h-full">
        <div className="py-3 px-4 border-b border-white/10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChangeSubview("hub")}
            className="text-[#9e9c98] hover:text-white p-1"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <AnalysisNavIcon className="w-5 h-5" />
            <span>Saved Analysis</span>
          </div>
          <span className="w-6" />
        </div>

        <div className="flex-1 p-4 overflow-y-auto">
          {savedAnalyses.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center space-y-3">
              <Search className="w-9 h-9 text-[#8b8985]" />
              <p className="text-xs text-[#9e9c98]">No saved analysis</p>
              <button
                type="button"
                onClick={onStartNewAnalysis}
                className="chess-btn-green px-5 py-2 rounded-xl text-xs font-extrabold"
              >
                New Analysis
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {savedAnalyses.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#312e2b] border border-white/10 rounded p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{item.title}</div>
                    <div className="text-[11px] text-[#9e9c98]">
                      {item.whiteName} vs {item.blackName} · {item.createdAt}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadPgnOrFen(item.pgn)}
                      className="px-3 py-1 rounded-lg bg-[#81b64c] text-xs font-bold text-white"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedAnalysis(item.id)}
                      className="p-1 text-[#9e9c98] hover:text-red-400"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ================== CLASSROOM (Screenshot 2) ================== */
  return (
    <div className="flex flex-col h-full">
      <div className="py-3 px-4 border-b border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onChangeSubview("hub")}
          className="text-[#9e9c98] hover:text-white p-1"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm font-extrabold text-white">
          <CoachAvatar className="w-5 h-5 rounded" />
          <span>Classroom</span>
        </div>
        <span className="w-6" />
      </div>

      <div className="p-5 flex-1 flex flex-col items-center justify-center space-y-5">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-lg bg-[#81b64c]/20 border border-[#81b64c]/40 flex items-center justify-center mx-auto">
            <Compass className="w-7 h-7 text-[#81b64c]" />
          </div>
          <h2 className="text-base font-extrabold text-white">Shared Classroom</h2>
          <p className="text-xs text-[#9e9c98] max-w-xs">
            Create an interactive study room or join an existing Room ID to analyze positions together.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const code = `ROOM-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
            setClassroomCode(code);
            setClassroomError(null);
          }}
          className="w-full py-3 rounded-xl bg-[#34312d] hover:bg-[#413d38] border border-white/10 text-sm font-extrabold text-white flex items-center justify-center gap-2 transition"
        >
          <span className="w-5 h-5 rounded-full bg-[#81b64c] text-white flex items-center justify-center text-xs font-black">
            +
          </span>
          <span>New Room</span>
        </button>

        {classroomCode && (
          <div className="w-full bg-[#1f1e1b] border border-[#81b64c]/40 rounded-md p-3 text-center space-y-2">
            <div className="text-[11px] font-bold uppercase text-[#81b64c]">Active Room Created</div>
            <div className="font-mono text-sm font-black text-white">{classroomCode}</div>
            <button
              type="button"
              onClick={onStartNewAnalysis}
              className="chess-btn-green w-full py-2 rounded-xl text-xs font-bold"
            >
              Open Shared Analysis Board
            </button>
          </div>
        )}

        <div className="w-full space-y-1.5">
          <div className="text-xs font-bold text-[#c7c5c0] text-center">Join Room</div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!joinRoomInput.trim()) {
                setClassroomError("Enter a valid Room ID.");
                return;
              }
              setClassroomCode(joinRoomInput.trim().toUpperCase());
              setClassroomError(null);
              onStartNewAnalysis();
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={joinRoomInput}
              onChange={(e) => {
                setJoinRoomInput(e.target.value);
                setClassroomError(null);
              }}
              placeholder="Enter Room ID"
              className="flex-1 bg-[#34312d] border border-white/10 rounded px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="px-3 rounded bg-[#34312d] hover:bg-[#413d38] border border-white/10 text-white"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
          {classroomError && <p className="text-[11px] text-red-400">{classroomError}</p>}
        </div>
      </div>

      <div className="p-3 border-t border-white/10 text-center text-[11px] text-[#8b8985] flex items-center justify-center gap-1.5">
        <FolderOpen className="w-3.5 h-3.5" />
        <span>Live Analysis Sync Ready</span>
      </div>
    </div>
  );
}

export function applySetupSquareClick(
  fen: string,
  row: number,
  col: number,
  brush: { type: PieceSymbol; color: Color } | "erase" | null
): string {
  const matrix = fenToPlacementMatrix(fen);
  if (brush === "erase") {
    matrix[row][col] = null;
  } else if (brush) {
    matrix[row][col] = { type: brush.type, color: brush.color };
  } else {
    matrix[row][col] = matrix[row][col] ? null : { type: "p", color: "w" };
  }
  const parts = fen.split(" ");
  parts[0] = matrixToPlacement(matrix);
  if (parts.length < 6) {
    return `${parts[0]} w - - 0 1`;
  }
  return parts.join(" ");
}

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Chess, Color, PieceSymbol, Square } from "chess.js";
import { ChessPiece } from "./ChessPiece";
import { BOARD_THEMES, BoardThemeId } from "@/lib/themes";
import { useApp } from "./AppProvider";

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

export interface SquareBadge {
  square: string;
  label: string;
  bg: string;
  textColor?: string;
}

export interface PremoveSpec {
  from: string;
  to: string;
}

interface ChessBoardProps {
  fen: string;
  orientation?: Color;
  interactive?: boolean;
  allowedColor?: Color | "both" | "none";
  lastMove?: { from: string; to: string } | null;
  arrows?: BoardArrow[];
  squareBadge?: SquareBadge | null;
  themeId?: BoardThemeId;
  hideCoords?: boolean;
  premove?: PremoveSpec | null;
  allowPremove?: boolean;
  onPremoveChange?: (pm: PremoveSpec | null) => void;
  onMove?: (from: string, to: string, promotion?: PieceSymbol) => boolean | void;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

function squareToPercent(sq: string, orientation: Color): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  const col = orientation === "w" ? fileIdx : 7 - fileIdx;
  const row = orientation === "w" ? rankIdx : 7 - rankIdx;
  return {
    x: col * 12.5 + 6.25,
    y: row * 12.5 + 6.25,
  };
}

export const ChessBoard = React.memo(function ChessBoard({
  fen,
  orientation = "w",
  interactive = true,
  allowedColor = "both",
  lastMove = null,
  arrows = [],
  squareBadge = null,
  themeId,
  hideCoords = false,
  premove = null,
  allowPremove = false,
  onPremoveChange,
  onMove,
}: ChessBoardProps) {
  const { boardSettings } = useApp();
  const {
    boardTheme,
    pieceStyle,
    coordsMode,
    highlightLastMove,
    showLegalMoves,
    moveMethod,
    pieceAnimations,
    whiteAlwaysOnBottom,
  } = boardSettings;
  const theme = BOARD_THEMES[themeId ?? boardTheme];
  const effectiveOrientation: Color = whiteAlwaysOnBottom ? "w" : orientation;

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{
    from: Square;
    to: Square;
    color: Color;
  } | null>(null);

  const [markedSquares, setMarkedSquares] = useState<Set<string>>(new Set());
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const rightDragStartRef = useRef<string | null>(null);
  const [draggingFrom, setDraggingFrom] = useState<Square | null>(null);
  const suppressNextClickRef = useRef(false);
  const pointerIsTouchRef = useRef(false);
  const touchCleanupRef = useRef<(() => void) | null>(null);
  const tryMoveRef = useRef<(from: Square, to: Square) => void>(() => {});
  const [touchDrag, setTouchDrag] = useState<{
    from: Square;
    over: Square | null;
    type: PieceSymbol;
    color: Color;
    clientX: number;
    clientY: number;
    size: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      touchCleanupRef.current?.();
    };
  }, []);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const board = useMemo(() => chess.board(), [chess]);
  const turn = chess.turn();
  const inCheck = chess.inCheck();

  const canMoveTurn =
    interactive && (allowedColor === "both" || allowedColor === turn);
  const canQueuePremove =
    allowPremove &&
    !canMoveTurn &&
    (allowedColor === "w" || allowedColor === "b");

  const activeSelectedSquare: Square | null = useMemo(() => {
    if (!selectedSquare) return null;
    const p = chess.get(selectedSquare);
    if (!p) return null;
    if (canMoveTurn && p.color === turn && (allowedColor === "both" || p.color === allowedColor)) {
      return selectedSquare;
    }
    if (canQueuePremove && p.color === allowedColor) {
      return selectedSquare;
    }
    return null;
  }, [allowedColor, canMoveTurn, canQueuePremove, chess, selectedSquare, turn]);

  const activePendingPromo = useMemo(() => {
    if (!pendingPromo || !canMoveTurn) return null;
    const p = chess.get(pendingPromo.from);
    if (!p || p.color !== turn) return null;
    return pendingPromo;
  }, [canMoveTurn, chess, pendingPromo, turn]);

  const legalTargets = useMemo(() => {
    const map = new Map<string, boolean>();
    if (!activeSelectedSquare || !canMoveTurn) return map;
    const moves = chess.moves({ square: activeSelectedSquare, verbose: true });
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, activeSelectedSquare, canMoveTurn]);

  const kingInCheckSquare = useMemo(() => {
    if (!inCheck) return null;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece && piece.type === "k" && piece.color === turn) {
          return `${FILES[c]}${RANKS[r]}`;
        }
      }
    }
    return null;
  }, [board, inCheck, turn]);

  const tryMove = (from: Square, to: Square) => {
    if (canQueuePremove && onPremoveChange) {
      if (from !== to) {
        onPremoveChange({ from, to });
      }
      setSelectedSquare(null);
      return;
    }

    if (!canMoveTurn || !onMove) return;
    const moves = chess.moves({ square: from, verbose: true });
    const matching = moves.filter((m) => m.to === to);
    if (matching.length === 0) {
      setSelectedSquare(null);
      return;
    }

    const needsPromo = matching.some((m) => Boolean(m.promotion));
    if (needsPromo) {
      const piece = chess.get(from);
      setPendingPromo({
        from,
        to,
        color: piece?.color || turn,
      });
      setSelectedSquare(null);
      return;
    }

    onMove(from, to);
    setSelectedSquare(null);
    setMarkedSquares(new Set());
    setUserArrows([]);
  };
  tryMoveRef.current = tryMove;

  const startTouchPieceDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    fromSq: Square,
    pieceType: PieceSymbol,
    pieceColor: Color
  ) => {
    if (e.pointerType !== "touch" && e.pointerType !== "pen") {
      pointerIsTouchRef.current = false;
      return;
    }
    pointerIsTouchRef.current = true;
    touchCleanupRef.current?.();

    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const rect = e.currentTarget.getBoundingClientRect();
    const dragSize = Math.max(42, Math.round(rect.width * 1.15));
    let active = false;

    const getSquareAtPoint = (x: number, y: number): Square | null => {
      const target = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-square]");
      return (target?.dataset.square as Square | undefined) || null;
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      touchCleanupRef.current = null;
    };

    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!active) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 8) return;
        active = true;
        setSelectedSquare(fromSq);
      }
      const over = getSquareAtPoint(ev.clientX, ev.clientY);
      setTouchDrag({
        from: fromSq,
        over,
        type: pieceType,
        color: pieceColor,
        clientX: ev.clientX,
        clientY: ev.clientY,
        size: dragSize,
      });
    };

    const handleEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      setTouchDrag(null);
      if (!active) return;

      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 120);

      if (ev.type === "pointercancel") return;
      const targetSq = getSquareAtPoint(ev.clientX, ev.clientY);
      if (targetSq && targetSq !== fromSq) {
        tryMoveRef.current(fromSq, targetSq);
      }
    };

    touchCleanupRef.current = cleanup;
    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerup", handleEnd, { passive: true });
    window.addEventListener("pointercancel", handleEnd, { passive: true });
  };

  const handleSquareClick = (sq: Square) => {
    if (suppressNextClickRef.current) return;
    if (markedSquares.size > 0 || userArrows.length > 0) {
      setMarkedSquares(new Set());
      setUserArrows([]);
    }

    if (canQueuePremove && onPremoveChange) {
      if (premove) {
        onPremoveChange(null);
      }
      if (activeSelectedSquare === sq) {
        setSelectedSquare(null);
        return;
      }
      if (activeSelectedSquare) {
        onPremoveChange({ from: activeSelectedSquare, to: sq });
        setSelectedSquare(null);
        return;
      }
      const p = chess.get(sq);
      if (p && p.color === allowedColor) {
        setSelectedSquare(sq);
      }
      return;
    }

    if (!canMoveTurn) return;

    if (activeSelectedSquare === sq) {
      setSelectedSquare(null);
      return;
    }

    if (activeSelectedSquare && legalTargets.has(sq)) {
      if (moveMethod !== "drag") {
        tryMove(activeSelectedSquare, sq);
      }
      return;
    }

    const piece = chess.get(sq);
    if (piece && piece.color === turn) {
      if (allowedColor === "both" || piece.color === allowedColor) {
        setSelectedSquare(sq);
        return;
      }
    }

    setSelectedSquare(null);
  };

  const displayRanks =
    effectiveOrientation === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const displayFiles =
    effectiveOrientation === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  const allArrows = [...arrows, ...userArrows];

  return (
    <div
      className="relative w-full aspect-square select-none rounded-[4px] overflow-hidden shadow-[0_8px_28px_rgba(0,0,0,0.48)]"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {displayRanks.map((rIdx, visualRow) =>
          displayFiles.map((fIdx, visualCol) => {
            const sqName = `${FILES[fIdx]}${RANKS[rIdx]}` as Square;
            const isLight = (rIdx + fIdx) % 2 === 0;
            const piece = board[rIdx][fIdx];
            const isSelected = activeSelectedSquare === sqName;
            const isLast =
              highlightLastMove &&
              lastMove &&
              (lastMove.from === sqName || lastMove.to === sqName);
            const isPremove =
              premove && (premove.from === sqName || premove.to === sqName);
            const isLegal = showLegalMoves && legalTargets.has(sqName);
            const isCaptureTarget = showLegalMoves && legalTargets.get(sqName) === true;
            const isKingCheck = kingInCheckSquare === sqName;
            const isMarked = markedSquares.has(sqName);

            let bg = isLight ? theme.light : theme.dark;
            if (isSelected || isLast) {
              bg = isLight ? theme.highlightLight : theme.highlightDark;
            }

            const coordColor = isLight ? theme.dark : theme.light;
            const coordsVisible = coordsMode !== "none" && !hideCoords;
            const showRank = coordsVisible && visualCol === 0;
            const showFile = coordsVisible && visualRow === 7;
            const hasBadge = squareBadge && squareBadge.square === sqName;

            return (
              <div
                key={sqName}
                data-square={sqName}
                role="button"
                aria-label={`Square ${sqName}${piece ? ` ${piece.color}${piece.type}` : ""}`}
                onClick={() => handleSquareClick(sqName)}
                onMouseDown={(e) => {
                  if (e.button === 2) {
                    rightDragStartRef.current = sqName;
                  }
                }}
                onMouseUp={(e) => {
                  if (e.button === 2 && rightDragStartRef.current) {
                    const startSq = rightDragStartRef.current;
                    rightDragStartRef.current = null;
                    if (startSq === sqName) {
                      setMarkedSquares((prev) => {
                        const next = new Set(prev);
                        if (next.has(sqName)) next.delete(sqName);
                        else next.add(sqName);
                        return next;
                      });
                    } else {
                      setUserArrows((prev) => {
                        const exists = prev.some(
                          (a) => a.from === startSq && a.to === sqName
                        );
                        if (exists) {
                          return prev.filter(
                            (a) => !(a.from === startSq && a.to === sqName)
                          );
                        }
                        return [
                          ...prev,
                          { from: startSq, to: sqName, color: "rgba(255, 170, 0, 0.85)" },
                        ];
                      });
                    }
                  }
                }}
                onDragOver={(e) => {
                  if (canMoveTurn || canQueuePremove) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromSq = (e.dataTransfer.getData("text/plain") ||
                    draggingFrom) as Square | null;
                  setDraggingFrom(null);
                  if (fromSq && fromSq !== sqName) {
                    tryMove(fromSq, sqName);
                  }
                }}
                style={{ backgroundColor: bg, touchAction: "manipulation" }}
                className="relative flex items-center justify-center cursor-pointer"
              >
                {isMarked && (
                  <div className="absolute inset-0 bg-[#eb6150]/70 pointer-events-none" />
                )}

                {isPremove && (
                  <div className="absolute inset-0 bg-[#f43f5e]/55 pointer-events-none" />
                )}

                {touchDrag?.over === sqName && touchDrag.from !== sqName && (
                  <div className="absolute inset-0 ring-4 ring-inset ring-white/50 pointer-events-none z-20" />
                )}

                {isKingCheck && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(235, 35, 35, 0.94) 0%, rgba(235, 35, 35, 0.48) 55%, rgba(235, 35, 35, 0) 80%)",
                    }}
                  />
                )}

                {showRank && (
                  <span
                    style={{ color: coordColor }}
                    className="absolute top-[2px] left-[4px] text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none"
                  >
                    {RANKS[rIdx]}
                  </span>
                )}
                {showFile && (
                  <span
                    style={{ color: coordColor }}
                    className="absolute bottom-[2px] right-[4px] text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none"
                  >
                    {FILES[fIdx]}
                  </span>
                )}

                {piece && (() => {
                  const isLanding = lastMove && lastMove.to === sqName;
                  let moveStyle: React.CSSProperties | undefined;
                  if (isLanding && lastMove.from.length === 2 && lastMove.to.length === 2) {
                    const fromF = FILES.indexOf(lastMove.from[0]);
                    const fromR = RANKS.indexOf(lastMove.from[1]);
                    const toF = FILES.indexOf(lastMove.to[0]);
                    const toR = RANKS.indexOf(lastMove.to[1]);
                    if (fromF >= 0 && fromR >= 0 && toF >= 0 && toR >= 0) {
                      const dCol = effectiveOrientation === "w" ? fromF - toF : toF - fromF;
                      const dRow = effectiveOrientation === "w" ? fromR - toR : toR - fromR;
                      moveStyle = {
                        ["--move-dx" as string]: `${dCol * 115}%`,
                        ["--move-dy" as string]: `${dRow * 115}%`,
                      };
                    }
                  }
                  const canDragPiece =
                    moveMethod !== "click" &&
                    ((canMoveTurn &&
                      piece.color === turn &&
                      (allowedColor === "both" || piece.color === allowedColor)) ||
                      (canQueuePremove && piece.color === allowedColor));
                  return (
                    <div
                      key={
                        isLanding && pieceAnimations !== "none"
                          ? `${sqName}-${lastMove.from}-${lastMove.to}-${piece.color}${piece.type}`
                          : sqName
                      }
                      style={{
                        ...moveStyle,
                        touchAction: canDragPiece ? "none" : "manipulation",
                      }}
                      draggable={canDragPiece}
                      onPointerDown={(e) => {
                        if (canDragPiece) {
                          startTouchPieceDrag(e, sqName, piece.type, piece.color);
                        }
                      }}
                      onDragStart={(e) => {
                        if (pointerIsTouchRef.current) {
                          e.preventDefault();
                          return;
                        }
                        setDraggingFrom(sqName);
                        setSelectedSquare(sqName);
                        e.dataTransfer.setData("text/plain", sqName);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => setDraggingFrom(null)}
                      className={`w-[87%] h-[87%] z-10 transition-transform duration-100 hover:scale-[1.04] ${
                        isLanding && pieceAnimations !== "none" ? "chess-piece-glide" : ""
                      } ${touchDrag?.from === sqName ? "opacity-25" : ""} ${
                        isSelected ? "scale-[1.06] drop-shadow-[0_6px_10px_rgba(0,0,0,0.45)]" : ""
                      }`}
                    >
                      <ChessPiece
                        type={piece.type}
                        color={piece.color}
                        styleId={pieceStyle}
                      />
                    </div>
                  );
                })()}

                {hasBadge && (
                  <div
                    style={{
                      backgroundColor: squareBadge.bg,
                      color: squareBadge.textColor || "#ffffff",
                    }}
                    className="absolute -top-0.5 -right-0.5 sm:top-0.5 sm:right-0.5 w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[10px] sm:text-[11px] font-black shadow-md border border-black/30 z-30 pointer-events-none"
                  >
                    {squareBadge.label}
                  </div>
                )}

                {isLegal && !isCaptureTarget && (
                  <div className="absolute w-[30%] h-[30%] rounded-full bg-black/18 pointer-events-none z-20" />
                )}
                {isLegal && isCaptureTarget && (
                  <div className="absolute inset-[5%] rounded-full border-[5px] sm:border-[6px] border-black/20 pointer-events-none z-20" />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* SVG Arrows Overlay */}
      {allArrows.length > 0 && (
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none z-30"
        >
          <defs>
            <marker
              id="arrowhead-orange"
              markerWidth="4"
              markerHeight="4"
              refX="2.5"
              refY="2"
              orient="auto"
            >
              <polygon points="0 0, 4 2, 0 4" fill="rgba(255, 170, 0, 0.9)" />
            </marker>
            <marker
              id="arrowhead-green"
              markerWidth="4"
              markerHeight="4"
              refX="2.5"
              refY="2"
              orient="auto"
            >
              <polygon points="0 0, 4 2, 0 4" fill="rgba(129, 182, 76, 0.92)" />
            </marker>
          </defs>
          {allArrows.map((arrow, idx) => {
            const p1 = squareToPercent(arrow.from, effectiveOrientation);
            const p2 = squareToPercent(arrow.to, effectiveOrientation);
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy) || 1;
            const shorten = 2.6;
            const endX = p2.x - (dx / len) * shorten;
            const endY = p2.y - (dy / len) * shorten;
            const isGreen = arrow.color?.includes("129") || arrow.color === "green";
            return (
              <line
                key={`${arrow.from}-${arrow.to}-${idx}`}
                x1={p1.x}
                y1={p1.y}
                x2={endX}
                y2={endY}
                stroke={arrow.color || "rgba(129, 182, 76, 0.9)"}
                strokeWidth="2.1"
                strokeLinecap="round"
                markerEnd={isGreen ? "url(#arrowhead-green)" : "url(#arrowhead-orange)"}
              />
            );
          })}
        </svg>
      )}

      {/* Floating Piece Ghost during Touch Drag */}
      {touchDrag && (
        <div
          style={{
            left: touchDrag.clientX,
            top: touchDrag.clientY - 12,
            width: touchDrag.size,
            height: touchDrag.size,
          }}
          className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none z-50 drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)]"
        >
          <ChessPiece
            type={touchDrag.type}
            color={touchDrag.color}
            styleId={pieceStyle}
          />
        </div>
      )}

      {/* Pawn Promotion Picker Modal */}
      {activePendingPromo && (
        <div className="absolute inset-0 bg-black/55 z-40 flex items-center justify-center">
          <div className="bg-[#262421] border border-white/15 rounded-xl p-3 shadow-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-[#bababa] text-center mb-2">
              Promote Pawn
            </p>
            <div className="flex items-center gap-2">
              {(["q", "r", "b", "n"] as PieceSymbol[]).map((promoType) => (
                <button
                  key={promoType}
                  onClick={() => {
                    onMove?.(activePendingPromo.from, activePendingPromo.to, promoType);
                    setPendingPromo(null);
                  }}
                  className="w-14 h-14 rounded-lg bg-[#383531] hover:bg-[#81b64c]/30 border border-white/10 p-1.5 transition"
                >
                  <ChessPiece
                    type={promoType}
                    color={activePendingPromo.color}
                    styleId={pieceStyle}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

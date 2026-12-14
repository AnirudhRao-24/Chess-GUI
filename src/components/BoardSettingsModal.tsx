"use client";

import React, { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";
import { PieceSymbol } from "chess.js";
import {
  BoardSettingsState,
  CoordsMode,
  MoveClassStyle,
  MoveMethod,
  PieceAnimationSpeed,
  PieceNotationMode,
  PieceStyleId,
  SoundThemeId,
  useApp,
} from "./AppProvider";
import { BOARD_THEMES, BoardThemeId } from "@/lib/themes";
import { ChessPiece } from "./ChessPiece";

const BACK_RANK: PieceSymbol[] = ["r", "n", "b", "q", "k", "b", "n", "r"];

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? "bg-[#81b64c]" : "bg-[#5c5955]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

function SettingSelect<T extends string>({
  id,
  value,
  onChange,
  options,
}: {
  id: string;
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="w-[150px] sm:w-[215px] shrink-0 h-9 px-3 rounded-[4px] bg-[#363430] border border-white/10 text-[13px] font-medium text-white focus:outline-none focus:border-[#81b64c]"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value} className="bg-[#262421] text-white">
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function BoardSettingsModal() {
  const { settingsOpen, setSettingsOpen, boardSettings, applyBoardSettings } = useApp();
  const [draft, setDraft] = useState<BoardSettingsState>(boardSettings);

  useEffect(() => {
    if (settingsOpen) {
      queueMicrotask(() => setDraft(boardSettings));
    }
  }, [boardSettings, settingsOpen]);

  if (!settingsOpen) return null;

  const previewTheme = BOARD_THEMES[draft.boardTheme];

  const handleSave = () => {
    applyBoardSettings(draft);
    setSettingsOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        className="bg-[#262421] border border-white/10 rounded-[8px] w-full max-w-[460px] max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Live Preview Strip (2 ranks x 8 files) */}
          <div className="rounded-[4px] overflow-hidden border border-black/40 shadow-md">
            <div className="grid grid-cols-8">
              {BACK_RANK.map((pieceType, col) => {
                const isLight = col % 2 === 0;
                return (
                  <div
                    key={`r8-${col}`}
                    style={{
                      backgroundColor: isLight ? previewTheme.light : previewTheme.dark,
                    }}
                    className="aspect-square flex items-center justify-center p-0.5"
                  >
                    <ChessPiece
                      type={pieceType}
                      color="b"
                      styleId={draft.pieceStyle}
                    />
                  </div>
                );
              })}
              {BACK_RANK.map((_, col) => {
                const isLight = col % 2 === 1;
                return (
                  <div
                    key={`r7-${col}`}
                    style={{
                      backgroundColor: isLight ? previewTheme.light : previewTheme.dark,
                    }}
                    className="aspect-square flex items-center justify-center p-0.5"
                  >
                    <ChessPiece type="p" color="b" styleId={draft.pieceStyle} />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pieces */}
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="setting-pieces" className="text-[13px] font-semibold text-white/90">
              Pieces
            </label>
            <SettingSelect<PieceStyleId>
              id="setting-pieces"
              value={draft.pieceStyle}
              onChange={(v) => setDraft((d) => ({ ...d, pieceStyle: v }))}
              options={[
                { value: "neo", label: "Neo" },
                { value: "classic", label: "Classic" },
                { value: "wood", label: "Wood" },
              ]}
            />
          </div>

          {/* Board */}
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="setting-board" className="text-[13px] font-semibold text-white/90">
              Board
            </label>
            <SettingSelect<BoardThemeId>
              id="setting-board"
              value={draft.boardTheme}
              onChange={(v) => setDraft((d) => ({ ...d, boardTheme: v }))}
              options={[
                { value: "green", label: "Green" },
                { value: "brown", label: "Brown" },
                { value: "blue", label: "Blue" },
                { value: "tournament", label: "Tournament" },
              ]}
            />
          </div>

          {/* Showcase Opponent Theme */}
          <div className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-[13px] font-semibold text-white/90">
              Showcase Opponent Theme
            </span>
            <ToggleSwitch
              checked={draft.showcaseOpponentTheme}
              ariaLabel="Showcase Opponent Theme"
              onChange={(v) => setDraft((d) => ({ ...d, showcaseOpponentTheme: v }))}
            />
          </div>

          {/* Special Themes */}
          <div className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-[13px] font-semibold text-white/90 flex items-center gap-1.5">
              <span>Special Themes</span>
              <HelpCircle className="w-3.5 h-3.5 text-white/40" />
            </span>
            <ToggleSwitch
              checked={draft.specialThemes}
              ariaLabel="Special Themes"
              onChange={(v) => setDraft((d) => ({ ...d, specialThemes: v }))}
            />
          </div>

          {/* Show Board Coordinates */}
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="setting-coords" className="text-[13px] font-semibold text-white/90">
              Show Board Coordinates
            </label>
            <SettingSelect<CoordsMode>
              id="setting-coords"
              value={draft.coordsMode}
              onChange={(v) => setDraft((d) => ({ ...d, coordsMode: v }))}
              options={[
                { value: "inside", label: "Inside" },
                { value: "outside", label: "Outside" },
                { value: "none", label: "None" },
              ]}
            />
          </div>

          {/* Piece Notation */}
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="setting-notation" className="text-[13px] font-semibold text-white/90">
              Piece Notation
            </label>
            <SettingSelect<PieceNotationMode>
              id="setting-notation"
              value={draft.pieceNotation}
              onChange={(v) => setDraft((d) => ({ ...d, pieceNotation: v }))}
              options={[
                { value: "figurine", label: "Figurine" },
                { value: "text", label: "Text" },
              ]}
            />
          </div>

          {/* Move Classification Style */}
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="setting-class-style" className="text-[13px] font-semibold text-white/90">
              Move Classification Style
            </label>
            <SettingSelect<MoveClassStyle>
              id="setting-class-style"
              value={draft.moveClassificationStyle}
              onChange={(v) => setDraft((d) => ({ ...d, moveClassificationStyle: v }))}
              options={[
                { value: "default", label: "Default" },
                { value: "minimal", label: "Minimal" },
              ]}
            />
          </div>

          {/* Piece Animations */}
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="setting-anim" className="text-[13px] font-semibold text-white/90">
              Piece Animations
            </label>
            <SettingSelect<PieceAnimationSpeed>
              id="setting-anim"
              value={draft.pieceAnimations}
              onChange={(v) => setDraft((d) => ({ ...d, pieceAnimations: v }))}
              options={[
                { value: "slow", label: "Slow" },
                { value: "medium", label: "Medium (default)" },
                { value: "fast", label: "Fast" },
                { value: "none", label: "None" },
              ]}
            />
          </div>

          {/* Move Method */}
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="setting-move-method" className="text-[13px] font-semibold text-white/90 flex items-center gap-1.5">
              <span>Move Method</span>
              <HelpCircle className="w-3.5 h-3.5 text-white/40" />
            </label>
            <SettingSelect<MoveMethod>
              id="setting-move-method"
              value={draft.moveMethod}
              onChange={(v) => setDraft((d) => ({ ...d, moveMethod: v }))}
              options={[
                { value: "both", label: "Drag or click" },
                { value: "click", label: "Click squares only" },
                { value: "drag", label: "Drag pieces only" },
              ]}
            />
          </div>

          {/* Highlight Last Move */}
          <div className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-[13px] font-semibold text-white/90">
              Highlight Last Move
            </span>
            <ToggleSwitch
              checked={draft.highlightLastMove}
              ariaLabel="Highlight Last Move"
              onChange={(v) => setDraft((d) => ({ ...d, highlightLastMove: v }))}
            />
          </div>

          {/* Play Sounds */}
          <div className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-[13px] font-semibold text-white/90">
              Play Sounds
            </span>
            <ToggleSwitch
              checked={draft.soundEnabled}
              ariaLabel="Play Sounds"
              onChange={(v) => setDraft((d) => ({ ...d, soundEnabled: v }))}
            />
          </div>

          {/* Sound Theme + helper caption */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="setting-sound-theme" className="text-[13px] font-semibold text-white/90">
                Sound Theme
              </label>
              <SettingSelect<SoundThemeId>
                id="setting-sound-theme"
                value={draft.soundTheme}
                onChange={(v) => setDraft((d) => ({ ...d, soundTheme: v }))}
                options={[
                  { value: "default", label: "Default" },
                  { value: "marble", label: "Marble" },
                  { value: "wood", label: "Wood" },
                ]}
              />
            </div>
            <p className="text-[11px] text-white/50">
              Selects the audio used for move, capture, and check sounds.
            </p>
          </div>

          {/* Show Legal Moves */}
          <div className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-[13px] font-semibold text-white/90">
              Show Legal Moves
            </span>
            <ToggleSwitch
              checked={draft.showLegalMoves}
              ariaLabel="Show Legal Moves"
              onChange={(v) => setDraft((d) => ({ ...d, showLegalMoves: v }))}
            />
          </div>

          {/* White Always on Bottom */}
          <div className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-[13px] font-semibold text-white/90">
              White Always on Bottom
            </span>
            <ToggleSwitch
              checked={draft.whiteAlwaysOnBottom}
              ariaLabel="White Always on Bottom"
              onChange={(v) => setDraft((d) => ({ ...d, whiteAlwaysOnBottom: v }))}
            />
          </div>
        </div>

        {/* Bottom Cancel / Save Footer */}
        <div className="p-4 border-t border-white/10 bg-[#21201d] grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="chess-btn-secondary h-11 rounded-[6px] text-sm font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="chess-btn-green h-11 rounded-[6px] text-sm font-bold"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { UserRecord } from "@/types/models";
import { BoardThemeId } from "@/lib/themes";
import {
  getFirebaseAuth,
  isFirebaseConfigured,
  signOutFirebaseIfActive,
  subscribeFirebaseAuthState,
} from "@/lib/firebase";
import {
  ensureUserProfileFromFirebase,
  getUserProfileByUid,
} from "@/lib/firestore-db";

export type PieceStyleId = "neo" | "classic" | "wood";
export type CoordsMode = "inside" | "outside" | "none";
export type PieceNotationMode = "figurine" | "text";
export type MoveClassStyle = "default" | "minimal";
export type PieceAnimationSpeed = "slow" | "medium" | "fast" | "none";
export type MoveMethod = "both" | "click" | "drag";
export type SoundThemeId = "default" | "marble" | "wood";

export interface BoardSettingsState {
  pieceStyle: PieceStyleId;
  boardTheme: BoardThemeId;
  showcaseOpponentTheme: boolean;
  specialThemes: boolean;
  coordsMode: CoordsMode;
  pieceNotation: PieceNotationMode;
  moveClassificationStyle: MoveClassStyle;
  pieceAnimations: PieceAnimationSpeed;
  moveMethod: MoveMethod;
  highlightLastMove: boolean;
  soundEnabled: boolean;
  soundTheme: SoundThemeId;
  showLegalMoves: boolean;
  whiteAlwaysOnBottom: boolean;
}

export const DEFAULT_BOARD_SETTINGS: BoardSettingsState = {
  pieceStyle: "neo",
  boardTheme: "green",
  showcaseOpponentTheme: false,
  specialThemes: true,
  coordsMode: "inside",
  pieceNotation: "figurine",
  moveClassificationStyle: "default",
  pieceAnimations: "medium",
  moveMethod: "both",
  highlightLastMove: true,
  soundEnabled: true,
  soundTheme: "default",
  showLegalMoves: true,
  whiteAlwaysOnBottom: false,
};

interface AppContextValue {
  user: UserRecord | null;
  loadingUser: boolean;
  setUser: (u: UserRecord | null) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  settingsOpen: boolean;
  setSettingsOpen: (v: boolean) => void;
  openSettings: () => void;
  boardSettings: BoardSettingsState;
  applyBoardSettings: (next: Partial<BoardSettingsState>) => void;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  boardTheme: BoardThemeId;
  setBoardTheme: (theme: BoardThemeId) => void;
  pieceStyle: PieceStyleId;
  setPieceStyle: (style: PieceStyleId) => void;
  showCoords: boolean;
  setShowCoords: (v: boolean) => void;
  defeatedBots: string[];
  markBotDefeated: (botId: string) => void;
}

const STORAGE_KEY_SETTINGS = "chess_board_settings_v1";
const STORAGE_KEY_USER = "chess_cached_user_v1";

function cacheUserProfile(profile: UserRecord | null) {
  try {
    if (profile) {
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(profile));
    } else {
      localStorage.removeItem(STORAGE_KEY_USER);
    }
  } catch {
    // ignore storage quota errors
  }
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<UserRecord | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);

  const setUser = useCallback((next: UserRecord | null) => {
    setUserState(next);
    cacheUserProfile(next);
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [boardSettings, setBoardSettings] = useState<BoardSettingsState>(
    DEFAULT_BOARD_SETTINGS
  );
  const [defeatedBots, setDefeatedBots] = useState<string[]>([]);

  const openSettings = useCallback(() => setSettingsOpen(true), []);

  const refreshUser = useCallback(async () => {
    try {
      if (!isFirebaseConfigured()) {
        setUser(null);
        return;
      }
      const fbUser = getFirebaseAuth().currentUser;
      if (!fbUser) {
        setUser(null);
        return;
      }
      const profile =
        (await getUserProfileByUid(fbUser.uid, fbUser.email)) ||
        (await ensureUserProfileFromFirebase(fbUser));
      setUser(profile);
    } catch {
      // ignore
    } finally {
      setLoadingUser(false);
    }
  }, [setUser]);

  useEffect(() => {
    let active = true;
    // Hydrate cached profile and unblock UI buttons immediately
    queueMicrotask(() => {
      try {
        const cachedUserRaw = localStorage.getItem(STORAGE_KEY_USER);
        if (cachedUserRaw) {
          const parsedUser = JSON.parse(cachedUserRaw) as UserRecord;
          if (parsedUser && parsedUser.id && active) {
            setUserState(parsedUser);
          }
        }
      } catch {
        // ignore invalid cache
      } finally {
        if (active) setLoadingUser(false);
      }
    });

    const safetyTimer = setTimeout(() => {
      if (active) setLoadingUser(false);
    }, 600);

    const unsubscribe = subscribeFirebaseAuthState(async (fbUser) => {
      try {
        if (!active) return;
        if (!fbUser) {
          setUser(null);
          return;
        }
        const profile = await ensureUserProfileFromFirebase(fbUser);
        if (active) setUser(profile);
      } catch {
        // ignore offline profile fetch failure
      } finally {
        if (active) setLoadingUser(false);
      }
    });

    queueMicrotask(() => {
      try {
        const merged: BoardSettingsState = { ...DEFAULT_BOARD_SETTINGS };
        const savedBundle = localStorage.getItem(STORAGE_KEY_SETTINGS);
        if (savedBundle) {
          const parsed = JSON.parse(savedBundle) as Partial<BoardSettingsState>;
          Object.assign(merged, parsed);
        } else {
          const savedSound = localStorage.getItem("chess_sound");
          if (savedSound === "0") merged.soundEnabled = false;
          const savedTheme = localStorage.getItem("chess_theme") as BoardThemeId | null;
          if (savedTheme && ["green", "brown", "blue", "tournament"].includes(savedTheme)) {
            merged.boardTheme = savedTheme;
          }
          const savedPiece = localStorage.getItem("chess_piece_style") as PieceStyleId | null;
          if (savedPiece && ["neo", "classic", "wood"].includes(savedPiece)) {
            merged.pieceStyle = savedPiece;
          }
          const savedCoords = localStorage.getItem("chess_coords");
          if (savedCoords === "0") merged.coordsMode = "none";
        }
        setBoardSettings(merged);

        const savedBots = localStorage.getItem("chess_defeated_bots");
        if (savedBots) {
          const parsed = JSON.parse(savedBots);
          if (Array.isArray(parsed)) setDefeatedBots(parsed);
        }
      } catch {
        // ignore
      }
    });

    return () => {
      active = false;
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, [setUser]);

  const applyBoardSettings = useCallback((patch: Partial<BoardSettingsState>) => {
    setBoardSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(next));
        localStorage.setItem("chess_sound", next.soundEnabled ? "1" : "0");
        localStorage.setItem("chess_theme", next.boardTheme);
        localStorage.setItem("chess_piece_style", next.pieceStyle);
        localStorage.setItem("chess_coords", next.coordsMode !== "none" ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const setSoundEnabled = useCallback(
    (v: boolean) => applyBoardSettings({ soundEnabled: v }),
    [applyBoardSettings]
  );

  const setBoardTheme = useCallback(
    (theme: BoardThemeId) => applyBoardSettings({ boardTheme: theme }),
    [applyBoardSettings]
  );

  const setPieceStyle = useCallback(
    (style: PieceStyleId) => applyBoardSettings({ pieceStyle: style }),
    [applyBoardSettings]
  );

  const setShowCoords = useCallback(
    (v: boolean) => applyBoardSettings({ coordsMode: v ? "inside" : "none" }),
    [applyBoardSettings]
  );

  const markBotDefeated = useCallback((botId: string) => {
    setDefeatedBots((prev) => {
      if (prev.includes(botId)) return prev;
      const next = [...prev, botId];
      try {
        localStorage.setItem("chess_defeated_bots", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const logout = useCallback(async () => {
    await signOutFirebaseIfActive();
    setUser(null);
  }, [setUser]);

  return (
    <AppContext.Provider
      value={{
        user,
        loadingUser,
        setUser,
        refreshUser,
        logout,
        settingsOpen,
        setSettingsOpen,
        openSettings,
        boardSettings,
        applyBoardSettings,
        soundEnabled: boardSettings.soundEnabled,
        setSoundEnabled,
        boardTheme: boardSettings.boardTheme,
        setBoardTheme,
        pieceStyle: boardSettings.pieceStyle,
        setPieceStyle,
        showCoords: boardSettings.coordsMode !== "none",
        setShowCoords,
        defeatedBots,
        markBotDefeated,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

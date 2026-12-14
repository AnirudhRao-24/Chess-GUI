export type BoardThemeId = "green" | "brown" | "blue" | "tournament";

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  highlightLight: string;
  highlightDark: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  green: {
    id: "green",
    name: "Chess.com Classic",
    light: "#ebecd0",
    dark: "#739552",
    highlightLight: "#f5f682",
    highlightDark: "#b9ca43",
  },
  brown: {
    id: "brown",
    name: "Walnut Wood",
    light: "#f0d9b5",
    dark: "#b58863",
    highlightLight: "#f7ec5e",
    highlightDark: "#d4b341",
  },
  blue: {
    id: "blue",
    name: "Icy Sea",
    light: "#eae9d2",
    dark: "#4b7399",
    highlightLight: "#cce3f5",
    highlightDark: "#6a9cc7",
  },
  tournament: {
    id: "tournament",
    name: "Tournament",
    light: "#e8edf0",
    dark: "#315c45",
    highlightLight: "#e5f088",
    highlightDark: "#6a9c5a",
  },
};

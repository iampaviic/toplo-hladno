import type { ModeKey } from "./modes";

const PREFIX = "toplo-hladno:";

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: the game still works for this session */
  }
}

export interface DailyGame {
  day: string;
  guesses: string[];
  won: boolean;
}

export interface Stats {
  gamesWon: number;
  lastWin: string;
  currentStreak: number;
  maxStreak: number;
  usedGuesses: number[];
}

export interface Settings {
  night: boolean;
  highContrast: boolean;
  suggestions: boolean;
  seenHelp: boolean;
}

export const emptyStats = (): Stats => ({
  gamesWon: 0,
  lastWin: "1970-01-01",
  currentStreak: 0,
  maxStreak: 0,
  usedGuesses: [],
});

export const storage = {
  loadGame(mode: ModeKey, day: string): DailyGame {
    const g = load<DailyGame>(`${mode}:game`, { day, guesses: [], won: false });
    return g.day === day ? g : { day, guesses: [], won: false };
  },
  saveGame(mode: ModeKey, game: DailyGame): void {
    save(`${mode}:game`, game);
  },
  loadStats(mode: ModeKey): Stats {
    return load<Stats>(`${mode}:stats`, emptyStats());
  },
  saveStats(mode: ModeKey, stats: Stats): void {
    save(`${mode}:stats`, stats);
  },
  loadSettings(): Settings {
    const prefersDark = typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
    return load<Settings>("settings", { night: prefersDark, highContrast: false, suggestions: true, seenHelp: false });
  },
  saveSettings(s: Settings): void {
    save("settings", s);
  },
};

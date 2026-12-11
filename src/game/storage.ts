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
  /** For each opened clue, how many guesses had been made when it was opened. */
  clues: number[];
}

export interface Stats {
  gamesWon: number;
  lastWin: string;
  currentStreak: number;
  maxStreak: number;
  usedGuesses: number[];
  /** Points of every win since scoring began. */
  scores: number[];
}

export interface Settings {
  highContrast: boolean;
  suggestions: boolean;
  sound: boolean;
}

/** One solved daily puzzle. `guesses` is null for days rebuilt from old stats. */
export interface DayRecord {
  count: number;
  guesses: string[] | null;
  /** Missing for days played before scoring began. */
  points?: number;
  clues?: number;
}

/** Solved daily puzzles by day key, per mode. Practice games are never recorded. */
export type History = Record<string, Partial<Record<ModeKey, DayRecord>>>;

export const emptyStats = (): Stats => ({
  gamesWon: 0,
  lastWin: "1970-01-01",
  currentStreak: 0,
  maxStreak: 0,
  usedGuesses: [],
  scores: [],
});

export const storage = {
  loadGame(mode: ModeKey, day: string): DailyGame {
    const g = load<DailyGame>(`${mode}:game`, { day, guesses: [], won: false, clues: [] });
    return g.day === day ? g : { day, guesses: [], won: false, clues: [] };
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
    return load<Settings>("settings", { highContrast: false, suggestions: true, sound: true });
  },
  saveSettings(s: Settings): void {
    save("settings", s);
  },
  loadHistory(): History {
    return load<History>("history", {});
  },
  saveHistory(h: History): void {
    save("history", h);
  },
};

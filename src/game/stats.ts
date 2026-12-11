import { addDays, daysBetween } from "./dates";
import type { ModeKey } from "./modes";
import type { History, Stats } from "./storage";

/** Record a daily win (once per day). A missed day resets the streak to 1. */
export function recordWin(stats: Stats, today: string, guessCount: number): Stats {
  if (stats.lastWin === today) return stats;
  const continued = daysBetween(stats.lastWin, today) === 1;
  const currentStreak = continued ? stats.currentStreak + 1 : 1;
  return {
    gamesWon: stats.gamesWon + 1,
    lastWin: today,
    currentStreak,
    maxStreak: Math.max(currentStreak, stats.maxStreak),
    usedGuesses: [...stats.usedGuesses, guessCount],
  };
}

/** The streak still alive today: won today or yesterday, otherwise it's broken (0). */
export function liveStreak(stats: Stats, today: string): number {
  const gap = daysBetween(stats.lastWin, today);
  return gap === 0 || gap === 1 ? stats.currentStreak : 0;
}

export function averageGuesses(stats: Stats): number {
  if (!stats.usedGuesses.length) return 0;
  const avg = stats.usedGuesses.reduce((a, b) => a + b, 0) / stats.usedGuesses.length;
  return Math.round(avg * 100) / 100;
}

/** Add a solved daily puzzle to the history (first result of a day wins). */
export function recordDay(history: History, mode: ModeKey, day: string, guesses: string[]): History {
  if (history[day]?.[mode]) return history;
  return { ...history, [day]: { ...history[day], [mode]: { count: guesses.length, guesses: [...guesses] } } };
}

/**
 * Players from before the history existed: rebuild the days of the current streak from the stats.
 * The last `currentStreak` entries of usedGuesses are exactly those consecutive days.
 */
export function backfillHistory(history: History, mode: ModeKey, stats: Stats): History {
  if (Object.values(history).some((d) => d[mode])) return history;
  const n = Math.min(stats.currentStreak, stats.usedGuesses.length);
  let out = history;
  const counts = stats.usedGuesses.slice(-n);
  counts.forEach((count, i) => {
    const day = addDays(stats.lastWin, i - n + 1);
    out = { ...out, [day]: { ...out[day], [mode]: { count, guesses: null } } };
  });
  return out;
}

/** Guess counts for the `n` days ending today, oldest first; null where the day wasn't solved. */
export function recentDays(history: History, mode: ModeKey, today: string, n = 14): { day: string; count: number | null }[] {
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - n + 1);
    return { day, count: history[day]?.[mode]?.count ?? null };
  });
}
